import { forwardRef, useMemo } from 'react';
import type { Pipeline, Row } from '../explore/pipeline';

/** 軸の目盛り。きりのよい刻み（1・2・5 × 10 のべき）で、min と max を含む範囲を返す */
export function niceTicks(min: number, max: number, n: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) { const d = min === 0 ? 1 : Math.abs(min) * 0.1; min -= d; max += d; }
  const raw = (max - min) / Math.max(1, n);
  const exp = Math.floor(Math.log10(raw));
  const f = raw / 10 ** exp;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * 10 ** exp;
  const start = Math.floor(min / step + 1e-9);
  const end = Math.ceil(max / step - 1e-9);
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  const out: number[] = [];
  for (let i = start; i <= end; i++) out.push(Number((i * step).toFixed(digits)));
  return out;
}

const W = 640, H = 360, M = { l: 64, r: 16, t: 16, b: 56 };
const PH = H - M.t - M.b;
/** 縦軸の名前（回した文字）が占める左端からの幅。縦軸の目盛りの文字はこの右に置く */
const Y_TITLE = 26;
const COLORS = ['var(--accent)', 'var(--coral)', 'var(--pass-fill)', 'var(--yellow)', 'var(--accent-deep)', 'var(--ink)'];
const MAX_POINTS = 3000;
const MAX_BARS = 30;
const TICK_FS = 12;
const ROTATE = 40;   // 横軸の文字が隣と重なるときに回す角度（度）

/** 目盛りの文字の幅の見積もり（全角は文字の大きさと同じ、半角はその0.55倍） */
export function labelWidth(s: string, fs = TICK_FS): number {
  let w = 0;
  for (const ch of s) w += (ch.codePointAt(0) ?? 0) > 0xff ? fs : fs * 0.55;
  return w;
}

/** 最小と最大。点が非常に多くても引数の上限に当たらないよう、ループで求める */
export function minMax(vs: number[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const v of vs) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return [lo, hi];
}

/** SVG の文字列にある var(--名前) を実際の色に置き換える（単体の SVG ファイルでは CSS 変数が解決できないため） */
export function inlineCssVars(svg: string, resolve: (name: string) => string): string {
  return svg.replace(/var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g, (_, name: string) => resolve(name) || 'currentColor');
}

const fmt = (v: number) => (Math.abs(v) >= 10000 ? v.toLocaleString('ja-JP') : String(Number(v.toPrecision(6))));
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

type Props = { rows: Row[]; chart: NonNullable<Pipeline['chart']> };

