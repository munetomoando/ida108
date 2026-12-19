// グループの持ち寄りファイルと、提案1枚の下書き。サーバーはないので、各自が書き出したファイルを代表者の画面で読み込む。
// 持ち寄りファイルは kind: 'ida108-share' で進捗ファイル（kind がない）と見分ける。
//
// 読み込んだものの置き場所：
//   - 図：自分の図と同じ ida108.figures.v1 に足す（id が同じ図は足さない）。どれが持ち寄りかは ida108.shared.v1 の figureIds に残す
//   - カード：ida108.shared.v1 の cards に置く。進捗（ida108.v1）は変えないので、読み込んでもステップは完了にならない。
//     画面では自分のカード（進捗から決まる）と分けて「持ち寄り」と示す
// どちらかの保存に失敗したときは、両方とも読み込む前の内容に戻す
import { weeks } from '../content/loader';
import { FIGURES_KEY, SHARED_KEY, listFigures, notifyFigures } from './figures';
import type { Figure } from './figures';

export { SHARED_KEY };
export const PROPOSAL_KEY = 'ida108.proposal.v1';

export type ShareFile = { kind: 'ida108-share'; version: 1; cards: { week: number; text: string }[]; figures: Figure[] };
export type Proposal = { group: string; roles: string; conclusion: string; figureId: string | null;
                         numbers: string; actions: string; cautions: string };
type Shared = { cards: { week: number; text: string }[]; figureIds: string[] };

const isObj = (x: unknown): x is Record<string, unknown> => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === 'string';

function readShared(): Shared {
  try {
    const raw = localStorage.getItem(SHARED_KEY);
    const x: unknown = raw ? JSON.parse(raw) : null;
    if (!isObj(x)) return { cards: [], figureIds: [] };
    return {
      cards: Array.isArray(x.cards) ? x.cards.filter((c): c is Shared['cards'][number] => validCard(c)) : [],
      figureIds: Array.isArray(x.figureIds) ? x.figureIds.filter(str) : [],
    };
  } catch {
    return { cards: [], figureIds: [] };
  }
}

