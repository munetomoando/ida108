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
