import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEY, _resetForTest, exportJson, getProgress, importJson, markOpened, normalize, recordCheck, saveAnswer } from '../../src/store/progress';

beforeEach(() => {
  _resetForTest();
});

describe('progress', () => {
  it('判断の答えが残る', () => {
    saveAnswer('001', 'a', 1);
    saveAnswer('001', 'b', 40);
    expect(getProgress().steps['001'].answers).toEqual({ a: 1, b: 40 });
  });
  it('確認問題は回数を数え、全問正解で完了。完了後は戻らない', () => {
    markOpened('011');
    recordCheck('011', 0, false, 2);
    recordCheck('011', 0, true, 2);
    expect(getProgress().steps['011'].done).toBe(false);
    recordCheck('011', 1, true, 2);
    const s = getProgress().steps['011'];
    expect(s.checks['0']).toEqual({ ok: true, tries: 2 });
    expect(s.done).toBe(true);
    expect(typeof s.doneAt).toBe('string');
    expect(typeof s.seconds).toBe('number');
    recordCheck('011', 0, false, 2);
    expect(getProgress().steps['011'].done).toBe(true);
    expect(getProgress().steps['011'].checks['0'].ok).toBe(true);
  });
  it('壊れた JSON は読み込まず、端末の記録を消さない', () => {
    saveAnswer('001', 'a', 0);
    expect(() => importJson('{oops')).toThrow();
    expect(() => importJson('{"version":2,"steps":{}}')).toThrow(/版/);
    expect(getProgress().steps['001'].answers.a).toBe(0);
  });
  it('書き出しと読み込みで完了が合わさる', () => {
    recordCheck('002', 0, true, 1);
    const text = exportJson();
    _resetForTest();
    saveAnswer('003', 'a', 1);
    importJson(text);
    expect(getProgress().steps['002'].done).toBe(true);
    expect(getProgress().steps['003'].answers.a).toBe(1);
  });
});

describe('保存キー', () => {
  it('キーは ids108.v1（gt108 の進捗と混ざらない）', () => {
    expect(STORAGE_KEY).toBe('ids108.v1');
  });
  it('正しい形の進捗は読み込め、版が違うものは断る', () => {
    expect(normalize({ version: 1, steps: {} })).toEqual({ version: 1, steps: {} });
    expect(() => normalize({ version: 2, steps: {} })).toThrow(/版/);
  });
});
