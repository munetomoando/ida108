import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Pipeline } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';

// 第1回（001・002）の本文に書いた数値を、CSV から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const rows = parseCsv(readFileSync('public/data/daily_sales.csv', 'utf8'));
const yen = (v: unknown) => Number(v).toLocaleString('ja-JP');
const all = (s: Step) => [s.request.text, s.result, s.reveal, ...s.check.flatMap((q) => [q.question, ...q.options.map((o) => o.text + o.why)])].join('\n');

describe('001 担当店の昨日の売上', () => {
  it('ステップがある', () => expect(existsSync('content/steps/001.json')).toBe(true));
  const s = load('001');
  const w = s.work as ExploreWork;
  it('昨日＝データの最終日 2025-12-31 で、新宿西口店（S01）の8分類', () => {
    const last = rows.reduce((m, r) => (String(r.date) > m ? String(r.date) : m), '');
    expect(last).toBe('2025-12-31');
    expect(runPipeline(rows, w.pipeline)).toHaveLength(8);
    expect(s.request.text).toContain('2025年12月31日');
  });
  it('売上の大きい順の1位は弁当で、その金額を本文に書いている', () => {
    const r = runPipeline(rows, w.goal as Pipeline);
    expect(r[0].category).toBe('弁当');
    expect(s.predict[0].type === 'choice' && s.predict[0].options.includes(String(r[0].category))).toBe(true);
    // 2位はおにぎり（002 の種明かしで使う）、最下位はアイス（確認2で使う）
    expect(r[1].category).toBe('おにぎり');
    expect(load('002').reveal).toContain('2位は新宿西口店ではおにぎり');
    expect(r[7].category).toBe('アイス');
    expect(s.check[1].options.find((o) => o.correct)?.why).toContain('アイス');
    expect(s.result).toContain(`${yen(r[0].sales_yen)}円`);
    expect(w.answerFrom).toEqual({ row: 0, col: 'category' });
  });
  it('客数（customers）の大きい順にすると、1位は飲料、弁当は3位', () => {
    const r = runPipeline(rows, { filter: w.pipeline.filter, arrange: [{ col: 'customers', desc: true }] });
    expect(r[0].category).toBe('飲料');
    expect(r[2].category).toBe('弁当');
    expect(s.reveal).toContain(`飲料（${r[0].customers}人）`);
    expect(s.reveal).toContain(`弁当（${r[2].customers}人）`);
  });
  it('全店・全日の行数', () => {
    expect(rows.length).toBe(116960);
    expect(s.reveal).toContain(`${yen(rows.length)}行`);
  });
});

describe('002 全店の昨日の売上を分類ごとに', () => {
  it('ステップがある', () => expect(existsSync('content/steps/002.json')).toBe(true));
  const s = load('002');
  const w = s.work as ExploreWork;
  it('最初の表は全店・全分類の合計1行', () => {
    const r = runPipeline(rows, w.pipeline);
    expect(r).toHaveLength(1);
    expect(all(s)).toContain(`${yen(r[0].total)}円`);
  });
  it('予想のヒントの金額は 001 の答え', () => {
    const r = runPipeline(rows, (load('001').work as ExploreWork).goal as Pipeline);
    expect(JSON.stringify(s.predict)).toContain(`${yen(r[0].sales_yen)}円`);
  });
  it('分類ごとに合計すると、1〜3位は弁当・飲料・おにぎりで、金額を本文に書いている', () => {
    const r = runPipeline(rows, w.goal as Pipeline);
    expect(r).toHaveLength(8);
    expect(r.slice(0, 3).map((x) => x.category)).toEqual(['弁当', '飲料', 'おにぎり']);
    expect(w.answerFrom).toEqual({ row: 0, col: 'total' });
    expect(s.result).toContain('{{answer}}');
    expect(s.result).toContain('1位は弁当');
    expect(s.result).toContain(`飲料（${yen(r[1].total)}円）`);
    expect(s.result).toContain(`おにぎり（${yen(r[2].total)}円）`);
  });
  it('20店×8分類＝160行が8行にまとまる', () => {
    const f = runPipeline(rows, { filter: w.pipeline.filter });
    expect(f).toHaveLength(160);
    expect(s.reveal).toContain('160行');
  });
});
