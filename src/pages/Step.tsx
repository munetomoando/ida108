import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { availableIds, catalogStep, loadStep, neighbor, TOTAL_STEPS, weekOf } from '../content/loader';
import type { Step as StepT } from '../content/types';
import { fmt } from '../content/format';
import { doneCount, getProgress, markOpened, recordCheck, saveAnswer, useProgress } from '../store/progress';
import { saveFigure } from '../store/figures';
import { prepareR } from '../runtime/grader';
import { subscribeRuntime } from '../runtime/webr';
import type { RuntimeState } from '../runtime/webr';
import CheckQuiz from '../components/CheckQuiz';
import Explore from '../components/Explore';
import FictionNote from '../components/FictionNote';
import Markdown from '../components/Markdown';
import Predict from '../components/Predict';
import RStep from '../components/RStep';
import WeekMap from '../components/WeekMap';

const STAGES = ['依頼', '予想', '操作・実行', '結果', '種明かしと命名', '確認'];
/** 操作・実行の段で得た値を、進捗の answers に入れるときのキー */
const ANSWER_KEY = '__answer';
const NARROW = '(max-width: 699px)';

function Stage({ no, children }: { no: number; children: React.ReactNode }) {
  return (
    <section className={`step-stage step-stage-${no}`} aria-labelledby={`stage-h-${no}`}>
      <h2 id={`stage-h-${no}`} className="step-stage-h">
        <span className="how-no">{no}</span>
        {STAGES[no - 1]}
      </h2>
      {children}
    </section>
  );
}

