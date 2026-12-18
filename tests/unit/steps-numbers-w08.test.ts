import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Pipeline } from '../../src/explore/pipeline';
import { pipelineToR } from '../../src/explore/toR';
import type { ExploreWork, RWork, Step } from '../../src/content/types';

// 第8回（057・058）：第1回と同じパイプラインの R のコードであること、本文の数値を確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const rows = parseCsv(readFileSync('public/data/daily_sales.csv', 'utf8'));
const stores = parseCsv(readFileSync('public/data/stores.csv', 'utf8'));
const area = new Map(stores.map((s) => [s.store_id, s.area_type]));
const yen = (v: unknown) => Number(v).toLocaleString('ja-JP');

describe('057 画面の操作を R のコードで', () => {
  it('ステップがある', () => expect(existsSync('content/steps/057.json')).toBe(true));
  const s = load('057');
  const goal002 = (load('002').work as ExploreWork).goal as Pipeline;
  it('コードは 002 の操作を pipelineToR で書いたものと同じ', () => {
    expect((s.work as RWork).code).toBe(pipelineToR(goal002, 'daily_sales.csv'));
  });
  it('本文の値は 002 の結果と同じ', () => {
    const r = runPipeline(rows, goal002);
    expect(s.result).toContain(`${yen(r[0].total)}`);
    expect(s.result).toContain(String(r[0].category));
  });
});

describe('058 1か所の書き換え', () => {
  it('ステップがある', () => expect(existsSync('content/steps/058.json')).toBe(true));
  const s = load('058');
  const w = s.work as RWork;
  const goal002 = (load('002').work as ExploreWork).goal as Pipeline;
  const byStore = (date: string) => runPipeline(rows, { ...goal002, filter: [{ col: 'date', op: '==', value: date }], group: ['store_id'] });
  it('最初のコードは 057 と同じで、正解は group_by の1か所だけが違う', () => {
    expect(w.code).toBe((load('057').work as RWork).code);
    expect(w.quiz?.kind).toBe('edit');
    if (w.quiz?.kind !== 'edit') return;
    const a = w.code.split('\n');
    const b = w.quiz.solution.split('\n');
    expect(b).toHaveLength(a.length);
    const diff = a.map((l, i) => [l, b[i]]).filter(([x, y]) => x !== y);
    expect(diff).toEqual([['  group_by(category) |>', '  group_by(store_id) |>']]);
    expect(w.quiz.solution).toBe(pipelineToR({ ...goal002, group: ['store_id'] }, 'daily_sales.csv'));
  });
  it('大晦日の店ごとの売上：最多と最少、下から4店はオフィス街', () => {
    const r = byStore('2025-12-31');
    expect(r).toHaveLength(20);
    const top = r[0], low = r[r.length - 1];
    expect(top.store_id).toBe('S17');
    expect(low.store_id).toBe('S02');
    expect(s.result).toContain(`S17（千葉駅前店・駅前）で ${yen(top.total)}円`);
    expect(s.result).toContain(`S02（品川港南店・オフィス）で ${yen(low.total)}円`);
    const bottom4 = r.slice(-4).map((x) => x.store_id);
    expect(bottom4.every((id) => area.get(id) === 'オフィス')).toBe(true);
    expect([...area.values()].filter((a) => a === 'オフィス')).toHaveLength(4);
    expect(s.result).toContain('オフィス街の4店');
  });
  it('1年前の大晦日（2024-12-31）も、下から4店はオフィス街', () => {
    const r = byStore('2024-12-31');
    expect(r.slice(-4).every((x) => area.get(x.store_id) === 'オフィス')).toBe(true);
    expect(s.reveal).toContain('2024年12月31日');
  });
  it('店の名前と立地は stores.csv と同じ', () => {
    expect(stores.find((x) => x.store_id === 'S17')?.store_name).toBe('Open24H 千葉駅前店');
    expect(stores.find((x) => x.store_id === 'S02')?.store_name).toBe('Open24H 品川港南店');
  });
});
