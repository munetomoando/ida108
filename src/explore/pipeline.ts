// パイプライン（画面の操作を表すデータ構造）の型と、その計算（runPipeline・samePipeline）
export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export type Filter = { col: string; op: '==' | '!=' | '>' | '>=' | '<' | '<=' | 'in'; value: Cell | Cell[] };
export type Agg = { col: string; fn: 'sum' | 'mean' | 'median' | 'count' | 'max' | 'min'; as: string };
export type Pipeline = {
  filter?: Filter[];
  mutate?: { as: string; expr: string }[];     // 例 "sales / customers"。四則演算と列名だけ
  group?: string[];
  summarize?: Agg[];
  arrange?: { col: string; desc?: boolean }[];
  head?: number;
  chart?: { kind: 'bar' | 'line' | 'scatter' | 'hist'; x: string; y?: string; color?: string };
};
export type PipelineStage = 'filter' | 'mutate' | 'group' | 'summarize' | 'arrange' | 'head' | 'chart';

// ---------------------------------------------------------------------------
// 計算。段の順序は R のコードと同じ：filter → mutate → group → summarize → arrange → head
// （chart は計算に関わらない。toR.ts が ggplot2 のコードにする）
//
// 欠測（null）の扱いは dplyr に合わせる：
//   filter    : null のセルはどの比較にも合わない（!= にも合わない）。value が null のときだけ
//               == は「欠測である」、!= は「欠測でない」（R の is.na() に当たる）
//   mutate    : 式に null が入れば結果も null。ゼロ割は Infinity / NaN（R と同じ）
//   summarize : null を除いて計算（na.rm = TRUE）。count は n() で null も数える。
//               すべて null のとき：sum = 0, mean = NaN, median = null(NA), max = -Infinity, min = Infinity
//   group     : グループは昇順（dplyr と同じ）。数値は数値順、文字は文字コード順（R の C ロケール）、null は最後
//   arrange   : 安定な並べ替え。null は昇順でも降順でも最後
// ---------------------------------------------------------------------------

const isNum = (v: Cell): v is number => typeof v === 'number';

/** 列の存在を確かめる。rows が空で列がわからないときは確かめない */
function needCol(cols: Set<string> | null, col: string, where: string): void {
  if (cols && !cols.has(col)) throw new Error(`${where}で使う列「${col}」が表にありません`);
}

// ---- mutate の式（四則演算・括弧・列名・数値だけ。eval は使わない） ----
type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

export function tokenizeExpr(expr: string): Tok[] {
  const toks: Tok[] = [];
  const re = /\s+|(\d+\.?\d*|\.\d+)|([\p{L}_][\p{L}\p{N}_.]*)|([-+*/()])|(.)/uy;
  let m: RegExpExecArray | null;
  while (re.lastIndex < expr.length && (m = re.exec(expr))) {
    if (m[1] !== undefined) toks.push({ t: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) toks.push({ t: 'id', v: m[2] });
    else if (m[3] !== undefined) toks.push({ t: 'op', v: m[3] });
    else if (m[4] !== undefined) throw new Error(`式「${expr}」に使えない記号「${m[4]}」があります。使えるのは列名・数値・+ - * / と括弧だけです`);
  }
  return toks;
}

type Node =
  | { k: 'num'; v: number }
  | { k: 'col'; name: string }
  | { k: 'neg'; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node };

function parseExpr(expr: string): Node {
  const toks = tokenizeExpr(expr);
  let i = 0;
  const bad = (): never => { throw new Error(`式「${expr}」の書き方が正しくありません`); };
  const primary = (): Node => {
    const t = toks[i++];
    if (!t) return bad();
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'id') return { k: 'col', name: t.v };
    if (t.v === '(') {
      const n = sum();
      const c = toks[i++];
      if (!c || c.t !== 'op' || c.v !== ')') throw new Error(`式「${expr}」の括弧が閉じていません`);
      return n;
    }
    if (t.v === ')') throw new Error(`式「${expr}」に対応しない閉じ括弧があります`);
    if (t.v === '-') return { k: 'neg', a: primary() };
    if (t.v === '+') return primary();
    return bad();
  };
  const product = (): Node => {
    let n = primary();
    while (toks[i]?.t === 'op' && (toks[i].v === '*' || toks[i].v === '/')) {
      const op = String(toks[i++].v);
      n = { k: 'bin', op, a: n, b: primary() };
    }
    return n;
  };
  const sum = (): Node => {
    let n = product();
    while (toks[i]?.t === 'op' && (toks[i].v === '+' || toks[i].v === '-')) {
      const op = String(toks[i++].v);
      n = { k: 'bin', op, a: n, b: product() };
    }
    return n;
  };
  const n = sum();
  if (i < toks.length) {
    const t = toks[i];
    if (t.t === 'op' && t.v === ')') throw new Error(`式「${expr}」に対応しない閉じ括弧があります`);
    bad();
  }
  return n;
}

