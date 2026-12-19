import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import type { Row } from '../../src/explore/pipeline';
import type { RWork, Step } from '../../src/content/types';
import { fmt } from '../../src/content/format';

// 第11回（081〜088）：競合の出店（competitors.csv・visitors.csv・daily_sales.csv）。本文の数値を CSV から計算して確かめる。
// R の表示（tibble は有効数字3桁で、小数を切った数には「.」が付く。data.frame は7桁）に合わせた文字列で照合する
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const W = (id: string) => load(id).work as RWork;
const csv = (f: string) => parseCsv(readFileSync(`public/data/${f}`, 'utf8'));
const comp = csv('competitors.csv');
const stores = csv('stores.csv');
const vis = csv('visitors.csv');
const ds = csv('daily_sales.csv');
const truth = JSON.parse(readFileSync('data-raw/truth.json', 'utf8'));

const num = (r: Row, c: string) => Number(r[c]);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const p7 = (x: number) => String(Number(x.toPrecision(7)));
const p3 = (x: number) => String(Number(x.toPrecision(3)));
/** tibble の表示：有効数字3桁。小数のある数を整数に丸めたときは末尾に「.」 */
const t3 = (x: number) => { const s = p3(x); return Number.isInteger(x) || s.includes('.') ? s : `${s}.`; };
const neg = (x: number) => `−${String(-x)}`;
const man = (x: number) => fmt(Math.round(x / 10000));
const day = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
const iso = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);
const diffLines = (a: string, b: string) => {
  const x = a.split('\n'), y = b.split('\n');
  expect(y).toHaveLength(x.length);
  return x.map((l, i) => [l, y[i]]).filter(([u, v]) => u !== v);
};
const edit = (id: string) => {
  const q = W(id).quiz;
  if (q?.kind !== 'edit') throw new Error(`${id} に edit のクイズがありません`);
  return q;
};

const NEAR = comp.map((r) => String(r.near_store_id));
const CONTROL = stores.map((r) => String(r.store_id)).filter((s) => !NEAR.includes(s));

/** 084・086 のコードと同じ計算：出店日の前後 days 日で、その日に出店された店と、出店の一覧にない店の変化 */
function did(open: string, opts: { days?: number; control?: string[] } = {}) {
  const o = day(open), d = opts.days ?? 90;
  const near = comp.filter((r) => r.open_date === open).map((r) => String(r.near_store_id));
  const control = opts.control ?? CONTROL;
  const rows = vis.filter((r) => { const t = day(String(r.date)); return t >= o - d && t < o + d; });
  const g = (ids: string[]) => {
    const rs = rows.filter((r) => ids.includes(String(r.store_id)));
    const before = mean(rs.filter((r) => day(String(r.date)) < o).map((r) => num(r, 'visitors')));
    const after = mean(rs.filter((r) => day(String(r.date)) >= o).map((r) => num(r, 'visitors')));
    return { stores: new Set(rs.map((r) => r.store_id)).size, before, after, change: after / before - 1 };
  };
  const a = g(near), b = g(control);
  return { near, a, b, diff: a.change - b.change, from: iso(o - d), to: iso(o + d - 1) };
}
const APR = did('2025-04-01'), JUN = did('2025-06-01');

describe('データ', () => {
  it('出店の一覧は truth.json と同じ4件で、競合の名前は架空の名前だけ', () => {
    expect(comp.map((r) => [r.near_store_id, r.open_date])).toEqual(truth.competitor.openings.map((o: { store_id: string; open_date: string }) => [o.store_id, o.open_date]));
    expect(new Set(comp.map((r) => r.competitor_name))).toEqual(new Set([truth.competitor.name]));
    expect(CONTROL).toHaveLength(16);
  });
  it('本文に仕込んだ効果の値を出さない', () => {
    for (const id of ['081', '082', '083', '084', '085', '086', '087', '088']) {
      const t = JSON.stringify(load(id));
      expect(t).not.toMatch(/約8%|8%減る|本当の減り方|competitor_drop/);
    }
  });
});

