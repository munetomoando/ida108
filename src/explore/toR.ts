import type { Cell, Pipeline } from './pipeline';
import { tokenizeExpr } from './pipeline';

// パイプラインを dplyr / ggplot2 のコードにする。1行に1つの動詞、つなぎは |>
// 結果は runPipeline と同じになる（tests/unit/pipeline-parity.test.ts で R を実際に動かして確かめる）

const RESERVED = new Set(['if', 'else', 'repeat', 'while', 'function', 'for', 'next', 'break', 'TRUE', 'FALSE', 'NULL', 'Inf', 'NaN', 'NA', 'in']);

/** R の名前。普通の名前はそのまま、記号や予約語を含むときはバッククォートで囲む */
function rName(name: string): string {
  return /^[\p{L}.][\p{L}\p{N}._]*$/u.test(name) && !RESERVED.has(name) && !/^\.\d/.test(name) ? name : '`' + name.replace(/`/g, '\\`') + '`';
}

function rValue(v: Cell | Cell[]): string {
  if (Array.isArray(v)) return `c(${v.map(rValue).join(', ')})`;
  if (v === null) return 'NA';
  if (typeof v === 'number') return Number.isNaN(v) ? 'NaN' : v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : String(v);
  return JSON.stringify(v);
}

/** mutate の式。列名だけ必要に応じてバッククォートで囲み、あとは元の書き方のまま */
function rExpr(expr: string): string {
  let out = expr;
  const toks = tokenizeExpr(expr);
  for (const t of toks) {
    if (t.t === 'id' && rName(t.v) !== t.v) out = out.split(t.v).join(rName(t.v));
  }
  return out.trim();
}

const AGG: Record<string, (c: string) => string> = {
  sum: (c) => `sum(${c}, na.rm = TRUE)`,
  mean: (c) => `mean(${c}, na.rm = TRUE)`,
  median: (c) => `median(${c}, na.rm = TRUE)`,
  max: (c) => `max(${c}, na.rm = TRUE)`,
  min: (c) => `min(${c}, na.rm = TRUE)`,
  count: () => 'n()',
};

function rFilter(f: NonNullable<Pipeline['filter']>[number]): string {
  const c = rName(f.col);
  if (f.op === 'in') return `${c} %in% ${rValue(Array.isArray(f.value) ? f.value : [f.value])}`;
  if (f.value === null && f.op === '==') return `is.na(${c})`;
  if (f.value === null && f.op === '!=') return `!is.na(${c})`;
  return `${c} ${f.op} ${rValue(f.value)}`;
}

/**
 * @param data    public/data のファイル名（例 "daily_sales.csv"）
 * @param varName 読み込んだデータの名前（既定 df）。グラフがあるときは集計結果を result に入れる
 */
export function pipelineToR(p: Pipeline, data: string, varName = 'df'): string {
  const verbs: string[] = [];
  for (const f of p.filter ?? []) verbs.push(`filter(${rFilter(f)})`);
  for (const m of p.mutate ?? []) verbs.push(`mutate(${rName(m.as)} = ${rExpr(m.expr)})`);
  if (p.group?.length) verbs.push(`group_by(${p.group.map(rName).join(', ')})`);
  if (p.summarize?.length) {
    const args = p.summarize.map((a) => `${rName(a.as)} = ${AGG[a.fn](rName(a.col))}`);
    if ((p.group?.length ?? 0) > 1) args.push('.groups = "drop"');
    verbs.push(`summarise(${args.join(', ')})`);
  }
  if (p.arrange?.length) verbs.push(`arrange(${p.arrange.map((a) => (a.desc ? `desc(${rName(a.col)})` : rName(a.col))).join(', ')})`);
  if (p.head !== undefined) verbs.push(`head(${p.head})`);

  const lines = [`${varName} <- read.csv("data/${data}")`, ''];
  const chart = p.chart;
  const pipe = verbs.length ? [`${chart ? 'result <- ' : ''}${varName} |>`, ...verbs.map((v, i) => `  ${v}${i < verbs.length - 1 ? ' |>' : ''}`)] : [chart ? `result <- ${varName}` : varName];
  lines.push(...pipe);

  if (chart) {
    const aes = [`x = ${rName(chart.x)}`];
    if (chart.y && chart.kind !== 'hist') aes.push(`y = ${rName(chart.y)}`);
    if (chart.color) aes.push(`${chart.kind === 'bar' || chart.kind === 'hist' ? 'fill' : 'color'} = ${rName(chart.color)}`);
    if (chart.kind === 'line' && !chart.color) aes.push('group = 1');
    const geom = { bar: chart.y ? 'geom_col()' : 'geom_bar()', line: 'geom_line()', scatter: 'geom_point()', hist: 'geom_histogram()' }[chart.kind];
    lines.push('', `ggplot(result, aes(${aes.join(', ')})) +`, `  ${geom}`);
  }
  return lines.join('\n') + '\n';
}
