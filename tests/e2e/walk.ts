// 1つのステップを、学生と同じ操作で最初から完了まで進める共通の手順（第1回から第14回まで使う）。
// 予想・操作・確認の答えは、ステップの JSON（content/steps/NNN.json）から読む。
//   - 予想：指定がなければ、選択肢は最初のもの、数は min を答える（予想は正解を問わない）
//   - 画面の操作（explore）：goal のパイプラインを読み、PipelineEditor の欄を1つずつ操作して goal にする。
//     goal がなければ「これでよい」を押す。answerFrom があれば、CSV から runPipeline で計算した値が結果の段に出るかも確かめる
//   - R のステップ：r: 'skip' は R を起動させずに「R を使わずに先へ進む」で進む。r: 'run' は実際に実行し、
//     書き換えのクイズは solution のコードに書き換えて答え合わせ、選択のクイズは正解を選ぶ。390px 幅では「PC で開いて」の案内を確かめる
//   - 確認：correct の選択肢を選び、すべて「正解です。」になってステップが完了することを確かめる
import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Pipeline, PipelineStage, Row } from '../../src/explore/pipeline';
import type { ExploreWork, RWork, Step } from '../../src/content/types';
import { fmt } from '../../src/content/format';

export const FICTION = 'Open24H と取引先・競合は架空の会社で、売上などの社内のデータは教材用に作ったものです。';
const SLOW = { timeout: 180_000 };
const ORDER: PipelineStage[] = ['filter', 'mutate', 'group', 'summarize', 'arrange', 'head', 'chart'];

export type WalkOptions = {
  /** 予想の答え。キーは predict の id。選択肢は番号（0始まり）か文言、数は値 */
  predict?: Record<string, number | string>;
  /** R のステップの進め方（既定 'skip'） */
  r?: 'skip' | 'run';
  /** 確認の答え合わせのあと、完了の表示まで確かめる（既定 true） */
  expectDone?: boolean;
};

export const loadStepJson = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const csvCache = new Map<string, Row[]>();
const csv = (file: string) => {
  let r = csvCache.get(file);
  if (!r) { r = parseCsv(readFileSync(`public/data/${file}`, 'utf8')); csvCache.set(file, r); }
  return r;
};
export const stage = (page: Page, no: number) => page.locator(`.step-stage-${no}`);