describe('081 出店の一覧と店の一覧をつなぐ', () => {
  const s = load('081');
  const area = new Map(stores.map((r) => [r.store_id, r.area_type]));
  it('4店の立地と距離', () => {
    const got = comp.map((r) => `${r.near_store_id}、${area.get(r.near_store_id)}、${r.distance_m}m`);
    expect(got).toEqual(['S03、住宅地、150m', 'S12、郊外、360m', 'S08、駅前、330m', 'S19、住宅地、350m']);
    for (const g of got) expect(s.result).toContain(g);
    expect(s.result).toContain('住宅地が2店、郊外と駅前が1店ずつ');
  });
  it('同じ名前で意味の違う列（city・open_date）と、1つの区市町村に2店ある例（横浜市西区）', () => {
    const cols = (rs: Row[]) => Object.keys(rs[0]);
    expect(cols(comp).filter((c) => cols(stores).includes(c))).toEqual(['city', 'open_date']);
    expect(stores.filter((r) => r.city === '神奈川県横浜市西区').map((r) => r.store_id)).toEqual(['S08', 'S09']);
    expect(s.check[0].options[0].why).toContain('S08 と S09');
  });
});

describe('082 練馬中央店の前後90日', () => {
  const s = load('082');
  const S03 = did('2025-04-01', { control: ['S03'] }).b;
  it('180日、661.6333 → 613.7222、約7.2%減', () => {
    expect(APR.from).toBe('2025-01-01');
    expect(APR.to).toBe('2025-06-29');
    expect(day('2025-04-01') - day('2025-01-01')).toBe(90);
    expect(p7(S03.before)).toBe('661.6333');
    expect(p7(S03.after)).toBe('613.7222');
    expect(p7(S03.change)).toBe('-0.07241339');
    for (const t of ['days は 180', '2025年1月1日〜3月31日', '4月1日〜6月29日', '661.6333人', '613.7222人', neg(Number(p7(S03.change))), '約7.2%減'])
      expect(s.result).toContain(t);
  });
});

describe('083 出店のなかった16店', () => {
  const s = load('083');
  it('16店、836.4465 → 854.3368、約2.1%増', () => {
    expect(APR.b.stores).toBe(16);
    expect(p7(APR.b.before)).toBe('836.4465');
    expect(p7(APR.b.after)).toBe('854.3368');
    expect(p7(APR.b.change)).toBe('0.02138843');
    for (const t of ['836.4465人', '854.3368人', '0.02138843（約2.1%増）']) expect(s.result).toContain(t);
  });
  it('S08・S19 は6月1日に出店され、4月1日の後90日（〜6月29日）に入る', () => {
    expect(comp.filter((r) => r.open_date === '2025-06-01').map((r) => r.near_store_id)).toEqual(['S08', 'S19']);
    expect(day('2025-06-01')).toBeLessThan(day(APR.to));
  });
});

describe('084 2つの変化の差', () => {
  const s = load('084');
  it('出店あり 2店 662.→615.（−0.0708）、出店なし 836.→854.（0.0214）、diff −0.0922', () => {
    expect(APR.near).toEqual(['S03', 'S12']);
    expect([t3(APR.a.before), t3(APR.a.after), p3(APR.a.change)]).toEqual(['662.', '615.', '-0.0708']);
    expect([t3(APR.b.before), t3(APR.b.after), p3(APR.b.change)]).toEqual(['836.', '854.', '0.0214']);
    expect(p3(APR.diff)).toBe('-0.0922');
    for (const t of ['before が 662.', 'after が 615.', '−0.0708（約7.1%減）', '836. から 854.', '0.0214（約2.1%増）', 'diff は −0.0922'])
      expect(s.result).toContain(t);
    expect(s.reveal).toContain('−7.1% − (+2.1%) ＝ −9.2%');
    expect(s.reveal).toContain('約662人');
    expect(s.reveal).toContain('約836人');
    expect(s.reveal).toContain('出店ありの変化から出店なしの変化を引くと');
    expect(s.request.text).toContain('`change[group == "出店あり"]` は');
  });
  it('学生のコードの結果（diff）から、仕込んだ減り方（competitor_drop）が ±20% で取り出せる', () => {
    expect(Math.abs(-APR.diff - truth.competitor_drop)).toBeLessThanOrEqual(0.2 * truth.competitor_drop);
    // 前後の比較だけでは、減り方を小さく見誤る
    expect(-APR.a.change).toBeLessThan(truth.competitor_drop * 0.9);
  });
});