const listeners = new Set<() => void>();
export function subscribeShared(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 持ち寄りで読み込んだカード（回の順） */
export function listSharedCards(): { week: number; text: string }[] {
  return readShared().cards;
}
/** その図が、持ち寄りで読み込んだものか */
export function isSharedFigure(id: string): boolean {
  return readShared().figureIds.includes(id);
}

/** 選んだ回の分析カードと、選んだ図を、持ち寄りファイル（JSON の文字列）にする */
export function exportShare(cardWeeks: number[], figureIds: string[]): string {
  const want = new Set(cardWeeks);
  const ids = new Set(figureIds);
  const file: ShareFile = {
    kind: 'ida108-share',
    version: 1,
    cards: weeks.filter((w) => want.has(w.id)).map((w) => ({ week: w.id, text: w.card })),
    figures: listFigures().filter((f) => ids.has(f.id)),
  };
  return JSON.stringify(file, null, 2);
}

const NOT_JSON = '読み込めませんでした。ファイルが壊れているか、持ち寄りファイル（JSON）ではありません。今の図とカードはそのままです。';
const BAD_SHAPE = '読み込めませんでした。持ち寄りファイルの中身の形が正しくありません。今の図とカードはそのままです。';

/** カードは第1〜14回のどれか */
function validCard(c: unknown): c is { week: number; text: string } {
  return isObj(c) && Number.isInteger(c.week) && (c.week as number) >= 1 && (c.week as number) <= 14 && str(c.text);
}

function validFigure(x: unknown): x is Figure {
  if (!isObj(x) || !str(x.id) || !x.id || !str(x.stepId) || !str(x.title) || !str(x.savedAt) || !str(x.data)) return false;
  // 図は <img> で表示する。SVG は文字列、PNG は data URL だけを受け付ける
  if (x.kind === 'svg') return x.data.trimStart().startsWith('<');
  if (x.kind === 'png') return x.data.startsWith('data:image/png;base64,');
  return false;
}

/** 持ち寄りファイルを読み込み、図とカードを足す。断るときは、今の図とカードを変えずに日本語の理由を返す */
/** skipped：持ち寄りの図と識別子（id）が同じで中身が違う図があり、足さなかった枚数（0 のときは付けない） */
export function importShare(json: string): { ok: true; added: number; skipped?: number } | { ok: false; message: string } {
  let x: unknown;
  try {
    x = JSON.parse(json);
  } catch {
    return { ok: false, message: NOT_JSON };
  }
  if (!isObj(x)) return { ok: false, message: NOT_JSON };
  if (x.kind === undefined && 'steps' in x)
    return { ok: false, message: 'これは進捗のファイルです。持ち寄りファイルを選んでください（進捗は「進捗」の画面で読み込みます）。今の図とカードはそのままです。' };
  if (x.kind !== 'ida108-share') return { ok: false, message: '持ち寄りファイルではありません。「持ち寄りファイルを書き出す」で作ったファイルを選んでください。今の図とカードはそのままです。' };
  if (x.version !== 1) return { ok: false, message: 'この持ち寄りファイルは版が違うため読み込めません。版1のファイルが必要です。今の図とカードはそのままです。' };
  if (!Array.isArray(x.cards) || !Array.isArray(x.figures)) return { ok: false, message: BAD_SHAPE };
  if (!x.cards.every(validCard)) return { ok: false, message: BAD_SHAPE };
  if (!x.figures.every(validFigure)) return { ok: false, message: BAD_SHAPE };
  const cards = x.cards as { week: number; text: string }[];
  const figures = x.figures as Figure[];

  const mine = listFigures();
  const shared = readShared();
  const have = new Map(mine.map((f) => [f.id, f]));
  const newFigures: Figure[] = [];
  let skipped = 0;
  for (const f of figures) {
    const same = have.get(f.id);
    if (same) {
      if (same.data !== f.data || same.kind !== f.kind) skipped += 1;
      continue;
    }
    have.set(f.id, f);
    newFigures.push({ id: f.id, stepId: f.stepId, title: f.title, kind: f.kind, data: f.data, savedAt: f.savedAt });
  }
  const cardKey = (c: { week: number; text: string }) => `${c.week}\n${c.text}`;
  const haveCards = new Set(shared.cards.map(cardKey));
  const newCards: { week: number; text: string }[] = [];
  for (const c of cards) {
    if (haveCards.has(cardKey(c))) continue;
    haveCards.add(cardKey(c));
    newCards.push({ week: c.week, text: c.text });
  }
  const added = newFigures.length + newCards.length;
  const done = (): { ok: true; added: number; skipped?: number } => (skipped ? { ok: true, added, skipped } : { ok: true, added });
  if (added === 0) return done();

  const nextShared: Shared = {
    cards: [...shared.cards, ...newCards].sort((a, b) => a.week - b.week),
    figureIds: [...shared.figureIds, ...newFigures.map((f) => f.id)],
  };
  const prevFigures = localStorage.getItem(FIGURES_KEY);
  const prevShared = localStorage.getItem(SHARED_KEY);
  try {
    if (newFigures.length) localStorage.setItem(FIGURES_KEY, JSON.stringify([...mine, ...newFigures]));
    localStorage.setItem(SHARED_KEY, JSON.stringify(nextShared));
  } catch {
    // 途中まで書けていたら戻す（戻すのは元の長さ以下なので、あふれない）
    try {
      if (prevFigures === null) localStorage.removeItem(FIGURES_KEY); else localStorage.setItem(FIGURES_KEY, prevFigures);
      if (prevShared === null) localStorage.removeItem(SHARED_KEY); else localStorage.setItem(SHARED_KEY, prevShared);
    } catch { /* 戻せない環境でも、例外は外に出さない */ }
    return { ok: false, message: '保存先がいっぱいで読み込めませんでした。カードの一覧で古い図を消してから、もう一度読み込んでください。今の図とカードはそのままです。' };
  }
  if (newFigures.length) notifyFigures();
  listeners.forEach((l) => l());
  return done();
}

/** 持ち寄りで読み込んだカードを消す（自分のカードと図はそのまま） */
export function clearSharedCards(): void {
  try {
    localStorage.setItem(SHARED_KEY, JSON.stringify({ ...readShared(), cards: [] }));
  } catch { /* 消すだけなので、あふれることはない */ }
  listeners.forEach((l) => l());
}

export const emptyProposal = (): Proposal => ({ group: '', roles: '', conclusion: '', figureId: null, numbers: '', actions: '', cautions: '' });

export function loadProposal(): Proposal {
  try {
    const raw = localStorage.getItem(PROPOSAL_KEY);
    const x: unknown = raw ? JSON.parse(raw) : null;
    const e = emptyProposal();
    if (!isObj(x)) return e;
    const s = (k: keyof Proposal) => (str(x[k]) ? (x[k] as string) : '');
    return { group: s('group'), roles: s('roles'), conclusion: s('conclusion'), figureId: str(x.figureId) ? x.figureId : null,
             numbers: s('numbers'), actions: s('actions'), cautions: s('cautions') };
  } catch {
    return emptyProposal();
  }
}

/** 提案を保存する。保存先がいっぱいなら false（画面の入力は残る） */
export function saveProposal(p: Proposal): boolean {
  try {
    localStorage.setItem(PROPOSAL_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}
