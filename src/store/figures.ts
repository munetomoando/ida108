// 保存した図を localStorage（キー ids108.figures.v1）に置く。進捗（ids108.v1）とは別のキーにして、図であふれても進捗を守る
import { nowIso } from './progress';

export const FIGURES_KEY = 'ids108.figures.v1';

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

export function saveFigure(f: Omit<Figure, 'id' | 'savedAt'>): { ok: true } | { ok: false; reason: 'quota' } {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (!write([...read(), { ...f, id, savedAt: nowIso() }])) return { ok: false, reason: 'quota' };
  notify();
  return { ok: true };
}

export function deleteFigure(id: string): void {
  write(read().filter((f) => f.id !== id));
  notify();
}