/** 画面操作の結果を描く SVG のグラフ（棒・折れ線・散布図・ヒストグラム）。ライブラリは使わない */
const Chart = forwardRef<SVGSVGElement, Props>(function Chart({ rows, chart }, ref) {
  const model = useMemo(() => build(rows, chart), [rows, chart]);
  if (!model) {
    return <p className="explore-note" role="status">このグラフを描くには、列の指定を確かめてください（{chart.kind === 'hist' ? '横軸に数値の列' : '横軸と縦軸の列'}が必要です）。</p>;
  }
  const { yTicks, xTicks, xs, ys, marks, xLabel, yLabel, note, rotate, extra, left: L, right: R, legend } = model;
  const PW = W - L - R;
  const lg = legendLayout(legend ?? [], L, R, H + extra);
  const h = H + extra + lg.height;
  const ty = M.t + PH + (rotate ? 12 : 18);
  return (
    <figure className="chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${h}`} role="img" aria-label={`${yLabel}と${xLabel}のグラフ`} xmlns="http://www.w3.org/2000/svg" className="chart-svg">
        <rect x="0" y="0" width={W} height={h} fill="var(--surface)" />
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={L} x2={W - R} y1={ys(t)} y2={ys(t)} stroke="var(--line-soft)" />
            <text className="y-tick" x={L - 8} y={ys(t) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{fmt(t)}</text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={`x${i}`} className="x-tick" x={xs(t.at)} y={ty} textAnchor={rotate ? 'end' : 'middle'} fontSize={TICK_FS} fill="var(--muted)"
            transform={rotate ? `rotate(-${ROTATE} ${xs(t.at)} ${ty})` : undefined}>{t.label}</text>
        ))}
        <line x1={L} x2={L} y1={M.t} y2={M.t + PH} stroke="var(--line)" />
        <line x1={L} x2={W - R} y1={M.t + PH} y2={M.t + PH} stroke="var(--line)" />
        {marks}
        <text x={L + PW / 2} y={H + extra - 8} textAnchor="middle" fontSize="13" fill="var(--ink)">{xLabel}</text>
        {lg.items.map((it) => (
          <g key={`lg${it.label}`} className="chart-legend">
            <circle cx={it.x + 5} cy={it.y - 4} r="5" fill={it.color} />
            <text x={it.x + 14} y={it.y} fontSize={TICK_FS} fill="var(--ink)">{it.label}</text>
          </g>
        ))}
        <text className="y-title" x={14} y={M.t + PH / 2} textAnchor="middle" fontSize="13" fill="var(--ink)" transform={`rotate(-90 14 ${M.t + PH / 2})`}>{yLabel}</text>
      </svg>
      {note && <figcaption className="explore-note">{note}</figcaption>}
    </figure>
  );
});
export default Chart;

type Tick = { at: number; label: string };
type Model = {
  yTicks: number[]; xTicks: Tick[]; xs: (v: number) => number; ys: (v: number) => number;
  marks: JSX.Element[]; xLabel: string; yLabel: string; note?: string;
  /** 左の余白（縦軸の目盛りの文字がいちばん長いものに合わせる） */
  left: number;
  /** 右の余白（折れ線の最後の点の日付が入るだけ広げる） */
  right: number;
  /** 色分けしたときの凡例（群の名前と色） */
  legend?: { label: string; color: string }[];
  /** 横軸の文字を回すか。回すときは、下に extra だけ高さを足す */
  rotate: boolean; extra: number;
};
type Base = Omit<Model, 'rotate' | 'extra'>;

/** 横軸の文字が隣の文字の間隔より長ければ回し、回した文字が入るだけ図の下を広げる */
export function layoutTicks(m: Base): Model {
  const pos = m.xTicks.map((t) => m.xs(t.at));
  let gap = W - m.left - m.right;
  for (let i = 1; i < pos.length; i++) gap = Math.min(gap, pos[i] - pos[i - 1]);
  const widest = Math.max(0, ...m.xTicks.map((t) => labelWidth(t.label)));
  const rotate = pos.length > 1 && widest + 4 > gap;
  // 回さないときは、図の左右の端からはみ出す文字を出さない（安全網。折れ線の最後の日付は右の余白を広げて収める）
  if (!rotate) return { ...m, xTicks: m.xTicks.filter((t) => { const x = m.xs(t.at), w = labelWidth(t.label) / 2; return x - w >= 0 && x + w <= W; }), rotate, extra: 0 };
  const r = (ROTATE * Math.PI) / 180;
  // 軸から下へ：目盛りの文字（回した高さ）＋ 軸の名前
  const need = 12 + widest * Math.sin(r) + TICK_FS * Math.cos(r) + 28;
  return { ...m, rotate, extra: Math.max(0, Math.ceil(need - M.b)) };
}

/** 凡例の並べ方：図の下に、左から群の名前と色を並べ、入らなければ次の行へ送る */
export function legendLayout(legend: { label: string; color: string }[], L: number, R: number, top: number) {
  const LINE = 18;
  const items: { x: number; y: number; label: string; color: string }[] = [];
  let x = L, line = 0;
  for (const it of legend) {
    const w = 14 + labelWidth(it.label) + 16;
    if (x > L && x + w > W - R) { x = L; line++; }
    items.push({ ...it, x, y: top + 4 + LINE * (line + 1) - 4 });
    x += w;
  }
  return { items, height: legend.length ? LINE * (line + 1) + 8 : 0 };
}