async function answerPredictions(page: Page, step: Step, opts: WalkOptions) {
  for (const p of step.predict) {
    const box = stage(page, 2).locator('.exercise:not(.is-answered)').first();
    await expect(box.locator('.decide-prompt')).toContainText(p.prompt.replace(/\*\*|`/g, '').slice(0, 10));
    const given = opts.predict?.[p.id];
    if (p.type === 'choice') {
      const idx = typeof given === 'string' ? p.options.indexOf(given) : (given ?? 0);
      if (idx < 0 || idx >= p.options.length) throw new Error(`${step.id} の予想 ${p.id} に「${given}」という選択肢はありません`);
      await box.locator('.choice-item input').nth(idx).check();
    } else {
      await box.getByLabel('予想する数').fill(String(given ?? p.min));
    }
    await box.getByRole('button', { name: '予想を決める' }).click();
  }
  await expect(stage(page, 2).locator('.exercise:not(.is-answered)')).toHaveCount(0);
}

const sel = (page: Page, label: string) => page.getByLabel(label, { exact: true });

/** 行のある段（filter・mutate・group・summarize・arrange）を n 行にそろえる */
async function setRowCount(page: Page, s: PipelineStage, n: number, addLabel: string) {
  const box = page.locator(`[data-stage="${s}"]`);
  const rows = box.locator('.pe-row');
  while ((await rows.count()) < n) {
    const before = await rows.count();
    await box.getByRole('button', { name: addLabel, exact: true }).click();
    await expect(rows).toHaveCount(before + 1);
  }
  while ((await rows.count()) > n) {
    const before = await rows.count();
    await rows.nth(before - 1).getByRole('button', { name: '削除' }).click();
    await expect(rows).toHaveCount(before - 1);
  }
}

/** PipelineEditor を操作して、editable の段を goal と同じにする */
export async function driveExplore(page: Page, work: ExploreWork, goal: Pipeline) {
  for (const s of ORDER.filter((x) => work.editable.includes(x))) {
    if (s === 'filter') {
      const g = goal.filter ?? [];
      await setRowCount(page, s, g.length, '条件を足す');
      for (const [i, f] of g.entries()) {
        if (f.op === 'in' || Array.isArray(f.value)) throw new Error('画面の部品では「in」の条件は作れません');
        await sel(page, `絞り込む列 ${i + 1}`).selectOption(f.col);
        await sel(page, `条件 ${i + 1}`).selectOption(f.op);
        await sel(page, `値 ${i + 1}`).fill(f.value === null ? '' : String(f.value));
      }
    } else if (s === 'mutate') {
      const g = goal.mutate ?? [];
      await setRowCount(page, s, g.length, '列を足す');
      for (const [i, m] of g.entries()) {
        await sel(page, `新しい列の名前 ${i + 1}`).fill(m.as);
        await sel(page, `式 ${i + 1}`).fill(m.expr);
      }
    } else if (s === 'group') {
      const g = goal.group ?? [];
      await setRowCount(page, s, g.length, '列を足す');
      for (const [i, c] of g.entries()) await sel(page, `グループ分けの列 ${i + 1}`).selectOption(c);
    } else if (s === 'summarize') {
      const g = goal.summarize ?? [];
      await setRowCount(page, s, g.length, '集計を足す');
      for (const [i, a] of g.entries()) {
        await sel(page, `集計する列 ${i + 1}`).selectOption(a.col);
        await sel(page, `集計の方法 ${i + 1}`).selectOption(a.fn);
        await sel(page, `結果の列の名前 ${i + 1}`).fill(a.as);
      }
    } else if (s === 'arrange') {
      const g = goal.arrange ?? [];
      await setRowCount(page, s, g.length, '並べ替えを足す');
      for (const [i, a] of g.entries()) {
        await sel(page, `並べ替える列 ${i + 1}`).selectOption(a.col);
        await sel(page, `並べ替えの向き ${i + 1}`).selectOption(a.desc ? 'desc' : 'asc');
      }
    } else if (s === 'head') {
      await sel(page, '先頭の行数').fill(goal.head === undefined ? '' : String(goal.head));
    } else if (s === 'chart') {
      const c = goal.chart;
      await sel(page, 'グラフの種類').selectOption(c ? c.kind : '');
      if (c) {
        await sel(page, '横軸の列').selectOption(c.x);
        // goal にない縦軸・色分けは（なし）に戻す
        if (c.kind !== 'hist') await sel(page, '縦軸の列').selectOption(c.y ?? '');
        if (c.kind === 'scatter') await sel(page, '色分けの列').selectOption(c.color ?? '');
        await expectTicksApart(page);
      }
    }
  }
}

/** 横軸の目盛りの文字が隣と重ならない（回していないときは横の幅、回しているときは回した向きの間隔で見る）。縦軸の目盛りの文字は左端からはみ出さない */
export async function expectTicksApart(page: Page) {
  await expect(page.locator('.chart-svg')).toBeVisible();
  const bad = await page.evaluate(() => {
    const ts = [...document.querySelectorAll<SVGTextElement>('.chart-svg text.x-tick')];
    const out: string[] = [];
    const info = ts.map((t) => {
      const b = t.getBBox();
      const m = /rotate\(-?([\d.]+)/.exec(t.getAttribute('transform') ?? '');
      return { label: t.textContent ?? '', x: Number(t.getAttribute('x')), w: b.width, h: b.height, deg: m ? Number(m[1]) : 0 };
    });
    for (let i = 1; i < info.length; i++) {
      const a = info[i - 1], b = info[i];
      const ok = a.deg ? (b.x - a.x) * Math.sin((a.deg * Math.PI) / 180) >= a.h * 0.8 : a.x + a.w / 2 <= b.x - b.w / 2;
      if (!ok) out.push(`${a.label} と ${b.label}`);
    }
    // 回した文字が図の左端からはみ出さない
    for (const a of info) if (a.deg && a.x - a.w * Math.cos((a.deg * Math.PI) / 180) < 0) out.push(`${a.label} が左端からはみ出す`);
    // 横軸・縦軸の目盛りの文字が、図の左右の端からはみ出さない。縦軸の目盛りは縦軸の名前とも重ならない（画面上の位置で比べる）
    const svg = document.querySelector('.chart-svg')!.getBoundingClientRect();
    for (const t of ts) {
      const r = t.getBoundingClientRect();
      if (r.left < svg.left - 0.5 || r.right > svg.right + 0.5) out.push(`横軸の ${t.textContent} が図の端からはみ出す`);
    }
    const title = document.querySelector('.chart-svg text.y-title')?.getBoundingClientRect();
    for (const t of document.querySelectorAll<SVGTextElement>('.chart-svg text.y-tick')) {
      const r = t.getBoundingClientRect();
      if (r.left < svg.left - 0.5) out.push(`縦軸の ${t.textContent} が左端からはみ出す`);
      else if (title && r.left < title.right) out.push(`縦軸の ${t.textContent} が縦軸の名前と重なる`);
    }
    return out;
  });
  expect(bad, '軸の文字が重なっているか、はみ出しています').toEqual([]);
}

async function doExplore(page: Page, work: ExploreWork) {
  await expect(page.getByTestId('row-count')).toBeVisible(SLOW);
  if (work.goal) {
    await driveExplore(page, work, work.goal);
    await expect(page.getByText('できました。')).toBeVisible();
  } else {
    await page.getByRole('button', { name: 'これでよい' }).click();
  }
  await expect(stage(page, 4)).toBeVisible();
  // 図を書き換えないステップ（図が固定のもの）でも、図があれば軸の文字を確かめる
  if (await page.locator('.chart-svg').count()) await expectTicksApart(page);
  if (work.answerFrom) {
    const r = runPipeline(csv(work.data), work.goal ?? work.pipeline);
    await expect(stage(page, 4)).toContainText(fmt(r[work.answerFrom.row][work.answerFrom.col]));
  }
}

async function setCode(page: Page, code: string) {
  const editor = page.locator('.editor .cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

async function doR(page: Page, work: RWork, mode: 'skip' | 'run') {
  const narrow = (page.viewportSize()?.width ?? 1280) < 700;
  if (narrow) {
    await expect(page.getByText('このステップは PC で開いてください')).toBeVisible();
    return;
  }
  if (mode === 'skip') {
    await page.getByRole('button', { name: 'R を使わずに先へ進む' }).click();
  } else if (work.quiz?.kind === 'edit') {
    await setCode(page, work.quiz.solution);
    await page.getByRole('button', { name: '答え合わせ' }).first().click();
    await expect(page.locator('.rstep .feedback-pass')).toBeVisible(SLOW);
  } else {
    await page.getByRole('button', { name: '実行', exact: true }).click();
    if (work.quiz?.kind === 'choice') {
      const j = work.quiz.options.findIndex((o) => o.correct);
      const q = page.locator('.rstep-quiz');
      await q.locator('.choice-item input').nth(j).check();
      await q.getByRole('button', { name: '答え合わせ' }).click();
      await expect(q.getByText('正解です。')).toBeVisible(SLOW);
    }
  }
  await expect(stage(page, 4)).toBeVisible(SLOW);
}

async function answerChecks(page: Page, step: Step) {
  const qs = stage(page, 6).locator('.exercise');
  await expect(qs).toHaveCount(step.check.length);
  for (const [i, q] of step.check.entries()) {
    const box: Locator = qs.nth(i);
    const j = q.options.findIndex((o) => o.correct);
    await box.locator('.choice-item input').nth(j).check();
    await box.getByRole('button', { name: '答え合わせ' }).click();
    await expect(box.getByText('正解です。')).toBeVisible();
  }
}

/** #/step/:id を開き、予想 → 操作・実行 → 確認まで進めて、完了を確かめる。読んだステップを返す */
export async function walkStep(page: Page, id: string, opts: WalkOptions = {}): Promise<Step> {
  const step = loadStepJson(id);
  const mode = opts.r ?? 'skip';
  const blockR = step.work.type === 'r' && mode === 'skip';
  // R を使わずに進むときは、webR を読み込ませない（「R を使わずに先へ進む」が出たままになる）
  const block = (route: { abort: () => Promise<void> }) => route.abort();
  if (blockR) await page.route('**/webr/**', block);
  try {
    await page.goto(`./#/step/${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(step.title);
    await expect(stage(page, 1)).toContainText(step.request.from);
    await expect(page.getByText(FICTION)).toBeVisible();
    await answerPredictions(page, step, opts);
    if (step.work.type === 'explore') await doExplore(page, step.work);
    else if (step.work.type === 'r') await doR(page, step.work, mode);
    if (step.name) await expect(stage(page, 5)).toContainText(step.name.term);
    await answerChecks(page, step);
    if (opts.expectDone ?? true) await expect(page.getByText('このステップは完了です。')).toBeVisible();
  } finally {
    if (blockR) await page.unroute('**/webr/**', block);
  }
  return step;
}
