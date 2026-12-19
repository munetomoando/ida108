import type { Agg, Filter, Pipeline, PipelineStage } from '../explore/pipeline';

const STAGE_LABEL: Record<PipelineStage, string> = {
  filter: '絞り込み', mutate: '列を作る', group: 'グループ分け', summarize: '集計', arrange: '並べ替え', head: '先頭の行数', chart: 'グラフ',
};
const ORDER: PipelineStage[] = ['filter', 'mutate', 'group', 'summarize', 'arrange', 'head', 'chart'];
const OPS: Filter['op'][] = ['==', '!=', '>', '>=', '<', '<='];
const OP_LABEL: Record<string, string> = { '==': '等しい', '!=': '等しくない', '>': 'より大きい', '>=': '以上', '<': 'より小さい', '<=': '以下' };
const FNS: Agg['fn'][] = ['sum', 'mean', 'median', 'count', 'max', 'min'];
const FN_LABEL: Record<Agg['fn'], string> = { sum: '合計', mean: '平均', median: '中央値', count: '件数', max: '最大', min: '最小' };
const KINDS = [['bar', '棒グラフ'], ['line', '折れ線'], ['scatter', '散布図'], ['hist', 'ヒストグラム']] as const;

type Props = { pipeline: Pipeline; editable: PipelineStage[]; columns: string[]; resultColumns: string[]; onChange: (p: Pipeline) => void };

