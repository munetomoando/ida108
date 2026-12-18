import { describe, it, expect } from 'vitest';
import { runPipeline, samePipeline } from '../../src/explore/pipeline';
import type { Row, Pipeline } from '../../src/explore/pipeline';
import { pipelineToR } from '../../src/explore/toR';
import { parseCsv } from '../../src/explore/csv';

// 6行の小さな表。b の店は customers に欠測（null）を1つ含む
const rows: Row[] = [
  { store: 'b', category: '弁当', customers: 10, sales: 1000 },
  { store: 'a', category: '弁当', customers: 20, sales: 3000 },
  { store: 'a', category: 'パン', customers: 5, sales: 400 },
  { store: 'b', category: 'パン', customers: null, sales: 600 },
  { store: 'c', category: '弁当', customers: 40, sales: 2000 },
  { store: 'a', category: 'パン', customers: 10, sales: 1000 },
];

describe('runPipeline', () => {
  it('パイプラインが空なら、そのまま返す', () => {
    expect(runPipeline(rows, {})).toEqual(rows);
  });

  it('filter: 比較と in。複数の条件は AND。欠測は条件に合わない', () => {
    expect(runPipeline(rows, { filter: [{ col: 'store', op: '==', value: 'a' }] })).toHaveLength(3);
    expect(runPipeline(rows, { filter: [{ col: 'store', op: 'in', value: ['a', 'c'] }] })).toHaveLength(4);
    expect(runPipeline(rows, { filter: [{ col: 'customers', op: '>=', value: 10 }] })).toHaveLength(4);
    // 欠測（null）は != にも合わない（R の filter と同じ）
    expect(runPipeline(rows, { filter: [{ col: 'customers', op: '!=', value: 10 }] })).toHaveLength(3);
    expect(
      runPipeline(rows, { filter: [{ col: 'store', op: '==', value: 'a' }, { col: 'category', op: '==', value: 'パン' }] }),
    ).toHaveLength(2);
  });

  it('mutate: 四則演算と括弧。null が混じれば null。ゼロ割は R と同じ Infinity', () => {
    const out = runPipeline(rows, {
      mutate: [{ as: 'unit', expr: 'sales / customers' }, { as: 'x', expr: '(sales + 100) * 2 - customers / 5' }],
    });
    expect(out[0].unit).toBe(100);
    expect(out[0].x).toBe(2198);
    expect(out[3].unit).toBeNull();
    expect(out[3].x).toBeNull();
    expect(runPipeline([{ a: 1, b: 0 }], { mutate: [{ as: 'c', expr: 'a / b' }] })[0].c).toBe(Infinity);
    // 前の mutate の列を使える
    expect(runPipeline(rows, { mutate: [{ as: 'u', expr: 'sales / 10' }, { as: 'v', expr: 'u * -1' }] })[0].v).toBe(-100);
  });

  it('mutate: 未知の列・許されない記号は日本語のエラー', () => {
    expect(() => runPipeline(rows, { mutate: [{ as: 'z', expr: 'nothing + 1' }] })).toThrow(/列/);
    expect(() => runPipeline(rows, { mutate: [{ as: 'z', expr: 'sales ^ 2' }] })).toThrow(/使えない|記号/);
    expect(() => runPipeline(rows, { mutate: [{ as: 'z', expr: 'alert(1)' }] })).toThrow(Error);
    expect(() => runPipeline(rows, { mutate: [{ as: 'z', expr: '(sales + 1' }] })).toThrow(/括弧/);
    expect(() => runPipeline(rows, { mutate: [{ as: 'z', expr: 'store + 1' }] })).toThrow(/数値/);
  });

  it('group + summarize: 6種の fn。グループは昇順（dplyr と同じ）', () => {
    const out = runPipeline(rows, {
      group: ['store'],
      summarize: [
        { col: 'sales', fn: 'sum', as: 'total' },
        { col: 'customers', fn: 'mean', as: 'avg' },
        { col: 'sales', fn: 'median', as: 'med' },
        { col: 'sales', fn: 'count', as: 'n' },
        { col: 'sales', fn: 'max', as: 'hi' },
        { col: 'sales', fn: 'min', as: 'lo' },
      ],
    });
    expect(out.map((r) => r.store)).toEqual(['a', 'b', 'c']);
    // a: sales 3000,400,1000 / customers 20,5,10
    expect(out[0]).toEqual({ store: 'a', total: 4400, avg: 35 / 3, med: 1000, n: 3, hi: 3000, lo: 400 });
    // b: customers 10,null → null を除いて平均 10。sales 1000,600 → 中央値は中央2つの平均 800
    expect(out[1]).toEqual({ store: 'b', total: 1600, avg: 10, med: 800, n: 2, hi: 1000, lo: 600 });
  });

  it('summarize: group なしなら1行。count は null も数える', () => {
    const out = runPipeline(rows, { summarize: [{ col: 'customers', fn: 'count', as: 'n' }, { col: 'customers', fn: 'sum', as: 's' }] });
    expect(out).toEqual([{ n: 6, s: 85 }]);
  });

  it('summarize: すべて null のグループは dplyr の結果に合わせる（sum=0, mean=NaN, median=null）', () => {
    const r: Row[] = [{ g: 'x', v: null }, { g: 'x', v: null }];
    const out = runPipeline(r, {
      group: ['g'],
      summarize: [
        { col: 'v', fn: 'sum', as: 's' },
        { col: 'v', fn: 'mean', as: 'm' },
        { col: 'v', fn: 'median', as: 'md' },
        { col: 'v', fn: 'max', as: 'hi' },
      ],
    });
    expect(out[0].s).toBe(0);
    expect(out[0].m).toBeNaN();
    expect(out[0].md).toBeNull();
    expect(out[0].hi).toBe(-Infinity);
  });

  it('group が数値なら数値の昇順、null のグループは最後', () => {
    const r: Row[] = [{ g: 10, v: 1 }, { g: 9, v: 1 }, { g: null, v: 1 }, { g: 100, v: 1 }];
    const out = runPipeline(r, { group: ['g'], summarize: [{ col: 'v', fn: 'sum', as: 's' }] });
    expect(out.map((x) => x.g)).toEqual([9, 10, 100, null]);
  });

  it('arrange: 複数キー・desc・安定。null は昇順でも降順でも最後。head', () => {
    const out = runPipeline(rows, { arrange: [{ col: 'store' }, { col: 'sales', desc: true }] });
    expect(out.map((r) => r.sales)).toEqual([3000, 1000, 400, 1000, 600, 2000]);
    const nulls = runPipeline(rows, { arrange: [{ col: 'customers', desc: true }] });
    expect(nulls.map((r) => r.customers)).toEqual([40, 20, 10, 10, 5, null]);
    expect(runPipeline(rows, { arrange: [{ col: 'customers' }] }).map((r) => r.customers)).toEqual([5, 10, 10, 20, 40, null]);
    expect(runPipeline(rows, { arrange: [{ col: 'sales', desc: true }], head: 2 }).map((r) => r.sales)).toEqual([3000, 2000]);
    expect(runPipeline(rows, { head: 0 })).toEqual([]);
  });

  it('入力を書き換えない', () => {
    const copy = JSON.parse(JSON.stringify(rows));
    runPipeline(rows, { mutate: [{ as: 'u', expr: 'sales / 2' }], arrange: [{ col: 'sales' }] });
    expect(rows).toEqual(copy);
  });

  it('未知の列は日本語のエラー', () => {
    expect(() => runPipeline(rows, { filter: [{ col: 'zzz', op: '==', value: 1 }] })).toThrow(/zzz/);
    expect(() => runPipeline(rows, { group: ['zzz'], summarize: [{ col: 'sales', fn: 'sum', as: 's' }] })).toThrow(/zzz/);
  });
});