describe('085 週ごとの線', () => {
  const s = load('085');
  const o = day('2025-04-01');
  const weekly = (ids: string[]) => {
    const m = new Map<number, number[]>();
    for (const r of vis) {
      const t = day(String(r.date));
      if (t < o - 84 || t >= o + 84 || !ids.includes(String(r.store_id))) continue;
      const w = Math.floor((t - o) / 7);
      m.set(w, [...(m.get(w) ?? []), num(r, 'visitors')]);
    }
    return new Map([...m].map(([w, xs]) => [w, mean(xs)]));
  };
  const A = weekly(APR.near), B = weekly(CONTROL);
  const weeks = [...A.keys()].sort((a, b) => a - b);
  const pre = weeks.filter((w) => w < 0), post = weeks.filter((w) => w >= 0);
  const gap = (w: number) => B.get(w)! - A.get(w)!;
  const rng = (ws: number[], f: (w: number) => number) => [Math.round(Math.min(...ws.map(f))), Math.round(Math.max(...ws.map(f)))].join('〜');
  it('前後12週ずつ（1月7日〜6月23日）', () => {
    expect(weeks).toEqual([...Array(24).keys()].map((i) => i - 12));
    expect([iso(o - 84), iso(o + 83)]).toEqual(['2025-01-07', '2025-06-23']);
  });
  it('出店の前の線の高さと幅、出店後の幅、4週目の幅', () => {
    expect(rng(pre, (w) => A.get(w)!)).toBe('633〜686');
    expect(rng(pre, (w) => B.get(w)!)).toBe('806〜876');
    expect(rng(pre, gap)).toBe('154〜199');
    expect(rng(post.filter((w) => w !== 4), gap)).toBe('220〜255');
    expect(Math.round(gap(4))).toBe(177);
    expect([Math.round(A.get(-1)!), Math.round(A.get(0)!)]).toEqual([669, 591]);
    expect([iso(o + 28), iso(o + 34)]).toEqual(['2025-04-29', '2025-05-05']);
    for (const t of ['約633〜686人', '約806〜876人', '154〜199人', '669人（week −1）から 591人', '220〜255人', '177人', '4月29日〜5月5日'])
      expect(s.result).toContain(t);
    expect(JSON.stringify(W('085').quiz)).toContain('154〜199人');
  });
  it('連休の週（4週目）にオフィスの店が減る（作り手の計算）', () => {
    const office = CONTROL.filter((id) => stores.find((r) => r.store_id === id)!.area_type === 'オフィス');
    const O = weekly(office);
    expect([Math.round(O.get(3)!), Math.round(O.get(4)!)]).toEqual([853, 693]);
    expect(s.reveal).toContain('week 3 の1日1店 853人から week 4 の 693人');
    expect(APR.near.map((id) => stores.find((r) => r.store_id === id)!.area_type)).toEqual(['住宅地', '郊外']);
  });
});

describe('086 6月に出店された2店', () => {
  const s = load('086');
  it('書き換えは出店日の1行だけ', () => {
    expect(W('086').code).toBe(W('084').code);
    expect(diffLines(W('086').code, edit('086').solution)).toEqual([[
      'open <- as.Date("2025-04-01")                                  # 出店日',
      'open <- as.Date("2025-06-01")                                  # 出店日']]);
  });
  it('比べる相手は16店で、4月に出店された S03・S12 を含まない', () => {
    expect(JUN.near).toEqual(['S08', 'S19']);
    expect(JUN.b.stores).toBe(16);
    expect(CONTROL).not.toContain('S03');
    expect(CONTROL).not.toContain('S12');
    // S03・S12 の出店日（4月1日）は、6月1日の前90日（3月3日〜）に入る
    expect(JUN.from).toBe('2025-03-03');
    expect(day('2025-04-01')).toBeGreaterThan(day(JUN.from));
    expect(s.request.text).toContain('4月に出店された S03・S12 も、相手には入りません');
    expect(W('086').code).toContain('!(store_id %in% comp$near_store_id)');
  });
  it('910.→890.（−0.0218）、840.→895.（0.0664）、diff −0.0883', () => {
    expect([t3(JUN.a.before), t3(JUN.a.after), p3(JUN.a.change)]).toEqual(['910.', '890.', '-0.0218']);
    expect([t3(JUN.b.before), t3(JUN.b.after), p3(JUN.b.change)]).toEqual(['840.', '895.', '0.0664']);
    expect(p3(JUN.diff)).toBe('-0.0883');
    expect(JUN.to).toBe('2025-08-29');
    for (const t of ['3月3日〜5月31日', '6月1日〜8月29日', 'before', '910.', '890.', '−0.0218（約2.2%減）', '840. から 895.', '0.0664（約6.6%増）', 'diff は −0.0883（約8.8%）'])
      expect(s.result).toContain(t);
    expect(s.reveal).toContain('−2.2% − (+6.6%) ＝ −8.8%');
    expect(Math.abs(-JUN.diff - truth.competitor_drop)).toBeLessThanOrEqual(0.2 * truth.competitor_drop);
  });
  it('S03・S12 も相手に入れると（18店）、増え方 約6.4%・diff 約8.6% と小さく見誤る', () => {
    const wrong = did('2025-06-01', { control: [...CONTROL, 'S03', 'S12'] });
    expect(wrong.b.stores).toBe(18);
    expect((wrong.b.change * 100).toFixed(1)).toBe('6.4');
    expect((-wrong.diff * 100).toFixed(1)).toBe('8.6');
    expect(-wrong.diff).toBeLessThan(-JUN.diff);
    expect(s.reveal).toContain('出店なしの18店の増え方は約6.4%');
    expect(s.reveal).toContain('diff は約8.6%');
  });
});

