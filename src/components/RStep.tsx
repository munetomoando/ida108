import { useEffect, useRef, useState } from 'react';
import type { RWork } from '../content/types';
import { checkEdit, evalAnswer, isPrepared, prepareR, runCode } from '../runtime/grader';
import type { Attempt } from '../runtime/grader';
import { getRuntimeState, restartR } from '../runtime/webr';
import CodeEditor from './CodeEditor';
import Markdown from './Markdown';
import OutputPane from './OutputPane';
import RuntimeStatus from './RuntimeStatus';
import { QuizInput } from './CheckQuiz';

const START_FAILED = 'R を起動できませんでした。上の「もう一度試す」を押してください。回線が細いときは、少し待ってから試すと動くことがあります。';
const PREP_FAILED = 'R の準備ができませんでした（パッケージやデータを読み込めませんでした）。あなたのコードの誤りではありません。上の「もう一度試す」を押してください。回線が細いときは、少し待ってから試すと動くことがあります。';
/** R が使えないときの説明。起動そのものの失敗と、起動後の準備（パッケージ・データ・下準備のコード）の失敗を分ける */
const notReadyText = () => (getRuntimeState().message.startsWith('R を起動できませんでした') ? START_FAILED : PREP_FAILED);

type Props = {
  work: RWork;
  onDone: (answer: number | string | null) => void;
  onFigure?: (png: string) => void | boolean;
  /** 準備が終わったら true、失敗したら false */
  onPrepared?: (ok: boolean) => void;
};

/** 結果の図（ImageBitmap）を PNG の data URL にする */
function toPng(image: ImageBitmap): string {
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  c.getContext('2d')?.drawImage(image, 0, 0);
  return c.toDataURL('image/png');
}

/** R のステップ。用意されたコードを実行し、クイズのときだけ1か所を書き換えるか、選択肢から選ぶ */
export default function RStep({ work, onDone, onFigure, onPrepared }: Props) {
  const [code, setCode] = useState(work.code);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prep, setPrep] = useState<string | null>(null);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [hints, setHints] = useState(0);
  const [saved, setSaved] = useState(false);
  // 実行のたびに増える番号。再起動で捨てた実行の結果は画面に出さない
  const seq = useRef(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onPreparedRef = useRef(onPrepared);
  onPreparedRef.current = onPrepared;
  const quiz = work.quiz;

  const prepare = () => {
    setPrep('R を準備しています…');
    setPrepError(null);
    prepareR(work, setPrep).then(
      () => { setPrep(null); onPreparedRef.current?.(true); },
      () => { setPrep(null); setPrepError(notReadyText()); onPreparedRef.current?.(false); },
    );
  };

  useEffect(() => {
    setCode(work.code); setAttempt(null); setChecked(false); setHints(0); setSaved(false);
    prepare();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work]);

  async function exec(kind: 'run' | 'check') {
    const my = ++seq.current;
    setBusy(true); setSaved(false);
    try {
      const a = kind === 'check' ? await checkEdit(work, code) : await runCode(work, code);
      if (my !== seq.current) return;
      setAttempt(a);
      setChecked(kind === 'check');
      const done = a.verdict.kind === 'pass' && (kind === 'check' || !quiz);
      if (done) {
        const answer = await evalAnswer(work);
        if (my === seq.current) onDoneRef.current(answer);
      }
    } catch (e) {
      if (my !== seq.current) return;
      // R が起動できなかったときは、R のエラーと取り違えない文言にする
      // 準備の失敗（R の起動・パッケージ・データ）は、学生のコードの誤りと取り違えない文言にする
      const failed = getRuntimeState().phase === 'failed' || !isPrepared(work);
      setAttempt({ verdict: { kind: 'error', message: e instanceof Error ? e.message : String(e), ja: failed ? notReadyText() : null } });
      setChecked(false);
    } finally {
      if (my === seq.current) setBusy(false);
    }
  }

  async function restart() {
    seq.current++;
    setBusy(false); setAttempt(null); setChecked(false);
    try { await restartR(); } catch { /* 状態の欄に理由が出る */ }
    prepare();
  }

  const reset = () => { setCode(work.code); setAttempt(null); setChecked(false); setSaved(false); };

  // 選択肢のクイズは R なしでも答えられる。answerFrom は R の準備ができているときだけ評価し、それ以外は null ですぐ完了にする
  const chooseOk = async (ok: boolean) => {
    if (!ok) return;
    const answer = isPrepared(work) ? await evalAnswer(work).catch(() => null) : null;
    onDoneRef.current(answer);
  };

  const v = attempt?.verdict;
  const images = attempt?.run?.images ?? [];

  return (
    <section className="rstep explore" aria-label="R のコードを実行する">
      <RuntimeStatus onRetry={restart} />
      {prep && <p className="explore-note" role="status">{prep}</p>}
      {prepError && !prep && v?.kind !== 'error' && <p className="feedback feedback-error" role="alert">{prepError}</p>}
      {quiz?.kind === 'edit' && (
        <div className="rstep-quiz">
          <strong>クイズ</strong>
          <Markdown source={quiz.question} />
        </div>
      )}
      <CodeEditor value={code} onChange={setCode} onRun={() => { if (!busy) exec('run'); }} ariaLabel="R のコード" minLines={6} />
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => exec('run')}>実行</button>
        {quiz?.kind === 'edit' && (
          <button type="button" className="btn" disabled={busy} onClick={() => exec('check')}>答え合わせ</button>
        )}
        <button type="button" className="btn btn-quiet" onClick={reset}>最初のコードに戻す</button>
        <button type="button" className="btn btn-quiet" onClick={restart}>R を再起動</button>
      </div>
      <p className="explore-note">固まって終わらないときは「R を再起動」を押してください。書いたコードは消えません。</p>

      {v?.kind === 'error' && (
        <div className="feedback feedback-error" role="alert">
          <strong>エラーが出ました。</strong>
          {v.ja ?? 'R がエラーを出しました。下の原文を手がかりに、直前に変えたところを見直しましょう。'}
          <div className="raw-error">R のメッセージ：<code>{v.message}</code></div>
        </div>
      )}
      {checked && v?.kind === 'fail' && (
        <div className="feedback feedback-fail" role="status"><strong>違います。</strong>{v.message}</div>
      )}
      {checked && v?.kind === 'pass' && (
        <div className="feedback feedback-pass" role="status"><strong>正解です。</strong>正解のコードと同じ結果になりました。</div>
      )}

      <OutputPane run={attempt?.run} />
      {work.saveFigure && onFigure && images.length > 0 && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => { setSaved(onFigure(toPng(images[images.length - 1])) !== false); }}>図を保存</button>
          {saved && <span role="status" className="explore-note">図を保存しました。</span>}
        </div>
      )}

      {quiz?.kind === 'edit' && quiz.hints.length > 0 && (
        <div className="hints">
          {quiz.hints.slice(0, hints).map((h, i) => (
            <div key={i} className="hint">
              <span className="hint-label">ヒント{i + 1}</span>
              <Markdown source={h} inline />
            </div>
          ))}
          {hints < quiz.hints.length && (
            <button type="button" className="btn btn-quiet" onClick={() => setHints(hints + 1)}>ヒント{hints + 1}を見る</button>
          )}
        </div>
      )}
      {quiz?.kind === 'choice' && (
        <div className="rstep-quiz">
          <strong>クイズ</strong>
          <Markdown source={quiz.question} />
          <QuizInput options={quiz.options} onSave={(r) => chooseOk(r.ok)} />
        </div>
      )}
    </section>
  );
}
