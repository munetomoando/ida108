// 進捗を localStorage（キー ida108.v1）に保存する。学生番号や氏名は保存しない
import { useSyncExternalStore } from 'react';

export const STORAGE_KEY = 'ida108.v1';

export type CheckRecord = { ok: boolean; tries: number };
export type StepProgress = {
  done: boolean;
  doneAt?: string;
  openedAt?: string;
  /** 初めて開いてから完了するまでの秒数 */
  seconds?: number;
  answers: Record<string, unknown>;
  checks: Record<string, CheckRecord>;
};
export type Progress = { version: 1; steps: Record<string, StepProgress> };

const empty = (): Progress => ({ version: 1, steps: {} });

/** 読み込んだ JSON を検証し、足りない項目を補う。形が違えば例外 */
export function normalize(x: unknown): Progress {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('進捗データの形式が正しくありません');
  const o = x as Partial<Progress> & { kind?: unknown };
  // 持ち寄りファイル（kind: 'ida108-share'）などは進捗として読まない（share.ts の判定と対にする）
  if (o.kind === 'ida108-share') throw new Error('これは持ち寄りファイルです。持ち寄りファイルは「提案1枚」の画面で読み込みます');
  if (o.kind !== undefined) throw new Error('進捗のファイルではありません。「進捗を書き出す」で作ったファイルを選んでください');
  if (o.version !== 1) throw new Error('進捗データの版が違います（version: 1 が必要です）');
  if (!o.steps || typeof o.steps !== 'object' || Array.isArray(o.steps)) throw new Error('進捗データに steps（ステップごとの記録）がありません');
  const steps: Record<string, StepProgress> = {};
  for (const [id, s] of Object.entries(o.steps)) {
    if (!/^\d{3}$/.test(id) || !s || typeof s !== 'object') continue;
    const checks: Record<string, CheckRecord> = {};
    for (const [k, c] of Object.entries(s.checks ?? {})) {
      if (c && typeof c === 'object') checks[k] = { ok: Boolean(c.ok), tries: Number(c.tries) || 0 };
    }
    steps[id] = {
      done: Boolean(s.done),
      doneAt: typeof s.doneAt === 'string' ? s.doneAt : undefined,
      openedAt: typeof s.openedAt === 'string' ? s.openedAt : undefined,
      seconds: typeof s.seconds === 'number' ? s.seconds : undefined,
      answers: { ...(s.answers ?? {}) },
      checks,
    };
  }
  return { version: 1, steps };
}

function read(): Progress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalize(JSON.parse(raw)) : empty();
  } catch {
    return empty();
  }
}

let current: Progress = typeof localStorage === 'undefined' ? empty() : read();
const listeners = new Set<() => void>();
/** 最後の保存に失敗したか。localStorage の上限はオリジン全体（<user>.github.io の他の教材と共有）なので、あふれることがある */
let lastFailed = false;
const failListeners = new Set<() => void>();

/** 進捗を保存する。保存できなかったときは false（画面上の進捗は保持し、画面上部で知らせる） */
function commit(next: Progress): boolean {
  current = next;
  let ok = true;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    ok = false;
  }
  if (lastFailed !== !ok) {
    lastFailed = !ok;
    failListeners.forEach((l) => l());
  }
  listeners.forEach((l) => l());
  return ok;
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** 最後の進捗の保存に失敗したか */
export function saveFailed(): boolean {
  return lastFailed;
}
function subscribeFailed(l: () => void) {
  failListeners.add(l);
  return () => failListeners.delete(l);
}
export function useSaveFailed(): boolean {
  return useSyncExternalStore(subscribeFailed, saveFailed, saveFailed);
}
export function getProgress(): Progress {
  return current;
}
export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, getProgress, getProgress);
}

/** 日本時間のオフセット付き ISO 文字列（例 2026-12-17T10:15:00+09:00） */
export function nowIso(d = new Date()): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const local = new Date(d.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

function stepOf(id: string): StepProgress {
  return current.steps[id] ?? { done: false, answers: {}, checks: {} };
}
function put(id: string, s: StepProgress): boolean {
  return commit({ ...current, steps: { ...current.steps, [id]: s } });
}

export function markOpened(stepId: string): boolean {
  const s = stepOf(stepId);
  return s.openedAt ? true : put(stepId, { ...s, openedAt: nowIso() });
}

export function saveAnswer(stepId: string, decideId: string, value: unknown): boolean {
  const s = stepOf(stepId);
  return put(stepId, { ...s, answers: { ...s.answers, [decideId]: value } });
}

/** 確認問題の正誤を記録する。一度正解した問題は正解のまま。全問正解でステップを完了にする */
export function recordCheck(stepId: string, index: number, ok: boolean, total: number): boolean {
  const s = stepOf(stepId);
  const prev = s.checks[String(index)];
  const checks = { ...s.checks, [String(index)]: { ok: ok || Boolean(prev?.ok), tries: (prev?.tries ?? 0) + 1 } };
  const allOk = total > 0 && Array.from({ length: total }, (_, i) => checks[String(i)]?.ok).every(Boolean);
  let { done, doneAt, seconds } = s;
  if (!done && allOk) {
    done = true;
    doneAt = nowIso();
    if (s.openedAt) seconds = Math.max(0, Math.round((Date.parse(doneAt) - Date.parse(s.openedAt)) / 1000));
  }
  return put(stepId, { ...s, checks, done, doneAt, seconds });
}

export function resetStep(stepId: string): boolean {
  const steps = { ...current.steps };
  delete steps[stepId];
  return commit({ ...current, steps });
}

export function doneCount(p: Progress = current): number {
  return Object.values(p.steps).filter((s) => s.done).length;
}

export function exportJson(): string {
  return JSON.stringify(current, null, 2);
}

/** JSON を読み込み、端末の進捗と合わせる（完了・正解は残す方を優先、答えは端末の方を優先） */
export function importJson(text: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('ファイルが壊れているか、進捗のファイル（JSON）ではありません');
  }
  const incoming = normalize(parsed);
  const steps = { ...current.steps };
  for (const [id, s] of Object.entries(incoming.steps)) {
    const mine = steps[id];
    if (!mine) {
      steps[id] = s;
      continue;
    }
    const checks = { ...s.checks };
    for (const [k, c] of Object.entries(mine.checks)) {
      const o = checks[k];
      checks[k] = { ok: c.ok || Boolean(o?.ok), tries: Math.max(c.tries, o?.tries ?? 0) };
    }
    steps[id] = {
      done: mine.done || s.done,
      doneAt: [mine.doneAt, s.doneAt].filter(Boolean).sort()[0],
      openedAt: [mine.openedAt, s.openedAt].filter(Boolean).sort()[0],
      seconds: mine.seconds ?? s.seconds,
      answers: { ...s.answers, ...mine.answers },
      checks,
    };
  }
  return commit({ version: 1, steps });
}

/** テスト用 */
export function _resetForTest(p: Progress = empty()) {
  current = p;
  lastFailed = false;
}
