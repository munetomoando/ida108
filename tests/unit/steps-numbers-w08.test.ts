import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Pipeline } from '../../src/explore/pipeline';
import { pipelineToR } from '../../src/explore/toR';
import type { ExploreWork, RWork, Step } from '../../src/content/types';
import { fmt } from '../../src/content/format';

// 第8回（057〜064）：画面の操作と同じパイプラインの R のコードであること（pipelineToR と一致）、本文の数値を runPipeline で確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const rows = parseCsv(readFileSync('public/data/daily_sales.csv', 'utf8'));
const stores = parseCsv(readFileSync('public/data/stores.csv', 'utf8'));
const area = new Map(stores.map((s) => [s.store_id, s.area_type]));
const yen = (v: unknown) => Number(v).toLocaleString('ja-JP');

describe('057 画面の操作を R のコードで', () => {
  it('ステップがある', () => expect(existsSync('content/steps/057.json')).toBe(true));
  const s = load('057');
  const goal002 = (load('002').work as ExploreWork).goal as Pipeline;
  it('コードは 002 の操作を pipelineToR で書いたものと同じ', () => {
    expect((s.work as RWork).code).toBe(pipelineToR(goal002, 'daily_sales.csv'));
  });
  it('本文の値は 002 の結果と同じ', () => {
    const r = runPipeline(rows, goal002);
    expect(s.result).toContain(`${yen(r[0].total)}`);
    expect(s.result).toContain(String(r[0].category));
  });
});

describe('058 1か所の書き換え', () => {
  it('ステップがある', () => expect(existsSync('content/steps/058.json')).toBe(true));
  const s = load('058');
  const w = s.work as RWork;
  const goal002 = (load('002').work as ExploreWork).goal as Pipeline;
  const byStore = (date: string) => runPipeline(rows, { ...goal002, filter: [{ col: 'date', op: '==', value: date }], group: ['store_id'] });
  it('最初のコードは 057 と同じで、正解は group_by の1か所だけが違う', () => {
    expect(w.code).toBe((load('057').work as RWork).code);
    expect(w.quiz?.kind).toBe('edit');
    if (w.quiz?.kind !== 'edit') return;
    const a = w.code.split('\n');
    const b = w.quiz.solution.split('\n');
    expect(b).toHaveLength(a.length);
    const diff = a.map((l, i) => [l, b[i]]).filter(([x, y]) => x !== y);
    expect(diff).toEqual([['  group_by(category) |>', '  group_by(store_id) |>']]);
    expect(w.quiz.solution).toBe(pipelineToR({ ...goal002, group: ['store_id'] }, 'daily_sales.csv'));
  });
  it('大晦日の店ごとの売上：最多と最少、下から4店はオフィス街', () => {
    const r = byStore('2025-12-31');
    expect(r).toHaveLength(20);
    const top = r[0], low = r[r.length - 1];
    expect(top.store_id).toBe('S17');
    expect(low.store_id).toBe('S02');
    expect(s.result).toContain(`S17（千葉駅前店・駅前）で ${yen(top.total)}円`);
    expect(s.result).toContain(`S02（品川港南店・オフィス）で ${yen(low.total)}円`);
    const bottom4 = r.slice(-4).map((x) => x.store_id);
    expect(bottom4.every((id) => area.get(id) === 'オフィス')).toBe(true);
    expect([...area.values()].filter((a) => a === 'オフィス')).toHaveLength(4);
    expect(s.result).toContain('オフィス街の4店');
  });
  it('1年前の大晦日（2024-12-31）も、下から4店はオフィス街', () => {
    const r = byStore('2024-12-31');
    expect(r.slice(-4).every((x) => area.get(x.store_id) === 'オフィス')).toBe(true);
    expect(s.reveal).toContain('2024年12月31日');
  });
  it('店の名前と立地は stores.csv と同じ', () => {
    expect(stores.find((x) => x.store_id === 'S17')?.store_name).toBe('Open24H 千葉駅前店');
    expect(stores.find((x) => x.store_id === 'S02')?.store_name).toBe('Open24H 品川港南店');
  });
});

