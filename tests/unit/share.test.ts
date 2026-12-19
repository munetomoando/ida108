import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// 持ち寄りファイル（src/store/share.ts）。取り違えたファイルや壊れたファイルは断り、今の図とカードは変えない。
// localStorage の代わり。quota = true のあいだ、setItem は QuotaExceededError を投げる
function fakeStorage() {
  const m = new Map<string, string>();
  const s = {
    quota: false,
    /** このキーへの書き込みだけを失敗させる */
    failKey: null as string | null,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem(k: string, v: string) {
      if (s.quota || k === s.failKey) throw new DOMException('quota', 'QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
    keys: () => [...m.keys()].sort(),
  };
  return s;
}

let store: ReturnType<typeof fakeStorage>;
beforeEach(() => {
  store = fakeStorage();
  (globalThis as unknown as { localStorage: unknown }).localStorage = store;
});
afterEach(() => {
  delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
});

const fig = (id: string, title = `図${id}`) => ({ id, stepId: '023', title, kind: 'svg' as const, data: '<svg xmlns="http://www.w3.org/2000/svg"/>', savedAt: '2026-12-18T10:00:00+09:00' });
const shareJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ kind: 'ida108-share', version: 1, cards: [{ week: 3, text: '相手の持ち寄りカード' }], figures: [fig('b1', '相手の図')], ...over });

/** 今の図・持ち寄りカード・進捗の保存内容をまとめて取る（変わっていないことを確かめるため） */
const snapshot = () => Object.fromEntries(store.keys().map((k) => [k, store.getItem(k)]));

async function seed() {
  const figures = await import('../../src/store/figures');
  figures.saveFigure({ stepId: '023', title: '自分の図', kind: 'svg', data: '<svg/>' });
  store.setItem('ida108.v1', JSON.stringify({ version: 1, steps: { '024': { done: true, answers: {}, checks: {} } } }));
  const share = await import('../../src/store/share');
  expect(share.importShare(shareJson({ figures: [], cards: [{ week: 1, text: '前に読み込んだカード' }] }))).toEqual({ ok: true, added: 1 });
  return share;
}

describe('importShare：断る場合（今の図とカードは変わらない）', () => {
  const progressFiles: [string, string][] = [
    ['ida108 の進捗ファイル', JSON.stringify({ version: 1, steps: { '001': { done: true, answers: {}, checks: {} } } })],
    ['gt108 の進捗ファイル', JSON.stringify({ version: 1, steps: { '001': { done: true, decisions: {}, checks: {} } }, savedAt: '2026-06-01' })],
  ];
  for (const [label, text] of progressFiles) {
    it(`①${label}（kind がない）`, async () => {
      const share = await seed();
      const before = snapshot();
      const r = share.importShare(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/進捗のファイル/);
      expect(snapshot()).toEqual(before);
    });
  }

  it('②壊れた JSON', async () => {
    const share = await seed();
    const before = snapshot();
    for (const text of ['{壊れた', '', 'null', '[1,2]', '"文字"']) {
      const r = share.importShare(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/[ぁ-んァ-ン]/);
    }
    expect(snapshot()).toEqual(before);
  });

  it('③version が 2', async () => {
    const share = await seed();
    const before = snapshot();
    const r = share.importShare(shareJson({ version: 2 }));
    expect(r).toEqual({ ok: false, message: expect.stringMatching(/版1のファイルが必要です/) });
    expect(snapshot()).toEqual(before);
  });

  it('kind が違う・中身の形が違う', async () => {
    const share = await seed();
    const before = snapshot();
    for (const text of [
      shareJson({ kind: 'gt108-share' }),
      shareJson({ figures: [{ id: 'x', data: 1 }] }),
      shareJson({ figures: [{ ...fig('x'), kind: 'html' }] }),
      shareJson({ figures: [{ ...fig('x'), kind: 'png', data: 'javascript:alert(1)' }] }),
      shareJson({ cards: [{ week: '3', text: 'a' }] }),
      shareJson({ cards: 'カード' }),
      shareJson({ cards: [{ week: 0, text: 'a' }] }),
      shareJson({ cards: [{ week: 15, text: 'a' }] }),
    ]) {
      const r = share.importShare(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/[ぁ-んァ-ン]/);
    }
    expect(snapshot()).toEqual(before);
  });

  it('保存先がいっぱいなら断り、図もカードも変えない', async () => {
    const share = await seed();
    const before = snapshot();
    store.quota = true;
    const r = share.importShare(shareJson());
    expect(r).toEqual({ ok: false, message: expect.stringMatching(/保存先がいっぱい/) });
    expect(snapshot()).toEqual(before);
  });
});