/** 式の中で使っている列名（重複なし） */
export function exprColumns(expr: string): string[] {
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.k === 'col') { if (!out.includes(n.name)) out.push(n.name); }
    else if (n.k === 'neg') walk(n.a);
    else if (n.k === 'bin') { walk(n.a); walk(n.b); }
  };
  walk(parseExpr(expr));
  return out;
}

function evalNode(n: Node, row: Row, expr: string): number | null {
  switch (n.k) {
    case 'num': return n.v;
    case 'col': {
      const v = row[n.name];
      if (v === null || v === undefined) return null;
      if (!isNum(v)) throw new Error(`式「${expr}」で使う列「${n.name}」は数値ではありません`);
      return v;
    }
    case 'neg': { const a = evalNode(n.a, row, expr); return a === null ? null : -a; }
    case 'bin': {
      const a = evalNode(n.a, row, expr);
      const b = evalNode(n.b, row, expr);
      if (a === null || b === null) return null;
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : a / b;
    }
  }
}

// ---- 並べ替え・グループの比較 ----
function cmpCell(a: Cell, b: Cell): number {
  if (isNum(a) && isNum(b)) return a < b ? -1 : a > b ? 1 : 0;
  const sa = String(a), sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;   // UTF-16 の順。基本多言語面の文字なら R の C ロケールと同じ
}
/** null は最後 */
function cmpNullLast(a: Cell, b: Cell): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return cmpCell(a, b);
}

function test(f: Filter, cell: Cell | undefined): boolean {
  const c = cell ?? null;
  const v = f.value;
  if (f.op === 'in') {
    const list = Array.isArray(v) ? v : [v];
    return c !== null && list.some((x) => x === c);
  }
  if (Array.isArray(v)) throw new Error(`列「${f.col}」の条件 ${f.op} には1つの値を指定してください`);
  if (v === null) {
    if (f.op === '==') return c === null;
    if (f.op === '!=') return c !== null;
    throw new Error(`欠測と ${f.op} では比べられません`);
  }
  if (c === null) return false;
  switch (f.op) {
    case '==': return c === v;
    case '!=': return c !== v;
  }
  if (typeof c !== typeof v) return false;
  const k = cmpCell(c, v);
  return f.op === '>' ? k > 0 : f.op === '>=' ? k >= 0 : f.op === '<' ? k < 0 : k <= 0;
}

function aggregate(fn: Agg['fn'], col: string, rows: Row[]): Cell {
  if (fn === 'count') return rows.length;
  const xs: number[] = [];
  for (const r of rows) {
    const v = r[col];
    if (v === null || v === undefined) continue;
    if (!isNum(v)) throw new Error(`列「${col}」は数値ではないので、${fn} は計算できません`);
    xs.push(v);
  }
  switch (fn) {
    case 'sum': return xs.reduce((s, x) => s + x, 0);
    case 'mean': return xs.length === 0 ? NaN : xs.reduce((s, x) => s + x, 0) / xs.length;
    case 'median': {
      if (xs.length === 0) return null;
      const s = [...xs].sort((a, b) => a - b);
      const m = s.length >> 1;
      return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    }
    case 'max': return xs.reduce((m, x) => (x > m ? x : m), -Infinity);
    case 'min': return xs.reduce((m, x) => (x < m ? x : m), Infinity);
  }
}

