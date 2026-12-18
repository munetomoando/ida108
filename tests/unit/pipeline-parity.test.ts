import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runPipeline } from '../../src/explore/pipeline';
import type { Pipeline, Row, Cell } from '../../src/explore/pipeline';
import { pipelineToR } from '../../src/explore/toR';
import { parseCsv } from '../../src/explore/csv';

// JS の結果と、pipelineToR が作った R のコードを Rscript で動かした結果が一致するかを確かめる。
// Rscript がないとき、または dplyr・ggplot2・jsonlite が入っていないとき（CI の build ジョブなど）は飛ばす。
// ただし環境変数 IDS108_REQUIRE_R=1 のとき（CI の r-tests ジョブ）は、飛ばさずに失敗にする。
// IDS108_RSCRIPT で使う Rscript を指定できる（R がない場合の確認用）。
// 数値は 1e-9（大きい値は相対で 1e-9）まで一致を求める。
const root = resolve(__dirname, '../..');
const requireR = process.env.IDS108_REQUIRE_R === '1';
const rscriptCmd = process.env.IDS108_RSCRIPT
  ?? (spawnSync('/usr/local/bin/Rscript', ['--version']).status === 0 ? '/usr/local/bin/Rscript' : 'Rscript');
const rscript = spawnSync(rscriptCmd, ['-e', 'suppressPackageStartupMessages({library(dplyr); library(ggplot2); library(jsonlite)})'], { encoding: 'utf8' }).status === 0;

describe.runIf(requireR && !rscript)('R が必要な設定（IDS108_REQUIRE_R=1）', () => {
  it('Rscript と dplyr・ggplot2・jsonlite が使える', () => {
    expect.fail(`Rscript（${rscriptCmd}）か、dplyr・ggplot2・jsonlite が使えません。IDS108_REQUIRE_R=1 のときは一致のテストを飛ばせません`);
  });
});

const cases: { name: string; data: string; p: Pipeline; dir?: string }[] = [
  { name: '1 店舗で絞って先頭', data: 'daily_sales.csv', p: { filter: [{ col: 'store_id', op: '==', value: 'S01' }], head: 5 } },
  {
    name: '2 in と複数キーの並べ替え', data: 'daily_sales.csv',
    p: { filter: [{ col: 'category', op: 'in', value: ['弁当', 'おにぎり'] }, { col: 'customers', op: '>=', value: 80 }],
      arrange: [{ col: 'sales_yen', desc: true }, { col: 'customers' }], head: 10 },
  },
  {
    name: '3 客単価の平均と中央値', data: 'daily_sales.csv',
    p: { mutate: [{ as: 'unit', expr: 'sales_yen / customers' }], group: ['category'],
      summarize: [{ col: 'unit', fn: 'mean', as: 'avg_unit' }, { col: 'unit', fn: 'median', as: 'med_unit' }], arrange: [{ col: 'avg_unit', desc: true }] },
  },
  {
    name: '4 2つのキーで集計', data: 'daily_sales.csv',
    p: { filter: [{ col: 'promo', op: '==', value: 1 }], group: ['store_id', 'category'],
      summarize: [{ col: 'sales_yen', fn: 'sum', as: 'total' }, { col: 'sales_yen', fn: 'count', as: 'n' }], arrange: [{ col: 'total', desc: true }], head: 8 },
  },
  {
    name: '5 欠測を含む天気の集計', data: 'weather.csv',
    p: { summarize: [{ col: 'temp_mean', fn: 'mean', as: 'm' }, { col: 'temp_max', fn: 'max', as: 'hi' }, { col: 'temp_min', fn: 'min', as: 'lo' },
      { col: 'precip', fn: 'median', as: 'md' }, { col: 'precip', fn: 'count', as: 'n' }, { col: 'sunshine', fn: 'sum', as: 'sun' }] },
  },
  {
    name: '6 欠測を含む列で絞る・並べ替える', data: 'weather.csv',
    p: { filter: [{ col: 'precip', op: '>', value: 0 }, { col: 'weather_day', op: '!=', value: '快晴' }], arrange: [{ col: 'humidity', desc: true }, { col: 'date' }], head: 12 },
  },
  {
    name: '7 来店客数の合計', data: 'visitors.csv',
    p: { group: ['store_id'], summarize: [{ col: 'visitors', fn: 'sum', as: 'v' }], arrange: [{ col: 'v', desc: true }], head: 3 },
  },
  {
    name: '8 棒グラフ', data: 'items_daily.csv',
    p: { group: ['item'], summarize: [{ col: 'qty', fn: 'sum', as: 'total' }], arrange: [{ col: 'total', desc: true }], chart: { kind: 'bar', x: 'item', y: 'total' } },
  },
  {
    name: '9 括弧つきの mutate と散布図', data: 'weather.csv',
    p: { mutate: [{ as: 'range', expr: '(temp_max - temp_min) * 2 + 1' }, { as: 'half', expr: 'range / 2 - temp_mean' }],
      filter: [{ col: 'temp_max', op: '<=', value: 12.5 }], arrange: [{ col: 'range', desc: true }], head: 20,
      chart: { kind: 'scatter', x: 'temp_mean', y: 'range' } },
  },
  {
    name: '10 日付ごとの折れ線と文字列の絞り込み', data: 'daily_sales.csv',
    p: { filter: [{ col: 'store_id', op: 'in', value: ['S02', 'S03'] }], group: ['date'], summarize: [{ col: 'customers', fn: 'sum', as: 'c' }],
      arrange: [{ col: 'date' }], head: 30, chart: { kind: 'line', x: 'date', y: 'c' } },
  },
  { name: '11 店舗表と ヒストグラム', data: 'stores.csv', p: { filter: [{ col: 'area_type', op: '!=', value: '駅前' }], arrange: [{ col: 'floor_m2', desc: true }, { col: 'store_id' }], chart: { kind: 'hist', x: 'floor_m2' } } },
  // 文字の列の空セル（"" のまま）で集計・絞り込みする。CSV は tests/r/fixtures/data/ に置く
  { name: '12 空の文字セルでグループ分け', data: 'survey_blank.csv', dir: 'tests/r/fixtures',
    p: { group: ['dept'], summarize: [{ col: 'score', fn: 'sum', as: 's' }, { col: 'score', fn: 'count', as: 'n' }, { col: 'score', fn: 'mean', as: 'm' }] } },
  { name: '13 空の文字セルで絞り込む', data: 'survey_blank.csv', dir: 'tests/r/fixtures',
    p: { filter: [{ col: 'dept', op: '==', value: '' }], arrange: [{ col: 'id', desc: true }] } },
  { name: '14 空でない文字セルだけに絞る', data: 'survey_blank.csv', dir: 'tests/r/fixtures',
    p: { filter: [{ col: 'dept', op: '!=', value: '' }], arrange: [{ col: 'dept' }, { col: 'id' }] } },
];