function linear(d0: number, d1: number, r0: number, r1: number) {
  return (v: number) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));
}

/** 縦軸の目盛りの文字のうち、いちばん長いものが入る左の余白（縦軸の名前の幅＋文字の幅＋軸までの間） */
export function leftMargin(yTicks: number[]): number {
  const widest = Math.max(0, ...yTicks.map((t) => labelWidth(fmt(t))));
  return Math.max(M.l, Math.ceil(Y_TITLE + widest + 8));
}

export function build(rows: Row[], c: NonNullable<Pipeline['chart']>): Model | null {
  if (rows.length === 0) return null;
  const make = (L: number) => (c.kind === 'hist' ? buildHist(rows, c.x, L) : !c.y ? null : c.kind === 'scatter' ? buildScatter(rows, c, L) : buildCategorical(rows, c, L));
  let m = make(M.l);
  // 縦軸の目盛りは左の余白によらないので、余白が足りなければ広げて描き直す
  if (m && leftMargin(m.yTicks) !== M.l) m = make(leftMargin(m.yTicks));
  return m && layoutTicks(m);
}

function buildHist(rows: Row[], x: string, L: number): Base | null {
  const PW = W - L - M.r;
  const vs = rows.map((r) => num(r[x])).filter((v): v is number => v !== null);
  if (vs.length === 0) return null;
  let lo = vs[0], hi = vs[0];
  for (const v of vs) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const edges = niceTicks(lo, hi, 10);
  const bins = new Array(edges.length - 1).fill(0) as number[];
  const w = edges[1] - edges[0];
  for (const v of vs) bins[Math.min(bins.length - 1, Math.max(0, Math.floor((v - edges[0]) / w)))]++;
  const yTicks = niceTicks(0, Math.max(...bins), 5);
  const xs = linear(edges[0], edges[edges.length - 1], L, L + PW);
  const ys = linear(yTicks[0], yTicks[yTicks.length - 1], M.t + PH, M.t);
  const marks = bins.map((n, i) => (
    <rect key={i} x={xs(edges[i]) + 1} y={ys(n)} width={Math.max(1, xs(edges[i + 1]) - xs(edges[i]) - 2)} height={M.t + PH - ys(n)} fill="var(--accent)" stroke="var(--line)" />
  ));
  const step = Math.ceil(edges.length / 8);
  return { left: L, right: M.r, yTicks, xs, ys, marks, xTicks: edges.filter((_, i) => i % step === 0).map((e) => ({ at: e, label: fmt(e) })), xLabel: x, yLabel: '件数' };
}

function buildScatter(rows: Row[], c: NonNullable<Pipeline['chart']>, L: number): Base | null {
  const PW = W - L - M.r;
  const pts = rows.map((r) => ({ x: num(r[c.x]), y: num(r[c.y!]), g: c.color ? String(r[c.color] ?? 'NA') : '' }))
    .filter((p): p is { x: number; y: number; g: string } => p.x !== null && p.y !== null);
  if (pts.length === 0) return null;
  const stride = Math.max(1, Math.ceil(pts.length / MAX_POINTS));
  const shown = pts.filter((_, i) => i % stride === 0);
  const [x0, x1] = minMax(pts.map((p) => p.x));
  const [y0, y1] = minMax(pts.map((p) => p.y));
  const xt = niceTicks(x0, x1, 6);
  const yTicks = niceTicks(y0, y1, 5);
  const xs = linear(xt[0], xt[xt.length - 1], L, L + PW);
  const ys = linear(yTicks[0], yTicks[yTicks.length - 1], M.t + PH, M.t);
  const groups = [...new Set(shown.map((p) => p.g))];
  const marks = shown.map((p, i) => (
    <circle key={i} cx={xs(p.x)} cy={ys(p.y)} r="3" fill={COLORS[groups.indexOf(p.g) % COLORS.length]} fillOpacity="0.6" />
  ));
  return {
    left: L, right: M.r, yTicks, xs, ys, marks, xTicks: xt.map((t) => ({ at: t, label: fmt(t) })), xLabel: c.x, yLabel: c.y!,
    legend: c.color ? groups.map((g, i) => ({ label: g, color: COLORS[i % COLORS.length] })) : undefined,
    note: stride > 1 ? `点が多いため、${pts.length.toLocaleString('ja-JP')} 件のうち ${shown.length.toLocaleString('ja-JP')} 件だけを描いています。` : undefined,
  };
}