function useNarrow(): boolean {
  const [n, setN] = useState(() => typeof matchMedia === 'function' && matchMedia(NARROW).matches);
  useEffect(() => {
    const m = matchMedia(NARROW);
    const on = () => setN(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return n;
}

/** R がまだ使えない（起動中・失敗）あいだ true。遅いときも先へ進めるようにする */
function useRuntimeNotReady(): boolean {
  const [nr, setNr] = useState(true);
  useEffect(() => subscribeRuntime((s: RuntimeState) => setNr(s.phase !== 'ready' && s.phase !== 'busy')), []);
  return nr;
}

export { fmt };
const NO_VALUE = '（R の準備ができていないため、値を表示できません）';
export const fillResult = (text: string, answer: unknown) => text.replace(/\{\{answer\}\}/g, answer === null || answer === undefined ? NO_VALUE : fmt(answer));

/** 予想と、操作の結果の値を並べる */
function PredictList({ step, answers }: { step: StepT; answers: Record<string, unknown> }) {
  return (
    <ul className="predict-compare">
      {step.predict.map((p) => {
        const v = answers[p.id];
        const mine = p.type === 'number' ? `${fmt(v)}${p.unit ?? ''}` : p.options[Number(v)] ?? '';
        return (
          <li key={p.id}>
            <span className="muted">{p.prompt}</span> あなたの予想：<strong>{mine}</strong>
          </li>
        );
      })}
    </ul>
  );
}

/** ステップ1つの画面。ステップ本体は呼び出し側が渡す（本番は content/steps、開発用の見本は tests/fixtures/steps） */
export function StepView({ id, step }: { id: string; step: StepT }) {
  const progress = useProgress();
  const narrow = useNarrow();
  const notReady = useRuntimeNotReady();
  const week = weekOf(id);
  const cat = catalogStep(id);
  const sp = progress.steps[id];
  const answers = sp?.answers ?? {};
  const [local, setLocal] = useState<{ done: boolean; answer: unknown }>({ done: false, answer: null });
  const [figureMsg, setFigureMsg] = useState<string | null>(null);
  /** R の準備（起動・パッケージ・データ・setup）に失敗したか。失敗しても R を使わずに先へ進めるようにする */
  const [prepFailed, setPrepFailed] = useState(false);
  const idRef = useRef(id);
  idRef.current = id;

  useEffect(() => {
    markOpened(id);
    setLocal({ done: false, answer: null });
    setFigureMsg(null);
    setPrepFailed(false);
    window.scrollTo(0, 0);
  }, [id, step]);

  // R のステップは、開いた時点で裏で準備を始める。失敗しても依頼・予想・確認は使える。
  // 狭い画面（スマートフォン）では R の欄を出さないので、webR 一式を読み込まない
  useEffect(() => {
    if (step.work.type !== 'r' || narrow) return;
    let alive = true;
    prepareR(step.work).catch(() => { if (alive) setPrepFailed(true); });
    return () => { alive = false; };
  }, [step, narrow]);

  // 操作・実行が終わったときに呼ばれる。R のステップでクイズがないと実行のたびに呼ばれるので、2回目以降は何もしない
  const onDone = useCallback((answer: unknown) => {
    const cur = getProgress().steps[idRef.current]?.answers ?? {};
    if (ANSWER_KEY in cur) return;
    if (answer !== null && answer !== undefined) saveAnswer(idRef.current, ANSWER_KEY, answer);
    setLocal((l) => (l.done ? l : { done: true, answer }));
  }, []);

  const onFigure = useCallback((kind: 'svg' | 'png') => (data: string) => {
    const r = saveFigure({ stepId: idRef.current, title: `${Number(idRef.current)}. ${step.title}`, kind, data });
    setFigureMsg(r.ok ? null : '図を保存できませんでした。古い図を消してください');
    return r.ok;
  }, [step.title]);

  const predicted = step.predict.every((p) => answers[p.id] !== undefined);
  const remaining = step.predict.filter((p) => answers[p.id] === undefined).length;
  const isR = step.work.type === 'r';
  const noWork = step.work.type === 'none';
  const stored = ANSWER_KEY in answers;
  const workDone = predicted && (noWork || stored || local.done || Boolean(sp?.done) || (isR && narrow));
  const answer = stored ? answers[ANSWER_KEY] : local.answer;

  const prev = neighbor(id, -1);
  const next = neighbor(id, 1);
  const index = week ? week.steps.findIndex((s) => s.id === id) + 1 : 0;

  return (
    <div className="page step-page">
      {week && (
        <div className="step-bar">
          <div className="step-pos">
            <Link to="/">目次</Link>
            <span aria-hidden="true">›</span>
            <span>第{week.id}回 {week.issue}</span>
            <span className="pos-badge">{index} / {week.steps.length}</span>
          </div>
          <WeekMap week={week} progress={progress} current={id} isReady={(x) => availableIds.has(x) || x === id} />
          <div className="step-overall">全体 <strong>{doneCount(progress)}</strong> / {TOTAL_STEPS}</div>
        </div>
      )}
      <article className="step-flow">
        <h1 className="step-title"><span className="sno">ステップ {Number(id)}</span>{step.title}</h1>

        <Stage no={1}>
          <p className="muted request-from">{step.request.from}より</p>
          <Markdown source={step.request.text} />
          <FictionNote />
        </Stage>

        <Stage no={2}>
          {step.predict.map((p) => (
            <Predict key={`${id}-${p.id}`} p={p} saved={answers[p.id]} onSave={(v) => saveAnswer(id, p.id, v)} />
          ))}
          {step.predict.length === 0 && <p className="muted">このステップに予想はありません。</p>}
          {!predicted && <p className="muted">あと {remaining} つ答えると、操作・実行が開きます。</p>}
        </Stage>

        {predicted && (
          <Stage no={3}>
            {step.work.type === 'explore' && <Explore work={step.work} onDone={onDone} onFigure={onFigure('svg')} />}
            {step.work.type === 'r' && (narrow ? (
              <p className="note" role="note">このステップは PC で開いてください。下の確認問題は、このまま答えられます。</p>
            ) : (
              <>
                <RStep work={step.work} onDone={onDone} onFigure={onFigure('png')} onPrepared={(ok) => setPrepFailed(!ok)} />
                {(notReady || prepFailed) && !workDone && (
                  <div className="note">
                    <p>R の準備に時間がかかるときや起動できないときは、R を使わずに先へ進めます。その場合、R の結果は表示されません。</p>
                    <button type="button" className="btn" onClick={() => onDone(null)}>R を使わずに先へ進む</button>
                  </div>
                )}
              </>
            ))}
            {noWork && <p className="muted">このステップに操作はありません。</p>}
            {figureMsg && <p className="feedback feedback-error" role="alert">{figureMsg}</p>}
          </Stage>
        )}

        {workDone && (
          <>
            <Stage no={4}>
              <PredictList step={step} answers={answers} />
              <Markdown source={fillResult(step.result, answer)} />
            </Stage>
            <Stage no={5}>
              <Markdown source={step.reveal} />
              {step.name && (
                <div className="step-name">
                  <p className="step-name-lead">今あなたがやったことを、こう呼びます。</p>
                  <p className="step-term">{step.name.term}<span className="step-en">{step.name.en}</span></p>
                  <Markdown source={step.name.definition} />
                  <div className="step-job">
                    <span className="step-job-label">現場では</span>
                    <Markdown source={step.name.job} inline />
                  </div>
                </div>
              )}
            </Stage>
            <Stage no={6}>
              <CheckQuiz check={step.check} saved={sp?.checks ?? {}} onResult={(i, ok) => recordCheck(id, i, ok, step.check.length)} />
              {sp?.done && (
                <div className="feedback feedback-pass step-done" role="status">
                  <span className="clear-badge" aria-hidden="true">CLEAR!</span>
                  <strong>このステップは完了です。</strong>
                  {next && availableIds.has(next.id) && <Link to={`/step/${next.id}`}>次のステップへ進む →</Link>}
                </div>
              )}
              {sp?.done && step.card && (
                <div className="rule-card">
                  <p className="rule-kicker">分析カード {step.week}</p>
                  <p className="rule-text">{step.card}</p>
                  <Link to="/cards">集めたカードを見る →</Link>
                </div>
              )}
            </Stage>
          </>
        )}
      </article>
      <nav className="step-nav" aria-label="前後のステップ">
        {prev && cat ? <Link to={`/step/${prev.id}`}>← {Number(prev.id)}. {prev.title}</Link> : <span />}
        {next && availableIds.has(next.id) ? <Link to={`/step/${next.id}`}>{Number(next.id)}. {next.title} →</Link> : <Link to="/">目次へ</Link>}
      </nav>
    </div>
  );
}

export default function StepPage() {
  const { id = '' } = useParams();
  // 番号つきで持つ。番号が変わった直後に、前のステップの中身を新しい番号で出さないため
  const [loaded, setLoaded] = useState<{ id: string; step: StepT | null } | null>(null);
  const step = loaded && loaded.id === id ? loaded.step : undefined;
  const cat = catalogStep(id);

  useEffect(() => {
    let alive = true;
    loadStep(id).then((s) => {
      if (!alive) return;
      setLoaded({ id, step: s });
      if (s) document.title = `${Number(id)}. ${s.title} | データ分析入門 108ステップ`;
    });
    return () => { alive = false; };
  }, [id]);

  if (!cat) {
    return (
      <div className="page">
        <p>ステップ {id} は見つかりません。</p>
        <Link to="/">目次へ</Link>
      </div>
    );
  }
  if (step === undefined) return <div className="page"><p className="note">読み込み中…</p></div>;
  if (step === null) {
    return (
      <div className="page">
        <h1 className="step-title"><span className="sno">ステップ {Number(id)}</span>{cat.title}</h1>
        <p className="note">このステップは準備中です。</p>
        <p><Link to="/">目次へ</Link></p>
      </div>
    );
  }
  return <StepView key={id} id={id} step={step} />;
}
