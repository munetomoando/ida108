import { useState } from 'react';
import type { Predict as PredictT } from '../content/types';
import Markdown from './Markdown';

/** 予想の答えは、数なら数値、選択肢なら選んだ番号。決めたら変えない（結果を見てから直せないように） */
export default function Predict({ p, saved, onSave }: { p: PredictT; saved: unknown; onSave: (v: number) => void }) {
  const locked = saved !== undefined;
  const [text, setText] = useState(typeof saved === 'number' ? String(saved) : '');
  const [sel, setSel] = useState<number | null>(typeof saved === 'number' ? saved : null);
  const n = Number(text);
  const numOk = p.type === 'number' && text.trim() !== '' && Number.isFinite(n) && n >= p.min && n <= p.max;

  return (
    <div className={`exercise decide ${locked ? 'is-answered' : ''}`}>
      <div className="exercise-head">
        <h3 className="decide-prompt"><Markdown source={p.prompt} inline /></h3>
        {locked && <span className="done-mark decide-mark">予想済み</span>}
      </div>
      {p.type === 'number' ? (
        <div className="num-row">
          <label className="num-input">
            <span className="sr-only">予想する数</span>
            <input type="number" inputMode="decimal" value={text} min={p.min} max={p.max} disabled={locked} onChange={(e) => setText(e.target.value)} />
          </label>
          {p.unit && <span>{p.unit}</span>}
          {!locked && <span className="muted">（{p.min.toLocaleString('ja-JP')}〜{p.max.toLocaleString('ja-JP')} の範囲）</span>}
        </div>
      ) : (
        <div className="choice">
          <fieldset disabled={locked}>
            <legend className="sr-only">選択肢</legend>
            {p.options.map((o, i) => (
              <label key={i} className={`choice-item ${sel === i ? 'is-selected' : ''}`}>
                <input type="radio" checked={sel === i} onChange={() => setSel(i)} />
                <Markdown source={o} inline />
              </label>
            ))}
          </fieldset>
        </div>
      )}
      {!locked && (
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={p.type === 'number' ? !numOk : sel === null}
            onClick={() => onSave(p.type === 'number' ? n : (sel as number))}
          >
            予想を決める
          </button>
        </div>
      )}
    </div>
  );
}
