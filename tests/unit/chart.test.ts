import { describe, expect, it } from 'vitest';
import { niceTicks } from '../../src/components/Chart';

describe('niceTicks', () => {
  it('0〜97 を 5 本なら 0,20,...,100', () => {
    expect(niceTicks(0, 97, 5)).toEqual([0, 20, 40, 60, 80, 100]);
  });
  it('範囲を必ず含む', () => {
    const t = niceTicks(3.2, 18.7, 5);
    expect(t[0]).toBeLessThanOrEqual(3.2);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(18.7);
  });
  it('小数の刻みでも誤差が出ない', () => {
    expect(niceTicks(0, 1, 5)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });
  it('min と max が同じでも止まらない', () => {
    const t = niceTicks(5, 5, 5);
    expect(t.length).toBeGreaterThanOrEqual(2);
    expect(t[0]).toBeLessThanOrEqual(5);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(5);
  });
  it('負の値を含む', () => {
    expect(niceTicks(-45, 55, 5)).toEqual([-60, -40, -20, 0, 20, 40, 60]);
  });
});

import { build, inlineCssVars, labelWidth, minMax } from '../../src/components/Chart';

describe('点が非常に多いとき', () => {
  it('minMax は 30 万件でも落ちない', () => {
    const vs = Array.from({ length: 300_000 }, (_, i) => i - 5);
    expect(minMax(vs)).toEqual([-5, 299_994]);
  });
  it('散布図のモデルは 30 万点でも RangeError にならない', () => {
    const rows = Array.from({ length: 300_000 }, (_, i) => ({ a: i, b: i % 977 }));
    expect(() => build(rows, { kind: 'scatter', x: 'a', y: 'b' })).not.toThrow();
  });
});

describe('inlineCssVars', () => {
  it('var(...) を実色に置き換え、var( が残らない', () => {
    const svg = '<rect fill="var(--accent)" stroke="var(--line, #000)"/><circle fill="var(--surface)"/>';
    const out = inlineCssVars(svg, (n) => ({ '--accent': '#2747d6', '--line': '#1d2140', '--surface': '#ffffff' })[n] ?? '');
    expect(out).not.toContain('var(');
    expect(out).toContain('fill="#2747d6"');
    expect(out).toContain('stroke="#1d2140"');
  });
});

describe('横軸の文字が長いとき（棒グラフ）', () => {
  const items = ['おでん', 'ホットコーヒー', 'からあげ', '中華まん', 'アイスクリーム', 'アイスコーヒー', '麦茶', 'スポーツドリンク', 'ビニール傘', '冷やし中華'];
  it('文字の幅は全角を大きさ、半角を0.55倍で見積もる', async () => {
    const { labelWidth } = await import('../../src/components/Chart');
    expect(labelWidth('ホットコーヒー')).toBe(84);
    expect(labelWidth('S01')).toBeCloseTo(19.8);
  });
  it('10品目の名前は隣と重なるので回し、図の下を広げる。どの棒にも名前を付ける', () => {
    const m = build(items.map((item, i) => ({ item, total: 100 - i })), { kind: 'bar', x: 'item', y: 'total' })!;
    expect(m.rotate).toBe(true);
    expect(m.extra).toBeGreaterThan(0);
    expect(m.xTicks.map((t) => t.label)).toEqual(items);
  });
  it('20店の番号（S01 など）は短いので回さない。20本とも名前を付ける', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ s: `S${String(i + 1).padStart(2, '0')}`, t: i }));
    const m = build(rows, { kind: 'bar', x: 's', y: 't' })!;
    expect(m.rotate).toBe(false);
    expect(m.extra).toBe(0);
    expect(m.xTicks).toHaveLength(20);
  });
  it('折れ線は順のある軸なので、31日分は間引く', () => {
    const rows = Array.from({ length: 31 }, (_, i) => ({ d: `2025-12-${String(i + 1).padStart(2, '0')}`, t: i }));
    const m = build(rows, { kind: 'line', x: 'd', y: 't' })!;
    expect(m.xTicks.length).toBeLessThan(31);
  });
  it('縦軸が 10,000,000 まである31日の折れ線（ステップ6）でも、日付は回さずに間引いて並べる', () => {
    const rows = Array.from({ length: 31 }, (_, i) => ({ d: `2025-12-${String(i + 1).padStart(2, '0')}`, t: 5_800_000 + i * 100_000 }));
    const m = build(rows, { kind: 'line', x: 'd', y: 't' })!;
    expect(m.rotate).toBe(false);
    // 最後の点（12月31日）の日付が、点の真下に出て、図の右端からはみ出さない
    const last = m.xTicks.at(-1)!;
    expect(last.label).toBe('2025-12-31');
    expect(last.at).toBe(30);
    expect(m.right).toBeGreaterThan(16);
    for (const t of m.xTicks) expect(m.xs(t.at) + labelWidth(t.label) / 2).toBeLessThanOrEqual(640);
  });
});

describe('縦軸の目盛りの文字が長いとき', () => {
  it('10,000,000 が入るだけ左の余白を広げる（縦軸の名前とも重ならない）', async () => {
    const { leftMargin, labelWidth } = await import('../../src/components/Chart');
    const m = build([{ a: 'x', b: 9_000_000 }, { a: 'y', b: 1 }], { kind: 'bar', x: 'a', y: 'b' })!;
    expect(m.yTicks.at(-1)).toBe(10_000_000);
    expect(m.left).toBe(leftMargin(m.yTicks));
    // 目盛りの文字の左端（left − 8 − 幅）が、縦軸の名前（左端から26）より右にある
    expect(m.left - 8 - labelWidth('10,000,000')).toBeGreaterThanOrEqual(26);
  });
  it('目盛りの文字が短いときは、左の余白はもとの64のまま', () => {
    const m = build([{ a: 'x', b: 97 }], { kind: 'bar', x: 'a', y: 'b' })!;
    expect(m.left).toBe(64);
  });
});

describe('点の図の色分け', () => {
  it('色分けの列があれば、群の名前と色の凡例を付け、図の下に収める', async () => {
    const { legendLayout } = await import('../../src/components/Chart');
    const rows = [{ x: 1, y: 2, g: 'おでん' }, { x: 2, y: 3, g: 'からあげ' }, { x: 3, y: 1, g: 'おでん' }];
    const m = build(rows, { kind: 'scatter', x: 'x', y: 'y', color: 'g' })!;
    expect(m.legend!.map((l) => l.label)).toEqual(['おでん', 'からあげ']);
    expect(new Set(m.legend!.map((l) => l.color)).size).toBe(2);
    const lg = legendLayout(m.legend!, m.left, m.right, 360);
    expect(lg.height).toBeGreaterThan(0);
    for (const it of lg.items) expect(it.x + 14 + labelWidth(it.label)).toBeLessThanOrEqual(640 - m.right);
    expect(build(rows, { kind: 'scatter', x: 'x', y: 'y' })!.legend).toBeUndefined();
  });
});
