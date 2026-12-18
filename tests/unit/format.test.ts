import { describe, expect, it } from 'vitest';
import { fmtCell } from '../../src/content/format';

describe('表のセルの数値の書き方', () => {
  it('整数はけた区切りだけ', () => {
    expect(fmtCell(1475)).toBe('1,475');
    expect(fmtCell(0)).toBe('0');
  });
  it('小数はけた区切りを入れ、小数第1位にそろえる', () => {
    expect(fmtCell(1467.857)).toBe('1,467.9');
    expect(fmtCell(1593.7)).toBe('1,593.7');
    expect(fmtCell(7.6)).toBe('7.6');
    expect(fmtCell(686.151)).toBe('686.2');
    expect(fmtCell(-12.04)).toBe('-12.0');
  });
  it('絶対値が1未満の小数は、0.0 にならないよう有効数字3けた', () => {
    expect(fmtCell(0.04567)).toBe('0.0457');
    expect(fmtCell(0.25)).toBe('0.25');
  });
});