function ColSelect({ value, cols, onChange, label, optional }: { value: string; cols: string[]; onChange: (v: string) => void; label: string; optional?: boolean }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {optional && <option value="">（なし）</option>}
      {!cols.includes(value) && value !== '' && <option value={value}>{value}</option>}
      {cols.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}

/** editable に入っている段だけを操作できる部品。列は CSV の見出しから選ぶ */
export default function PipelineEditor({ pipeline: p, editable, columns, resultColumns, onChange }: Props) {
  const set = (patch: Partial<Pipeline>) => onChange({ ...p, ...patch });
  const clean = (patch: Partial<Pipeline>) => {
    const next = { ...p, ...patch };
    for (const k of Object.keys(next) as (keyof Pipeline)[]) if (next[k] === undefined) delete next[k];
    onChange(next);
  };
  const stages = ORDER.filter((s) => editable.includes(s));
  if (stages.length === 0) return <p className="explore-note">この場面では、操作する部分はありません。表とグラフを見てください。</p>;
  const mutCols = [...columns, ...(p.mutate ?? []).map((m) => m.as)];

  return (
    <div className="pe">
      {stages.map((s) => (
        <fieldset key={s} className="pe-stage" data-stage={s}>
          <legend>{STAGE_LABEL[s]}</legend>
          {s === 'filter' && <>
            {(p.filter ?? []).map((f, i) => (
              <div className="pe-row" key={i}>
                <ColSelect label={`絞り込む列 ${i + 1}`} value={f.col} cols={mutCols} onChange={(col) => set({ filter: p.filter!.map((x, j) => (j === i ? { ...x, col } : x)) })} />
                <select aria-label={`条件 ${i + 1}`} value={f.op === 'in' ? '==' : f.op} onChange={(e) => set({ filter: p.filter!.map((x, j) => (j === i ? { ...x, op: e.target.value as Filter['op'] } : x)) })}>
                  {OPS.map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
                </select>
                <input aria-label={`値 ${i + 1}`} value={f.value === null ? '' : String(Array.isArray(f.value) ? f.value.join(',') : f.value)}
                  onChange={(e) => { const t = e.target.value; const v = t !== '' && Number.isFinite(Number(t)) ? Number(t) : t; set({ filter: p.filter!.map((x, j) => (j === i ? { ...x, value: v } : x)) }); }} />
                <button type="button" className="btn btn-quiet" onClick={() => clean({ filter: p.filter!.filter((_, j) => j !== i).length ? p.filter!.filter((_, j) => j !== i) : undefined })}>削除</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => set({ filter: [...(p.filter ?? []), { col: columns[0], op: '==', value: '' }] })}>条件を足す</button>
          </>}
          {s === 'mutate' && <>
            {(p.mutate ?? []).map((m, i) => (
              <div className="pe-row" key={i}>
                <input aria-label={`新しい列の名前 ${i + 1}`} value={m.as} onChange={(e) => set({ mutate: p.mutate!.map((x, j) => (j === i ? { ...x, as: e.target.value } : x)) })} />
                <span>＝</span>
                <input aria-label={`式 ${i + 1}`} value={m.expr} placeholder="例 sales_yen / customers" onChange={(e) => set({ mutate: p.mutate!.map((x, j) => (j === i ? { ...x, expr: e.target.value } : x)) })} />
                <button type="button" className="btn btn-quiet" onClick={() => clean({ mutate: p.mutate!.filter((_, j) => j !== i).length ? p.mutate!.filter((_, j) => j !== i) : undefined })}>削除</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => set({ mutate: [...(p.mutate ?? []), { as: 'new_col', expr: `${columns[0]}` }] })}>列を足す</button>
          </>}
          {s === 'group' && <>
            {(p.group ?? []).map((g, i) => (
              <div className="pe-row" key={i}>
                <ColSelect label={`グループ分けの列 ${i + 1}`} value={g} cols={mutCols} onChange={(v) => set({ group: p.group!.map((x, j) => (j === i ? v : x)) })} />
                <button type="button" className="btn btn-quiet" onClick={() => clean({ group: p.group!.filter((_, j) => j !== i).length ? p.group!.filter((_, j) => j !== i) : undefined })}>削除</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => set({ group: [...(p.group ?? []), columns[0]] })}>列を足す</button>
          </>}
          {s === 'summarize' && <>
            {(p.summarize ?? []).map((a, i) => (
              <div className="pe-row" key={i}>
                <ColSelect label={`集計する列 ${i + 1}`} value={a.col} cols={mutCols} onChange={(col) => set({ summarize: p.summarize!.map((x, j) => (j === i ? { ...x, col } : x)) })} />
                <select aria-label={`集計の方法 ${i + 1}`} value={a.fn} onChange={(e) => set({ summarize: p.summarize!.map((x, j) => (j === i ? { ...x, fn: e.target.value as Agg['fn'] } : x)) })}>
                  {FNS.map((f) => <option key={f} value={f}>{FN_LABEL[f]}</option>)}
                </select>
                <input aria-label={`結果の列の名前 ${i + 1}`} value={a.as} onChange={(e) => set({ summarize: p.summarize!.map((x, j) => (j === i ? { ...x, as: e.target.value } : x)) })} />
                <button type="button" className="btn btn-quiet" onClick={() => clean({ summarize: p.summarize!.filter((_, j) => j !== i).length ? p.summarize!.filter((_, j) => j !== i) : undefined })}>削除</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => set({ summarize: [...(p.summarize ?? []), { col: columns[0], fn: 'sum', as: 'total' }] })}>集計を足す</button>
          </>}
          {s === 'arrange' && <>
            {(p.arrange ?? []).map((a, i) => (
              <div className="pe-row" key={i}>
                <ColSelect label={`並べ替える列 ${i + 1}`} value={a.col} cols={resultColumns} onChange={(col) => set({ arrange: p.arrange!.map((x, j) => (j === i ? { ...x, col } : x)) })} />
                <select aria-label={`並べ替えの向き ${i + 1}`} value={a.desc ? 'desc' : 'asc'} onChange={(e) => set({ arrange: p.arrange!.map((x, j) => (j === i ? (e.target.value === 'desc' ? { col: x.col, desc: true } : { col: x.col }) : x)) })}>
                  <option value="asc">小さい順</option>
                  <option value="desc">大きい順</option>
                </select>
                <button type="button" className="btn btn-quiet" onClick={() => clean({ arrange: p.arrange!.filter((_, j) => j !== i).length ? p.arrange!.filter((_, j) => j !== i) : undefined })}>削除</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => set({ arrange: [...(p.arrange ?? []), { col: resultColumns[0] }] })}>並べ替えを足す</button>
          </>}
          {s === 'head' && (
            <div className="pe-row">
              <input type="number" min={1} aria-label="先頭の行数" value={p.head ?? ''} onChange={(e) => clean({ head: e.target.value === '' ? undefined : Math.max(1, Math.floor(Number(e.target.value))) })} />
              <span>行（空にすると全部）</span>
            </div>
          )}
          {s === 'chart' && (
            <div className="pe-row">
              <select aria-label="グラフの種類" value={p.chart?.kind ?? ''} onChange={(e) => clean({ chart: e.target.value ? { ...(p.chart ?? { x: resultColumns[0] }), kind: e.target.value as 'bar' } : undefined })}>
                <option value="">（グラフなし）</option>
                {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              {p.chart && <>
                <ColSelect label="横軸の列" value={p.chart.x} cols={resultColumns} onChange={(x) => set({ chart: { ...p.chart!, x } })} />
                {p.chart.kind !== 'hist' && <ColSelect label="縦軸の列" value={p.chart.y ?? ''} cols={resultColumns} onChange={(y) => set({ chart: { ...p.chart!, y: y || undefined } })} optional />}
                {p.chart.kind === 'scatter' && <ColSelect label="色分けの列" value={p.chart.color ?? ''} cols={resultColumns} onChange={(color) => set({ chart: { ...p.chart!, color: color || undefined } })} optional />}
              </>}
            </div>
          )}
        </fieldset>
      ))}
    </div>
  );
}