describe('087・088 1年分の売上の減少', () => {
  const s87 = load('087'), s88 = load('088');
  const ids = ['S03', 'S08', 'S12', 'S19'];
  const y2024 = new Map(ids.map((id) => [id, sum(ds.filter((r) => r.store_id === id && String(r.date).startsWith('2024-')).map((r) => num(r, 'sales_yen')))]));
  const total = sum([...y2024.values()]);
  it('2024年の4店の売上と、drop 0.092・0.088 の減少', () => {
    expect([...y2024.values()]).toEqual([121050890, 171983810, 137522089, 158016520]);
    for (const id of ids) expect(s87.result).toContain(`${id} が ${y2024.get(id)}円`);
    const loss = (d: number) => ids.map((id) => y2024.get(id)! * d);
    expect(Math.round(Math.min(...loss(0.092)))).toBe(11136682);
    expect(Math.round(Math.max(...loss(0.092)))).toBe(15822511);
    expect(s87.result).toContain('11136682円〜15822511円');
    expect(Math.round(total * 0.092)).toBe(54148744);
    expect(Math.round(total * 0.088)).toBe(51794451);
    expect(s87.result).toContain('54148744円（約5,415万円）');
    expect(s87.result).toContain('51794451円（約5,179万円）');
    expect(man(total * 0.092)).toBe('5,415');
    expect(man(total * 0.088)).toBe('5,179');
    expect(s87.result).toContain('約5,200万〜5,400万円');
    expect(s87.request.from).toBe('経営企画部の課長');
    expect(edit('087').question).toMatch(/^課長が言いました。/);
  });
  it('書き換えは drop の1行だけ。減り方は 084・086 の diff を丸めた値', () => {
    expect(diffLines(W('087').code, edit('087').solution)).toEqual([[
      'drop <- 0.092   # 減り方（ステップ84・86で測った割合）', 'drop <- 0.088   # 減り方（ステップ84・86で測った割合）']]);
    expect((-APR.diff).toFixed(3)).toBe('0.092');
    expect((-JUN.diff).toFixed(3)).toBe('0.088');
    expect(W('088').code).toContain('drop <- 0.09 ');
  });
  it('088：drop 0.09 の店ごとの減少と合計、1店あたりの幅', () => {
    const l = new Map(ids.map((id) => [id, y2024.get(id)! * 0.09]));
    for (const [id, v] of [['S08', '1,548'], ['S19', '1,422'], ['S12', '1,238'], ['S03', '1,089']]) {
      expect(man(l.get(id)!)).toBe(v);
      expect(s88.result).toContain(`${id}${id === 'S08' ? '（駅前の横浜駅西口店）の約' : ' が約'}${v}万円`);
    }
    expect(man(total * 0.09)).toBe('5,297');
    expect(s88.result).toContain('約5,297万円');
    expect(JSON.stringify(s88)).toContain('約1,100万〜1,550万円');
    expect(stores.find((r) => r.store_id === 'S08')!.area_type).toBe('駅前');
  });
  it('088：まとめの数値は前のステップと同じ。分析カード', () => {
    for (const t of ['約7.1%減', '約2.2%減', '約9.2%', '約8.8%', '約5,200万〜5,400万円', '住宅地2店・郊外1店・駅前1店'])
      expect(s88.reveal).toContain(t);
    expect(s88.card).toBe('出店の影響は、出店された店と、されなかった店の変化の差で測る。');
    expect(W('088').saveFigure).toBe(true);
    expect(W('085').saveFigure).toBe(true);
  });
});
