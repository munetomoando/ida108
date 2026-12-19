// 保存した図を localStorage（キー ida108.figures.v1）に置く。進捗（ida108.v1）とは別のキーにする。
// ただし localStorage の上限はキーごとではなくオリジン全体（<user>.github.io の他の教材とも共有）なので、
// 図が多いと進捗の保存も失敗しうる。そのときは画面上部で知らせる（progress.ts の saveFailed）
import { nowIso } from './progress';

export const FIGURES_KEY = 'ida108.figures.v1';
/** 持ち寄りで読み込んだカードと図の記録（中身は share.ts が扱う）。図を消したときに、ここからも外す */
export const SHARED_KEY = 'ida108.shared.v1';

export type Figure = { id: string; stepId: string; title: string; kind: 'svg' | 'png'; data: string; savedAt: string };

function read(): Figure[] {
  try {
    const raw = localStorage.getItem(FIGURES_KEY);
    const x = raw ? JSON.parse(raw) : [];
    return Array.isArray(x) ? x.filter((f) => f && typeof f.id === 'string' && typeof f.data === 'string') : [];
  } catch {
    return [];
  }
}

function write(list: Figure[]): boolean {
  try {
    localStorage.setItem(FIGURES_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

const listeners = new Set<() => void>();
export function subscribeFigures(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const notify = () => listeners.forEach((l) => l());
/** 図の保存内容を別の場所（持ち寄りの読み込み）で書き換えたときに、画面へ知らせる */
export const notifyFigures = notify;

export function listFigures(): Figure[] {
  return read();
}

/** 図を保存する。同じステップの同じ図（中身が同じ）がすでにあれば足さず、duplicate: true を返す */
export function saveFigure(f: Omit<Figure, 'id' | 'savedAt'>): { ok: true; duplicate?: true } | { ok: false; reason: 'quota' } {
  const list = read();
  if (list.some((g) => g.stepId === f.stepId && g.kind === f.kind && g.data === f.data)) return { ok: true, duplicate: true };
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (!write([...list, { ...f, id, savedAt: nowIso() }])) return { ok: false, reason: 'quota' };
  notify();
  return { ok: true };
}

export function deleteFigure(id: string): void {
  write(read().filter((f) => f.id !== id));
  try {
    const raw = localStorage.getItem(SHARED_KEY);
    const x = raw ? JSON.parse(raw) : null;
    if (x && Array.isArray(x.figureIds) && x.figureIds.includes(id))
      localStorage.setItem(SHARED_KEY, JSON.stringify({ ...x, figureIds: x.figureIds.filter((y: unknown) => y !== id) }));
  } catch { /* 記録が壊れていても、図を消すことはできる */ }
  notify();
}