// 059〜064：shifts.csv の人件費
const shifts = parseCsv(readFileSync('public/data/shifts.csv', 'utf8'));
const W = (id: string) => load(id).work as RWork;
const H: Pipeline = { mutate: [{ as: 'h', expr: 'hours + 0.25 * night_hours' }, { as: 'pay', expr: 'hourly_wage_yen * h' }] };
const TOTAL = [{ col: 'pay', fn: 'sum' as const, as: 'total' }];
const P061: Pipeline = { ...H, group: ['store_id'], summarize: TOTAL, chart: { kind: 'bar', x: 'store_id', y: 'total' } };
const P062: Pipeline = { ...H, group: ['store_id', 'shift'], summarize: TOTAL, chart: { kind: 'bar', x: 'store_id', y: 'total' } };
const P063: Pipeline = { ...H, group: ['shift'], summarize: TOTAL, arrange: [{ col: 'total', desc: true }] };
const diffLines = (a: string, b: string) => {
  const x = a.split('\n'), y = b.split('\n');
  expect(y).toHaveLength(x.length);
  return x.map((l, i) => [l, y[i]]).filter(([u, v]) => u !== v);
};
const storeName = (id: string) => String(stores.find((x) => x.store_id === id)?.store_name).replace('Open24H ', '');

describe('057 の依頼の書き出し（第7回から人事部にいる）', () => {
  it('「ようこそ」で始めない', () => expect(load('057').request.text).not.toContain('ようこそ'));
});

describe('059 第7回の人件費を R で再現', () => {
  const s = load('059');
  const goal052 = (load('052').work as ExploreWork).goal as Pipeline;
  const r = runPipeline(shifts, goal052)[0];
  it('コードは 052 の操作を pipelineToR で書いたものと同じ', () => expect(W('059').code).toBe(pipelineToR(goal052, 'shifts.csv')));
  it('total・night_total と、R の表示（7桁に丸める）', () => {
    expect(r.total).toBe(86842320);
    expect(r.night_total).toBe(4440152.5);
    expect(s.request.text).toContain('86,842,320円');
    expect(s.request.text).toContain('4,440,152.5円');
    // R の data.frame の表示は有効数字7桁で、0.5 は偶数の側に丸める（4440152）。R での表示は week-08 の E2E で webR の出力を見て確かめる
    expect(s.result).toContain('total が 86842320、night_total が 4440152');
    expect(s.result).toContain('4440152.5');
    expect(s.result).toContain(`${fmt((r.total as number) + (r.night_total as number))}円（約9,128万円）`);
    expect(fmt(91282472.5)).toBe('91,282,472.5');
  });
});

describe('060 店の番号を書き換える', () => {
  const s = load('060');
  const w = W('060');
  const goal052 = (load('052').work as ExploreWork).goal as Pipeline;
  const at = (id: string): Pipeline => ({ filter: [{ col: 'store_id', op: '==', value: id }], ...goal052 });
  it('最初のコードは S01、正解は "S01" → "S17" の1か所だけ', () => {
    expect(w.code).toBe(pipelineToR(at('S01'), 'shifts.csv'));
    if (w.quiz?.kind !== 'edit') throw new Error('edit のクイズがありません');
    expect(w.quiz.solution).toBe(pipelineToR(at('S17'), 'shifts.csv'));
    expect(diffLines(w.code, w.quiz.solution)).toEqual([['  filter(store_id == "S01") |>', '  filter(store_id == "S17") |>']]);
  });
  it('S01・S17 の total と night_total、合計と倍率、勤務の数', () => {
    const a = runPipeline(shifts, at('S01'))[0], b = runPipeline(shifts, at('S17'))[0];
    expect(s.result).toContain(`total が ${a.total}、night_total が ${a.night_total}`);
    expect(s.result).toContain(`total が ${b.total}、night_total が ${b.night_total}`);
    const ta = (a.total as number) + (a.night_total as number), tb = (b.total as number) + (b.night_total as number);
    expect(s.result).toContain(`S01 は ${fmt(ta)}円、S17 は ${fmt(tb)}円`);
    expect((tb / ta).toFixed(1)).toBe('1.3');
    const n = (id: string) => shifts.filter((x) => x.store_id === id).length;
    expect(s.result).toContain(`S01 の${n('S01')}回分に対して S17 は${n('S17')}回分`);
    expect(storeName('S01')).toBe('新宿西口店');
    expect(storeName('S17')).toBe('千葉駅前店');
  });
  it('11月だけの条件（確認問題2）：データは11月まで', () => {
    const dates = shifts.map((x) => String(x.date)).sort();
    expect(dates[dates.length - 1]).toBe('2025-11-30');
    expect(dates[0]).toBe('2025-09-01');
  });
});