describe('importShare：途中で失敗した場合', () => {
  it('図の書き込みは通り、持ち寄りの記録だけ失敗したら、図（ida108.figures.v1）も元に戻す', async () => {
    const share = await seed();
    const before = snapshot();
    store.failKey = 'ida108.shared.v1';
    const r = share.importShare(shareJson());
    expect(r).toEqual({ ok: false, message: expect.stringMatching(/保存先がいっぱい/) });
    expect(snapshot()).toEqual(before);
    const { listFigures } = await import('../../src/store/figures');
    expect(listFigures().map((f) => f.title)).toEqual(['自分の図']);
  });
});

describe('importShare：読み込む場合', () => {
  it('同じ識別子で中身の違う図は足さず、その枚数を返す', async () => {
    const share = await seed();
    expect(share.importShare(shareJson())).toEqual({ ok: true, added: 2 });
    const other = { ...fig('b1', '別の図'), data: '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>' };
    expect(share.importShare(shareJson({ cards: [], figures: [other, fig('b2')] }))).toEqual({ ok: true, added: 1, skipped: 1 });
  });

  it('持ち寄りの図を消すと、持ち寄りの記録からも外れる', async () => {
    const share = await seed();
    share.importShare(shareJson());
    const { deleteFigure } = await import('../../src/store/figures');
    deleteFigure('b1');
    expect(share.isSharedFigure('b1')).toBe(false);
    expect(JSON.parse(store.getItem('ida108.shared.v1')!).figureIds).toEqual([]);
    expect(share.listSharedCards().length).toBe(2);
  });

  it('④同じ図を2回読み込んでも重複しない（図の id で見分ける）', async () => {
    const share = await seed();
    const { listFigures } = await import('../../src/store/figures');
    expect(share.importShare(shareJson())).toEqual({ ok: true, added: 2 });
    expect(share.importShare(shareJson())).toEqual({ ok: true, added: 0 });
    expect(listFigures().map((f) => f.title)).toEqual(['自分の図', '相手の図']);
    expect(share.listSharedCards()).toEqual([{ week: 1, text: '前に読み込んだカード' }, { week: 3, text: '相手の持ち寄りカード' }]);
  });

  it('読み込んだ図は持ち寄りとして見分けられ、進捗（完了）は変えない', async () => {
    const share = await seed();
    const progress = store.getItem('ida108.v1');
    share.importShare(shareJson());
    const { listFigures } = await import('../../src/store/figures');
    const mine = listFigures().find((f) => f.title === '自分の図')!;
    expect(share.isSharedFigure('b1')).toBe(true);
    expect(share.isSharedFigure(mine.id)).toBe(false);
    expect(store.getItem('ida108.v1')).toBe(progress);
  });

  it('自分が書き出したファイルを自分で読み込んでも、自分の図は持ち寄りにならない', async () => {
    const figures = await import('../../src/store/figures');
    figures.saveFigure({ stepId: '023', title: '自分の図', kind: 'svg', data: '<svg/>' });
    const share = await import('../../src/store/share');
    const id = figures.listFigures()[0].id;
    expect(share.importShare(share.exportShare([], [id]))).toEqual({ ok: true, added: 0 });
    expect(share.isSharedFigure(id)).toBe(false);
  });
});

describe('exportShare', () => {
  it('選んだ回のカードと選んだ図だけを、kind と version 付きで書き出す', async () => {
    const figures = await import('../../src/store/figures');
    figures.saveFigure({ stepId: '023', title: '図A', kind: 'svg', data: '<svg/>' });
    figures.saveFigure({ stepId: '062', title: '図B', kind: 'png', data: 'data:image/png;base64,AAAA' });
    const [a] = figures.listFigures();
    const { exportShare } = await import('../../src/store/share');
    const { weeks } = await import('../../src/content/loader');
    const f = JSON.parse(exportShare([13, 3], [a.id, 'ない図']));
    expect(f.kind).toBe('ida108-share');
    expect(f.version).toBe(1);
    expect(f.cards).toEqual([3, 13].map((w) => ({ week: w, text: weeks.find((x) => x.id === w)!.card })));
    expect(f.figures.map((x: { title: string }) => x.title)).toEqual(['図A']);
  });
});

describe('提案（ida108.proposal.v1）', () => {
  it('保存して読み戻せる。壊れた保存内容は空の提案として扱う', async () => {
    const { loadProposal, saveProposal, emptyProposal } = await import('../../src/store/share');
    expect(loadProposal()).toEqual(emptyProposal());
    const p = { ...emptyProposal(), group: '3班', conclusion: '広告費を下げる交渉をする', figureId: 'b1' };
    expect(saveProposal(p)).toBe(true);
    expect(JSON.parse(store.getItem('ida108.proposal.v1')!)).toEqual(p);
    expect(loadProposal()).toEqual(p);
    store.setItem('ida108.proposal.v1', '{壊れた');
    expect(loadProposal()).toEqual(emptyProposal());
  });
  it('保存先がいっぱいなら false を返す（例外にしない）', async () => {
    const { saveProposal, emptyProposal } = await import('../../src/store/share');
    store.quota = true;
    expect(saveProposal(emptyProposal())).toBe(false);
  });
});