export function runPipeline(rows: Row[], p: Pipeline): Row[] {
  const cols: Set<string> | null = rows.length ? new Set(Object.keys(rows[0])) : null;
  let cur: Row[] = rows;

  for (const f of p.filter ?? []) needCol(cols, f.col, '絞り込み');
  if (p.filter?.length) cur = cur.filter((r) => p.filter!.every((f) => test(f, r[f.col])));

  for (const m of p.mutate ?? []) {
    const ast = parseExpr(m.expr);
    for (const c of exprColumns(m.expr)) needCol(cols, c, `式「${m.expr}」`);
    cur = cur.map((r) => ({ ...r, [m.as]: evalNode(ast, r, m.expr) }));
    cols?.add(m.as);
  }

  for (const g of p.group ?? []) needCol(cols, g, 'グループ分け');
  const group = p.group ?? [];
  if (p.summarize?.length) {
    for (const a of p.summarize) if (a.fn !== 'count') needCol(cols, a.col, '集計');
    const buckets = new Map<string, Row[]>();
    for (const r of cur) {
      const key = JSON.stringify(group.map((g) => r[g] ?? null));
      const b = buckets.get(key);
      if (b) b.push(r); else buckets.set(key, [r]);
    }
    // group なしで0行でも、dplyr は1行返す（sum = 0, count = 0 …）
    if (group.length === 0 && buckets.size === 0) buckets.set('[]', []);
    const keys = [...buckets.entries()].map(([k, rs]) => ({ vals: JSON.parse(k) as Cell[], rs }));
    keys.sort((x, y) => {
      for (let i = 0; i < group.length; i++) {
        const c = cmpNullLast(x.vals[i], y.vals[i]);
        if (c) return c;
      }
      return 0;
    });
    cur = keys.map(({ vals, rs }) => {
      const out: Row = {};
      group.forEach((g, i) => { out[g] = vals[i]; });
      for (const a of p.summarize!) out[a.as] = aggregate(a.fn, a.col, rs);
      return out;
    });
    cols?.clear();
    for (const k of cur.length ? Object.keys(cur[0]) : []) cols?.add(k);
    if (!cur.length) { /* 列は不明になる */ }
  }

  if (p.arrange?.length) {
    const keys = cur.length ? new Set(Object.keys(cur[0])) : null;
    for (const a of p.arrange) needCol(keys, a.col, '並べ替え');
    const idx = cur.map((r, i) => ({ r, i }));
    idx.sort((x, y) => {
      for (const a of p.arrange!) {
        const xv = x.r[a.col] ?? null, yv = y.r[a.col] ?? null;
        if (xv === null || yv === null) {
          if (xv === yv) continue;
          return xv === null ? 1 : -1;      // null は降順でも最後
        }
        const c = cmpCell(xv, yv);
        if (c) return a.desc ? -c : c;
      }
      return x.i - y.i;
    });
    cur = idx.map((o) => o.r);
  }

  if (p.head !== undefined) cur = cur.slice(0, Math.max(0, p.head));
  return cur;
}

// ---- 同じパイプラインか（goal の判定） ----
function norm(p: Pipeline): unknown {
  const nz = <T,>(a: T[] | undefined) => (a && a.length ? a : undefined);
  const filter = nz(p.filter)?.map((f) => ({
    col: f.col, op: f.op,
    value: f.op === 'in' ? [...(Array.isArray(f.value) ? f.value : [f.value])].sort(cmpNullLast) : f.value,
  })).sort((a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); return x < y ? -1 : x > y ? 1 : 0; });
  return {
    filter,
    mutate: nz(p.mutate)?.map((m) => ({ as: m.as, expr: m.expr.replace(/\s+/g, '') })),
    group: nz(p.group),
    summarize: nz(p.summarize)?.map((a) => ({ col: a.col, fn: a.fn, as: a.as })),
    arrange: nz(p.arrange)?.map((a) => ({ col: a.col, desc: !!a.desc })),
    head: p.head,
    chart: p.chart ? { kind: p.chart.kind, x: p.chart.x, y: p.chart.y, color: p.chart.color } : undefined,
  };
}
export function samePipeline(a: Pipeline, b: Pipeline): boolean {
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}