function buildCategorical(rows: Row[], c: NonNullable<Pipeline['chart']>, L: number): Base | null {
  const all = rows.map((r) => ({ x: r[c.x], y: num(r[c.y!]) })).filter((p) => p.y !== null) as { x: string | number | null; y: number }[];
  if (all.length === 0) return null;
  const cut = all.length > MAX_BARS && c.kind === 'bar';
  const data = cut ? all.slice(0, MAX_BARS) : all.length > MAX_POINTS ? all.filter((_, i) => i % Math.ceil(all.length / MAX_POINTS) === 0) : all;
  const [lo, ymax] = minMax(data.map((d) => d.y));
  const ymin = Math.min(0, lo);
  const yTicks = niceTicks(ymin, ymax, 5);
  const ys = linear(yTicks[0], yTicks[yTicks.length - 1], M.t + PH, M.t);
  const n = data.length;
  const label = (v: string | number | null) => (v === null ? 'NA' : String(v));
  const labels = data.map((d) => label(d.x));
  const widest = Math.max(0, ...labels.map((s) => labelWidth(s)));
  // 折れ線は最後の点（いちばん新しい日付など）に必ず名前を付けるので、その文字が点の真下に中央そろえで入るだけ右の余白を広げる
  //   最後の点の位置は W − R − slot/2、slot = (W − L − R)/n。点＋文字の幅の半分 ≤ W − 4 になる R を求める
  const lastHalf = labelWidth(labels[n - 1]) / 2;
  const R = c.kind === 'bar' ? M.r : Math.max(M.r, Math.ceil((lastHalf + 4 - (W - L) / (2 * n)) / (1 - 1 / (2 * n))));
  const PW = W - L - R;
  const slot = PW / n;
  const xs = (i: number) => L + slot * (i + 0.5);
  // 棒は1本ずつ名前を付ける（最大 MAX_BARS 本。文字が長ければ回す）。間引くのは日付など順のある軸の折れ線だけで、
  // 10個ほどに、かつ隣の文字と重ならない間隔に、最後の点から数えて間引く
  const every = c.kind === 'bar' ? 1 : Math.max(Math.ceil(n / 10), Math.ceil((widest + 8) / slot));
  const xTicks = labels.map((s, i) => ({ at: i, label: s })).filter((_, i) => (n - 1 - i) % every === 0);
  const base = ys(Math.max(0, yTicks[0]));
  const marks = c.kind === 'bar'
    ? data.map((d, i) => <rect key={i} x={xs(i) - slot * 0.4} y={Math.min(ys(d.y), base)} width={slot * 0.8} height={Math.abs(base - ys(d.y))} fill="var(--accent)" stroke="var(--line)" />)
    : [<polyline key="l" fill="none" stroke="var(--accent)" strokeWidth="2" points={data.map((d, i) => `${xs(i)},${ys(d.y)}`).join(' ')} />];
  const note = cut ? `行が多いため、最初の ${MAX_BARS} 本だけを描いています。` : undefined;
  return { left: L, right: R, yTicks, xs, ys, marks, xTicks, xLabel: c.x, yLabel: c.y!, note };
}
