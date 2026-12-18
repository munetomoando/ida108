import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// localStorage の代わり。quota = true のあいだ、setItem は QuotaExceededError を投げる
function fakeStorage() {
  const m = new Map<string, string>();
  const s = {
    quota: false,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem(k: string, v: string) {
      if (s.quota) throw new DOMException('quota', 'QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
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

describe('figures', () => {
  it('保存した図を一覧でき、消せる', async () => {
    const { saveFigure, listFigures, deleteFigure } = await import('../../src/store/figures');
    expect(saveFigure({ stepId: '001', title: '図1', kind: 'svg', data: '<svg/>' })).toEqual({ ok: true });
    expect(saveFigure({ stepId: '057', title: '図2', kind: 'png', data: 'data:image/png;base64,AAAA' })).toEqual({ ok: true });
    const list = listFigures();
    expect(list.map((f) => f.title)).toEqual(['図1', '図2']);
    expect(list[0].id).not.toBe(list[1].id);
    deleteFigure(list[0].id);
    expect(listFigures().map((f) => f.title)).toEqual(['図2']);
  });

  it('保存先があふれたら quota を返し、進捗のキーの中身は変わらない', async () => {
    const { saveFigure, listFigures } = await import('../../src/store/figures');
    const progress = JSON.stringify({ version: 1, steps: { '001': { done: true, answers: {}, checks: {} } } });
    store.setItem('ids108.v1', progress);
    store.quota = true;
    expect(saveFigure({ stepId: '001', title: '図', kind: 'svg', data: '<svg/>' })).toEqual({ ok: false, reason: 'quota' });
    expect(store.getItem('ids108.v1')).toBe(progress);
    expect(listFigures()).toEqual([]);
  });

  it('同じステップの同じ図は重ねて保存しない（違う図や別のステップなら足す）', async () => {
    const { saveFigure, listFigures } = await import('../../src/store/figures');
    expect(saveFigure({ stepId: '001', title: '図', kind: 'svg', data: '<svg>a</svg>' })).toEqual({ ok: true });
    expect(saveFigure({ stepId: '001', title: '図', kind: 'svg', data: '<svg>a</svg>' })).toEqual({ ok: true, duplicate: true });
    expect(listFigures()).toHaveLength(1);
    expect(saveFigure({ stepId: '001', title: '図', kind: 'svg', data: '<svg>b</svg>' })).toEqual({ ok: true });
    expect(saveFigure({ stepId: '002', title: '図', kind: 'svg', data: '<svg>a</svg>' })).toEqual({ ok: true });
    expect(listFigures()).toHaveLength(3);
  });

  it('壊れた保存内容は空の一覧として扱う', async () => {
    const { listFigures } = await import('../../src/store/figures');
    store.setItem('ids108.figures.v1', '{壊れた');
    expect(listFigures()).toEqual([]);
  });
});