describe('samePipeline', () => {
  it('filter の順序が違っても同じ。空の段は無いのと同じ', () => {
    const f1 = { col: 'a', op: '==' as const, value: 1 };
    const f2 = { col: 'b', op: 'in' as const, value: ['x', 'y'] };
    const f2b = { col: 'b', op: 'in' as const, value: ['y', 'x'] };
    expect(samePipeline({ filter: [f1, f2] }, { filter: [f2b, f1] })).toBe(true);
    expect(samePipeline({ filter: [] }, {})).toBe(true);
    expect(samePipeline({ filter: [f1] }, { filter: [{ ...f1, value: 2 }] })).toBe(false);
    expect(samePipeline({ group: ['a', 'b'] }, { group: ['b', 'a'] })).toBe(false);
  });
  it('キーの並び順が違っても同じ（手書きの goal を想定）', () => {
    expect(
      samePipeline(
        { summarize: [{ col: 'x', fn: 'sum', as: 'y' }], arrange: [{ col: 'y', desc: true }], chart: { kind: 'bar', x: 'a', y: 'b' } },
        JSON.parse('{"chart":{"y":"b","x":"a","kind":"bar"},"arrange":[{"desc":true,"col":"y"}],"summarize":[{"as":"y","fn":"sum","col":"x"}]}'),
      ),
    ).toBe(true);
    expect(
      samePipeline({ filter: [{ col: 'a', op: '==', value: 1 }] }, JSON.parse('{"filter":[{"value":1,"op":"==","col":"a"}]}')),
    ).toBe(true);
    // 同じ条件が2つあっても順序で結果が変わらない
    const f = { col: 'a', op: '==' as const, value: 1 };
    expect(samePipeline({ filter: [f, { ...f }] }, { filter: [{ ...f }, f] })).toBe(true);
    expect(samePipeline({ summarize: [{ col: 'x', fn: 'sum', as: 'y' }] }, { summarize: [{ col: 'x', fn: 'mean', as: 'y' }] })).toBe(false);
  });
});

