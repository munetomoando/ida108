import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import Ajv from 'ajv';
// @ts-expect-error 型定義のない .mjs
import { contentProblems } from '../../scripts/content-rules.mjs';
import type { Catalog, Step } from '../../src/content/types';

const schema = JSON.parse(readFileSync('schema/step.schema.json', 'utf8'));
const catalog = JSON.parse(readFileSync('content/weeks.json', 'utf8')) as Catalog;
const dir = 'content/steps';
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
const steps: Step[] = files.map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));
const validate = new Ajv({ allErrors: true, allowUnionTypes: true }).compile(schema);

const opt = (correct = false) => ({ text: '選択肢', correct, why: '理由' });
/** テスト用の最小のステップ。上書きして使う */
function fx(id: string, over: Partial<Step> = {}): Step {
  const week = Math.floor((Number(id) - 1) / 8) + 1;
  return {
    id, week, title: `題${id}`,
    request: { from: '店舗運営部の課長', text: '依頼の文' },
    predict: [],
    work: { type: 'none' },
    result: '結果の文',
    reveal: '種明かしの文',
    name: null,
    check: [{ question: '問い', options: [opt(true), opt(), opt(), opt()] }],
    card: null,
    ...over,
  };
}
const cat = (...ws: { id: number; steps: [string, string][]; card?: string }[]): Catalog => ({
  weeks: ws.map((w) => ({ id: w.id, dept: '部', issue: '課題', mode: w.id <= 7 ? 'explore' as const : 'r' as const, card: w.card ?? 'カードの文', steps: w.steps.map(([id, title]) => ({ id, title })) })),
});
const exploreWork = { type: 'explore', data: 'a.csv', pipeline: {}, editable: ['filter'] } as const;
const rWork = { type: 'r', data: ['a.csv'], code: 'x <- 1' } as const;

describe('contentProblems（fixture）', () => {
  const c1 = cat({ id: 1, steps: [['001', '題001'], ['002', '題002']], card: 'カード' });
  it('問題のないステップは空', () => {
    expect(contentProblems([fx('001'), fx('002', { card: 'カード' })], c1)).toEqual([]);
  });
  it('① weeks.json にない番号', () => {
    expect(contentProblems([fx('003')], c1).some((p: string) => p.includes('003') && p.includes('weeks.json にない'))).toBe(true);
  });
  it('② 題名の食い違い', () => {
    expect(contentProblems([fx('001', { title: '違う' })], c1).some((p: string) => p.includes('題名'))).toBe(true);
  });
  it('③ 確認問題の正解が1つでない', () => {
    const none = fx('001', { check: [{ question: 'q', options: [opt(), opt()] }] });
    const two = fx('001', { check: [{ question: 'q', options: [opt(true), opt(true)] }] });
    expect(contentProblems([none], c1).some((p: string) => p.includes('正解が 0'))).toBe(true);
    expect(contentProblems([two], c1).some((p: string) => p.includes('正解が 2'))).toBe(true);
  });
  it('④ カードは最後だけ・weeks.json と同じ', () => {
    expect(contentProblems([fx('001', { card: 'カード' })], c1).some((p: string) => p.includes('最後'))).toBe(true);
    expect(contentProblems([fx('002', { card: '別の文' })], c1).some((p: string) => p.includes('weeks.json'))).toBe(true);
  });
  it('⑤ name.term が命名より前の段に出る', () => {
    const name = { term: '平均', en: 'mean', definition: 'd', job: 'j' };
    for (const key of ['title', 'result', 'reveal'] as const) {
      const s = fx('001', { name, [key]: `これは平均の話`, ...(key === 'title' ? {} : {}) });
      const c = key === 'title' ? cat({ id: 1, steps: [['001', 'これは平均の話']] }) : c1;
      expect(contentProblems([s], c).some((p: string) => p.includes('先に')), key).toBe(true);
    }
    const en = { term: 'Median', en: 'median', definition: 'd', job: 'j' };
    expect(contentProblems([fx('001', { name: en, request: { from: 'a', text: 'the MEDIAN を見る' } })], c1).some((p: string) => p.includes('先に'))).toBe(true);
    expect(contentProblems([fx('001', { name, predict: [{ id: 'p', type: 'choice', prompt: '平均は', options: ['a', 'b'] }] })], c1).some((p: string) => p.includes('先に'))).toBe(true);
    expect(contentProblems([fx('001', { name, work: { ...exploreWork, data: '平均.csv' } })], c1).some((p: string) => p.includes('先に'))).toBe(true);
  });
  it('⑤ 命名の段（check など）に出るのは良い', () => {
    const name = { term: '平均', en: 'mean', definition: '平均とは', job: 'j' };
    expect(contentProblems([fx('001', { name, check: [{ question: '平均は？', options: [opt(true), opt()] }] })], c1)).toEqual([]);
  });
  it('⑥ 第1〜7回に r、第8〜14回に explore', () => {
    expect(contentProblems([fx('001', { work: rWork })], c1).some((p: string) => p.includes("'r'"))).toBe(true);
    const c8 = cat({ id: 8, steps: [['057', '題057']] });
    expect(contentProblems([fx('057', { work: exploreWork })], c8).some((p: string) => p.includes("'explore'"))).toBe(true);
    expect(contentProblems([fx('057', { work: rWork, card: 'カードの文' })], c8)).toEqual([]);
    expect(contentProblems([fx('001', { work: exploreWork })], c1)).toEqual([]);
  });
  it('⑦ {{answer}} があるのに answerFrom がない', () => {
    const bad = fx('001', { result: '答えは{{answer}}です', work: exploreWork });
    expect(contentProblems([bad], c1).some((p: string) => p.includes('answerFrom'))).toBe(true);
    const ok = fx('001', { result: '答えは{{answer}}です', work: { ...exploreWork, answerFrom: { row: 0, col: 'x' } } });
    expect(contentProblems([ok], c1)).toEqual([]);
    const rOk = fx('057', { result: '{{answer}}', work: { ...rWork, answerFrom: 'mean(x)' } });
    expect(contentProblems([rOk], cat({ id: 8, steps: [['057', '題057']] })).filter((p: string) => p.includes('answerFrom'))).toEqual([]);
    const none = fx('001', { result: '{{answer}}', work: { type: 'none' } });
    expect(contentProblems([none], c1).some((p: string) => p.includes('answerFrom'))).toBe(true);
  });
  it('step.week が weeks.json と違う', () => {
    expect(contentProblems([fx('001', { week: 2 })], c1).some((p: string) => p.includes('回'))).toBe(true);
  });
});

