import { useState } from 'react';
import Markdown from './Markdown';

// タスク2で src/content/types.ts ができるまでの、この部品だけで使う型
export type QuizOption = { text: string; correct?: boolean; why: string };
export type CheckQuestion = { question: string; options: QuizOption[] };

/** 理由つきの4択。間違えても理由を読んで選び直せる */
export function QuizInput({ options, onSave }: { options: QuizOption[]; onSave: (v: { value: number; ok: boolean }) => void }) {
  const [sel, setSel] = useState<number | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  return (
    <div className="choice">
      <fieldset>
        <legend className="sr-only">選択肢</legend>
        {options.map((o, i) => (
          <label key={i} className={`choice-item ${sel === i ? 'is-selected' : ''}`}>
            <input type="radio" checked={sel === i} onChange={() => { setSel(i); setShown(null); }} />
            <Markdown source={o.text} inline />
          </label>
        ))}
      </fieldset>
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={sel === null} onClick={() => { if (sel === null) return; setShown(sel); onSave({ value: sel, ok: Boolean(options[sel].correct) }); }}>
          答え合わせ
        </button>
      </div>
      {shown !== null && (
        <div className={`feedback ${options[shown].correct ? 'feedback-pass' : 'feedback-fail'}`} role="status">
          <strong>{options[shown].correct ? '正解です。' : '違います。'}</strong>
          <Markdown source={options[shown].why} inline />
        </div>
      )}
    </div>
  );
}

/** 確認問題。全問正解でステップ完了 */
export default function CheckQuiz({ check, saved, onResult }: { check: CheckQuestion[]; saved: Record<string, { ok: boolean }>; onResult: (i: number, ok: boolean) => void }) {
  return (
    <div>
      {check.map((q, i) => (
        <div key={i} className={`exercise ${saved[String(i)]?.ok ? 'is-passed' : ''}`}>
          <div className="exercise-head">
            <h3>確認 {i + 1}</h3>
            {saved[String(i)]?.ok && <span className="done-mark">✓ 正解済み</span>}
          </div>
          <div className="check-q"><Markdown source={q.question} /></div>
          <QuizInput options={q.options} onSave={(v) => onResult(i, v.ok)} />
        </div>
      ))}
    </div>
  );
}
