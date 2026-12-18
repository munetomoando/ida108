// R のステップの実行と判定（da108 の src/runtime/grader.ts を、Exercise 単位から RWork 単位に作り替えた）。
//  1. ステップを開いたら、パッケージとデータを用意し、新しい R 環境を作って setup を実行する
//  2. edit のクイズがあれば、別の環境で quiz.solution を実行して .sol として持つ（ステップ内で1回）
//  3. 学生のコードを実行し、標準出力・図・エラーを取得する
//  4. 答え合わせでは、学生の環境で quiz.check を実行する。失敗メッセージがあれば表示し、なければ正解
//  5. R のエラーは日本語の説明に置き換える
import type { RWork } from '../content/types';
import packages from '../../content/packages.json';
import { callR, ensureData, ensurePackages, getEpoch, runStudentCode, startR } from './webr';
import type { RunResult } from './webr';
import { bracketHint, parseStatus } from './errors';

export type Verdict =
  | { kind: 'pass' }
  | { kind: 'fail'; message: string }
  | { kind: 'error'; message: string; ja: string | null; call?: string };

export type Attempt = { run?: RunResult; verdict: Verdict };

const QUIZ_ID = 'quiz';
let activeWork: RWork | null = null;
let activeEpoch = -1;
let preparing: Promise<void> | null = null;
/** いまの準備が終わったか（R の起動を待たずに判断するため） */
let prepared = false;

/** このステップ用の R 環境を用意する（別のステップに移ったときと、R を再起動したあとに作り直す。準備中・準備済みなら同じものを返す） */
export function prepareR(work: RWork, onProgress?: (msg: string) => void): Promise<void> {
  if (activeWork === work && activeEpoch === getEpoch() && preparing) return preparing;
  const p = (async () => {
    await startR();
    onProgress?.('パッケージを読み込んでいます…（初回のみ）');
    await ensurePackages(packages);
    if (work.data.length) {
      onProgress?.('データを読み込んでいます…');
      await ensureData(work.data);
    }
    onProgress?.('ステップを準備しています…');
    await callR('session_start', { setup: work.setup ?? '' });
    if (work.quiz?.kind === 'edit') await callR('run_solution', { id: QUIZ_ID, code: work.quiz.solution });
  })();
  preparing = p;
  activeWork = work;
  activeEpoch = getEpoch();
  prepared = false;
  p.then(() => { if (preparing === p) prepared = true; }, () => undefined);
  p.catch(() => {
    if (preparing === p) {
      preparing = null;
      activeWork = null;
    }
  });
  return p;
}

async function ensureActive(work: RWork) {
  await prepareR(work);
}

function stdoutText(run: RunResult) {
  return run.lines
    .filter((l) => l.type === 'stdout')
    .map((l) => l.text)
    .join('\n');
}

function verdictFromCheck(res: string): Verdict {
  if (res === 'ok') return { kind: 'pass' };
  const [kind, ...rest] = res.split('\t');
  const message = rest.join('\t');
  if (kind === 'fail') return { kind: 'fail', message };
  return { kind: 'error', message: `判定中にエラーが起きました: ${message}`, ja: null };
}

/** コードを実行するだけ（判定しない） */
export async function runCode(work: RWork, code: string): Promise<Attempt> {
  await ensureActive(work);
  const run = await runStudentCode(code);
  const st = parseStatus(run.status);
  if (st.kind === 'ok') return { run, verdict: { kind: 'pass' } };
  // 文法エラーで、かっこの数が合わないときは、かっこの説明を先に出す
  const ja = (st.kind === 'parse' && bracketHint(code)) || st.ja;
  return { run, verdict: { kind: 'error', message: st.message, ja, call: st.call } };
}

/** edit のクイズ：コードを実行して、quiz.check で正解のコードの結果と比べる */
export async function checkEdit(work: RWork, code: string): Promise<Attempt> {
  if (work.quiz?.kind !== 'edit') throw new Error('このステップには書き換えのクイズがありません');
  const attempt = await runCode(work, code);
  if (attempt.verdict.kind !== 'pass' || !attempt.run) return attempt;
  const res = await callR('check_exercise', { id: QUIZ_ID, check: work.quiz.check, code, output: stdoutText(attempt.run) });
  return { run: attempt.run, verdict: verdictFromCheck(res) };
}

/** このステップの R の準備ができているか（起動中・失敗・再起動のあとは false） */
export function isPrepared(work: RWork): boolean {
  return prepared && activeWork === work && activeEpoch === getEpoch();
}

/** answerFrom の式を学生の環境で評価した値（式がない・値がないときは null） */
export async function evalAnswer(work: RWork): Promise<number | string | null> {
  if (!work.answerFrom) return null;
  await ensureActive(work);
  const res = await callR('answer_value', { expr: work.answerFrom });
  const [kind, ...rest] = res.split('\t');
  const value = rest.join('\t');
  if (kind === 'num') return Number(value);
  if (kind === 'str') return value;
  return null;
}