describe('スキーマ', () => {
  it('fixture はスキーマに合い、壊れたものは合わない', () => {
    expect(validate(fx('001'))).toBe(true);
    expect(validate(fx('001', { work: exploreWork, predict: [{ id: 'p', type: 'number', prompt: 'q', min: 0, max: 9 }] }))).toBe(true);
    expect(validate(fx('057', { work: { ...rWork, quiz: { kind: 'edit', question: 'q', solution: 's', check: 'c', hints: ['h'] } } }))).toBe(true);
    expect(validate({ ...fx('001'), extra: 1 })).toBe(false);
    expect(validate(fx('001', { work: { type: 'r' } as never }))).toBe(false);
  });
});

describe('全教材', () => {
  it('weeks.json は14回で、mode が回に合う', () => {
    expect(catalog.weeks).toHaveLength(14);
    catalog.weeks.forEach((w, i) => {
      expect(w.id).toBe(i + 1);
      expect(w.mode).toBe(w.id <= 7 ? 'explore' : 'r');
      expect(w.dept && w.issue && w.card).toBeTruthy();
    });
  });
  it('全ステップがスキーマに合う', () => {
    for (const s of steps) expect(validate(s) ? '' : `${s.id}: ${JSON.stringify(validate.errors)}`).toBe('');
  });
  it('内容の決まりに合う', () => {
    expect(contentProblems(steps, catalog)).toEqual([]);
  });
  it('各回のステップ数は8（第14回は4）。そろうまでは、ある分だけを数える', () => {
    for (const w of catalog.weeks) {
      const target = w.id === 14 ? 4 : 8;
      expect(w.steps.length).toBeLessThanOrEqual(target);
      const have = steps.filter((s) => s.week === w.id).length;
      expect(have).toBeLessThanOrEqual(w.steps.length);
    }
    if (steps.length === 108) for (const w of catalog.weeks) expect(w.steps).toHaveLength(w.id === 14 ? 4 : 8);
  });
  it('ステップ番号は各回の範囲に入る', () => {
    for (const w of catalog.weeks) for (const s of w.steps) {
      const n = Number(s.id);
      expect(n).toBeGreaterThanOrEqual((w.id - 1) * 8 + 1);
      expect(n).toBeLessThanOrEqual(w.id === 14 ? 108 : w.id * 8);
    }
  });
});