const same = (a: Cell | undefined, b: Cell | undefined): boolean => {
  if (a === null || a === undefined || b === null || b === undefined) return (a ?? null) === (b ?? null);
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  }
  return a === b;
};

describe.skipIf(!rscript)('JS と R の結果がそろう', () => {
  it(`${cases.length} 通りのパイプラインで同じ結果になる`, () => {
    const prepared = cases.map((c) => {
      const rows = parseCsv(readFileSync(resolve(root, c.dir ?? 'public', 'data', c.data), 'utf8'));
      return { name: c.name, code: pipelineToR(c.p, c.data), cwd: c.dir ?? 'public', pipeline: c.p, hasChart: !!c.p.chart, expected: runPipeline(rows, c.p) as Row[] };
    });
    writeFileSync(resolve(root, 'tests/r/parity_cases.json'), JSON.stringify(prepared.map(({ name, code, cwd, hasChart, expected }) => ({ name, code, cwd, hasChart, expected })), (_k, v) =>
      typeof v === 'number' && !Number.isFinite(v) ? { __nonfinite: String(v) } : v));
    const res = spawnSync(rscriptCmd, ['tests/r/pipeline_parity.R'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
    expect(res.status, res.stderr).toBe(0);
    const actual: { name: string; rows: Row[] }[] = JSON.parse(readFileSync(resolve(root, 'tests/r/parity_results.json'), 'utf8'));
    expect(actual).toHaveLength(prepared.length);
    prepared.forEach((c, i) => {
      const got = actual[i].rows;
      expect(got.length, `${c.name}: 行数`).toBe(c.expected.length);
      c.expected.forEach((row, ri) => {
        const keys = Object.keys(row);
        expect(Object.keys(got[ri] ?? {}), `${c.name}: 列`).toEqual(keys);
        for (const k of keys) {
          const g = got[ri][k] as unknown;
          const gv = g && typeof g === 'object' && '__nonfinite' in (g as object) ? Number((g as { __nonfinite: string }).__nonfinite) : (g as Cell);
          expect(same(row[k], gv), `${c.name}: ${ri}行目の ${k}: JS=${String(row[k])} R=${String(gv)}`).toBe(true);
        }
      });
    });
  }, 120_000);
});