describe('061 店ごとの人件費の棒グラフ', () => {
  const s = load('061');
  const r = runPipeline(shifts, { ...P061, arrange: [{ col: 'total', desc: true }] });
  it('コードは pipelineToR と同じ', () => expect(W('061').code).toBe(pipelineToR(P061, 'shifts.csv')));
  it('最多は S17、最少は S16、上位3店は駅前', () => {
    expect(r).toHaveLength(20);
    expect(r[0].store_id).toBe('S17');
    expect(s.result).toContain(`S17（千葉駅前店・駅前）で、${fmt(r[0].total)}円`);
    const low = r[r.length - 1];
    expect(low.store_id).toBe('S16');
    expect(s.result).toContain(`S16（${storeName('S16')}・${area.get('S16')}）の ${fmt(low.total)}円`);
    expect((low.total as number) / (r[0].total as number)).toBeGreaterThan(0.45);
    expect((low.total as number) / (r[0].total as number)).toBeLessThan(0.52);
    expect(r.slice(0, 3).map((x) => x.store_id)).toEqual(['S17', 'S05', 'S13']);
    expect(r.slice(0, 3).every((x) => area.get(x.store_id) === '駅前')).toBe(true);
  });
  it('縦軸は scipen で 2000000 のように書き、本文もそれに合わせる', () => {
    expect(W('061').setup).toContain('options(scipen = 100)');
    expect(W('062').setup).toContain('options(scipen = 100)');
    expect(s.result).toContain('縦軸の 2000000 は200万円です');
    expect(s.result).not.toContain('e+06');
  });
  it('S17 は 060 の total と night_total の合計と同じ', () => {
    const goal052 = (load('052').work as ExploreWork).goal as Pipeline;
    const b = runPipeline(shifts, { filter: [{ col: 'store_id', op: '==', value: 'S17' }], ...goal052 })[0];
    expect((b.total as number) + (b.night_total as number)).toBeCloseTo(r[0].total as number, 6);
  });
});