describe('parseCsv', () => {
  it('数値に見える列は number、空は null、引用符と改行を扱う', () => {
    const out = parseCsv('\ufeffid,name,v\r\nS1,"a,b",1.5\r\nS2,"x ""q""",\r\nS3,c,3\r\n');
    expect(out).toEqual([
      { id: 'S1', name: 'a,b', v: 1.5 },
      { id: 'S2', name: 'x "q"', v: null },
      { id: 'S3', name: 'c', v: 3 },
    ]);
  });
  it('文字の列の空セルは ""、"NA" だけ null。数値の列の空は null（read.csv と同じ）', () => {
    expect(parseCsv('g,v\nx,1\n,\nNA,3\n')).toEqual([
      { g: 'x', v: 1 }, { g: '', v: null }, { g: null, v: 3 },
    ]);
  });
  it('一部が数値でない列は文字のまま', () => {
    expect(parseCsv('a\n1\nx\n')).toEqual([{ a: '1' }, { a: 'x' }]);
  });
});

describe('pipelineToR', () => {
  const p: Pipeline = {
    group: ['category'],
    summarize: [{ col: 'sales_yen', fn: 'sum', as: 'total' }],
    arrange: [{ col: 'total', desc: true }],
  };
  it('read.csv・group_by・summarise・arrange の行を含む', () => {
    const code = pipelineToR(p, 'daily_sales.csv');
    expect(code).toContain('read.csv("data/daily_sales.csv")');
    expect(code).toContain('group_by(category)');
    expect(code).toContain('summarise(total = sum(sales_yen, na.rm = TRUE))');
    expect(code).toContain('arrange(desc(total))');
    expect(code).toContain('|>');
  });
  it('filter・mutate・head・各集計関数', () => {
    const code = pipelineToR(
      {
        filter: [{ col: 'store_id', op: '==', value: 'S01' }, { col: 'category', op: 'in', value: ['弁当', 'パン'] }, { col: 'customers', op: '>=', value: 10 }],
        mutate: [{ as: 'unit', expr: 'sales_yen / customers' }],
        summarize: [
          { col: 'unit', fn: 'mean', as: 'a' }, { col: 'unit', fn: 'median', as: 'b' }, { col: 'unit', fn: 'count', as: 'n' },
          { col: 'unit', fn: 'max', as: 'c' }, { col: 'unit', fn: 'min', as: 'd' },
        ],
        head: 5,
      },
      'daily_sales.csv',
      'sales',
    );
    expect(code).toContain('sales <- read.csv("data/daily_sales.csv")');
    expect(code).toContain('filter(store_id == "S01")');
    expect(code).toContain('filter(category %in% c("弁当", "パン"))');
    expect(code).toContain('mutate(unit = sales_yen / customers)');
    expect(code).toContain('mean(unit, na.rm = TRUE)');
    expect(code).toContain('median(unit, na.rm = TRUE)');
    expect(code).toContain('n = n()');
    expect(code).toContain('max(unit, na.rm = TRUE)');
    expect(code).toContain('head(5)');
  });
  it('chart があれば ggplot と geom', () => {
    const base: Pipeline = { group: ['category'], summarize: [{ col: 'sales_yen', fn: 'sum', as: 'total' }] };
    const geom = (kind: 'bar' | 'line' | 'scatter' | 'hist') =>
      pipelineToR({ ...base, chart: { kind, x: 'category', y: kind === 'hist' ? undefined : 'total' } }, 'daily_sales.csv');
    expect(geom('bar')).toContain('ggplot(');
    expect(geom('bar')).toContain('geom_col()');
    expect(geom('line')).toContain('geom_line()');
    expect(geom('scatter')).toContain('geom_point()');
    expect(geom('hist')).toContain('geom_histogram()');
    expect(pipelineToR({ chart: { kind: 'scatter', x: 'a', y: 'b', color: 'c' } }, 'x.csv')).toContain('color = c');
  });
  it('mutate の式の列名は、記号を含むときだけバッククォートで囲む', () => {
    const code = pipelineToR({ mutate: [{ as: 'r', expr: '売上 / customers * 2' }] }, 'x.csv');
    expect(code).toContain('mutate(r = 売上 / customers * 2)');
  });
  it('chart がなければ ggplot は出さない', () => {
    expect(pipelineToR(p, 'daily_sales.csv')).not.toContain('ggplot');
  });
});
