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

import { build, inlineCssVars, minMax } from '../../src/components/Chart';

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