describe('062 時間帯で色分け', () => {
  const s = load('062');
  const w = W('062');
  const r = runPipeline(shifts, { ...H, group: ['store_id', 'shift'], summarize: [...TOTAL, { col: 'staff_id', fn: 'count', as: 'n' }] });
  const get = (id: string, sh: string) => r.find((x) => x.store_id === id && x.shift === sh)!;
  it('最初のコードと正解は pipelineToR と同じで、違いは aes() の1か所', () => {
    expect(w.code).toBe(pipelineToR(P062, 'shifts.csv'));
    if (w.quiz?.kind !== 'edit') throw new Error('edit のクイズがありません');
    expect(w.quiz.solution).toBe(pipelineToR({ ...P062, chart: { kind: 'bar', x: 'store_id', y: 'total', color: 'shift' } }, 'shifts.csv'));
    expect(diffLines(w.code, w.quiz.solution)).toEqual([['ggplot(result, aes(x = store_id, y = total)) +', 'ggplot(result, aes(x = store_id, y = total, fill = shift)) +']]);
  });
  it('深夜はどの店も91回分で、約80万〜約91万円。朝・昼・夕は店による差が大きい', () => {
    const night = r.filter((x) => x.shift === '深夜');
    expect(night).toHaveLength(20);
    expect(night.every((x) => x.n === 91)).toBe(true);
    const v = night.map((x) => x.total as number);
    expect(Math.min(...v)).toBeGreaterThanOrEqual(795000);
    expect(Math.min(...v)).toBeLessThan(805000);
    expect(Math.max(...v)).toBeGreaterThanOrEqual(905000);
    expect(Math.max(...v)).toBeLessThan(915000);
    expect(s.result).toContain('約80万〜約91万円');
    expect(s.result).toContain('91回分');
    const range = (sh: string) => { const t = r.filter((x) => x.shift === sh).map((x) => x.total as number); return Math.max(...t) - Math.min(...t); };
    for (const sh of ['朝', '昼', '夕']) expect(range(sh)).toBeGreaterThan(1_000_000);
    expect(range('深夜')).toBeLessThan(150_000);
  });
  it('S02 は昼が夕の2倍以上、S17 は夕がいちばん大きい', () => {
    const z = get('S02', '昼').total as number, y = get('S02', '夕').total as number;
    expect(z / y).toBeGreaterThan(2);
    expect(s.result).toContain(`昼が ${fmt(z)}円と、夕（${fmt(y)}円）の2倍以上`);
    expect(storeName('S02')).toBe('品川港南店');
    const s17 = r.filter((x) => x.store_id === 'S17').sort((a, b) => (b.total as number) - (a.total as number));
    expect(s17[0].shift).toBe('夕');
    expect(s.result).toContain(`夕が ${fmt(s17[0].total)}円`);
  });
});

describe('063 エラーの文を読んで直す', () => {
  const s = load('063');
  const w = W('063');
  const r = runPipeline(shifts, P063);
  it('正解は pipelineToR と同じで、最初のコードは night_hours の s が抜けた1か所だけが違う', () => {
    if (w.quiz?.kind !== 'edit') throw new Error('edit のクイズがありません');
    expect(w.quiz.solution).toBe(pipelineToR(P063, 'shifts.csv'));
    expect(diffLines(w.code, w.quiz.solution)).toEqual([['  mutate(h = hours + 0.25 * night_hour) |>', '  mutate(h = hours + 0.25 * night_hours) |>']]);
    expect(Object.keys(shifts[0])).not.toContain('night_hour');
    expect(w.quiz.hints[0]).toContain(Object.keys(shifts[0]).join(', '));
  });
  it('時間帯ごとの人件費：昼・夕・朝・深夜の順で、合計は 059 と同じ', () => {
    expect(r.map((x) => x.shift)).toEqual(['昼', '夕', '朝', '深夜']);
    expect(s.result).toContain(`昼の ${fmt(r[0].total)}円（約2,906万円）`);
    const man = (v: unknown) => `約${fmt(Math.round((v as number) / 10000))}万円`;
    expect(s.result).toContain(`夕（${man(r[1].total)}）、朝（${man(r[2].total)}）、深夜（${man(r[3].total)}）`);
    const all = r.reduce((a, x) => a + (x.total as number), 0);
    expect(all).toBeCloseTo(91282472.5, 6);
    expect(s.result).toContain('91,282,472.5円');
  });
});

describe('064 説明を書き込む', () => {
  const s = load('064');
  const w = W('064');
  it('# の行を除くと 063 の正解と同じコード', () => {
    const stripped = w.code.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    expect(stripped).toBe(pipelineToR(P063, 'shifts.csv'));
    expect(w.code.split('\n').filter((l) => l.trim().startsWith('#')).length).toBeGreaterThanOrEqual(3);
  });
  it('結果の値は 063 と同じ、データの範囲は2025年9〜11月の20店', () => {
    const r = runPipeline(shifts, P063);
    expect(s.result).toContain(`昼の ${fmt(r[0].total)}円`);
    expect(new Set(shifts.map((x) => x.store_id)).size).toBe(20);
    expect(w.code).toContain('2025年9〜11月の3か月、全20店');
  });
  it('第8回の分析カードがある', () => expect(s.card).toBe('画面でやった絞り込み・集計・並べ替えは、R のコードでも同じ結果になり、あとから再現できる。'));
});
