import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExploreWork } from '../content/types';
import { parseCsv } from '../explore/csv';
import { runPipeline, samePipeline } from '../explore/pipeline';
import type { Cell, Pipeline, Row } from '../explore/pipeline';
import Chart, { inlineCssVars } from './Chart';
import DataTable from './DataTable';
import PipelineEditor from './PipelineEditor';
import RPeek from './RPeek';

// 同じ CSV は1回だけ読み込んで使い回す（daily_sales.csv は約4MB）
const cache = new Map<string, Promise<Row[]>>();
export function loadData(file: string): Promise<Row[]> {
  let p = cache.get(file);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/${file}`)
      .then((r) => { if (!r.ok) throw new Error(`データ ${file} を読み込めませんでした（${r.status}）`); return r.text(); })
      .then(parseCsv);
    p.catch(() => cache.delete(file));
    cache.set(file, p);
  }
  return p;
}

type Props = { work: ExploreWork; onDone: (answer: Cell) => void; onFigure?: (svg: string) => void | boolean };

export default function Explore({ work, onDone, onFigure }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pipeline, setPipeline] = useState<Pipeline>(work.pipeline);
  const [reached, setReached] = useState(false);
  const [saved, setSaved] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    let live = true;
    setRows(null); setError(null);
    loadData(work.data).then((r) => live && setRows(r), (e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => { live = false; };
  }, [work.data]);

  useEffect(() => { setPipeline(work.pipeline); setReached(false); setSaved(false); doneRef.current = false; }, [work]);

  const outcome = useMemo(() => {
    if (!rows) return null;
    try { return { result: runPipeline(rows, pipeline), err: null as string | null }; }
    catch (e) { return { result: [] as Row[], err: e instanceof Error ? e.message : String(e) }; }
  }, [rows, pipeline]);

  const result = outcome?.result ?? [];
  const columns = result.length ? Object.keys(result[0]) : rows?.length ? Object.keys(rows[0]) : [];
  const dataColumns = rows?.length ? Object.keys(rows[0]) : [];

  // goal と一致したら、1回だけ onDone を呼ぶ
  useEffect(() => {
    if (!work.goal || !outcome || outcome.err) return;
    const hit = samePipeline(pipeline, work.goal);
    setReached(hit);
    if (hit && !doneRef.current) {
      doneRef.current = true;
      const a = work.answerFrom;
      onDoneRef.current(a ? (outcome.result[a.row]?.[a.col] ?? null) : null);
    }
  }, [pipeline, outcome, work.goal, work.answerFrom]);

  const finish = () => {
    const a = work.answerFrom;
    doneRef.current = true;
    onDone(a ? (result[a.row]?.[a.col] ?? null) : null);
    setReached(true);
  };

  const saveFigure = () => {
    const svg = svgRef.current;
    if (!svg || !onFigure) return;
    const css = getComputedStyle(svg);
    setSaved(onFigure(inlineCssVars(new XMLSerializer().serializeToString(svg), (n) => css.getPropertyValue(n).trim())) !== false);
  };

  if (error) return <div className="feedback feedback-error" role="alert"><strong>データを読み込めませんでした。</strong>{error}</div>;
  if (!rows) return <p className="explore-note" role="status">データを読み込んでいます…</p>;

  return (
    <section className="explore" aria-label="画面で操作する">
      <PipelineEditor pipeline={pipeline} editable={work.editable} columns={dataColumns} resultColumns={columns} onChange={(p) => { setPipeline(p); setSaved(false); }} />
      {outcome?.err && <div className="feedback feedback-fail" role="status"><strong>この操作はできません。</strong>{outcome.err}</div>}
      <DataTable rows={result} columns={columns} />
      {pipeline.chart && !outcome?.err && <Chart ref={svgRef} rows={result} chart={pipeline.chart} />}
      {work.saveFigure && pipeline.chart && !outcome?.err && (
        <div className="actions">
          <button type="button" className="btn" onClick={saveFigure}>図を保存</button>
          {saved && <span role="status" className="explore-note">図を保存しました。</span>}
        </div>
      )}
      <RPeek pipeline={pipeline} data={work.data} />
      {work.goal ? (
        reached && <div className="feedback feedback-pass" role="status"><strong>できました。</strong>狙いどおりの表になっています。</div>
      ) : (
        <div className="actions"><button type="button" className="btn btn-primary" onClick={finish}>これでよい</button></div>
      )}
    </section>
  );
}
