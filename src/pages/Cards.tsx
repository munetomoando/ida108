import { useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { weeks } from '../content/loader';
import { useProgress } from '../store/progress';
import { deleteFigure, listFigures, subscribeFigures } from '../store/figures';
import type { Figure } from '../store/figures';
import { isSharedFigure } from '../store/share';

// listFigures は呼ぶたびに新しい配列を返すので、保存内容が変わったときだけ取り直す
let cache: { list: Figure[] } | null = null;
const getSnapshot = () => (cache ??= { list: listFigures() });
const subscribe = (l: () => void) => subscribeFigures(() => { cache = null; l(); });

const src = (f: Figure) => (f.kind === 'svg' ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f.data)}` : f.data);

/** 各回の分析カード（各回の最後のステップを完了すると手に入る）と、保存した図 */
export default function Cards() {
  const p = useProgress();
  const figures = useSyncExternalStore(subscribe, getSnapshot, getSnapshot).list;
  /** 「この図を消す」を押した図。画面の中で確かめてから消す */
  const [confirming, setConfirming] = useState<string | null>(null);
  const got = weeks.filter((w) => w.steps.length > 0 && p.steps[w.steps[w.steps.length - 1].id]?.done);

  return (
    <div className="page cards-page">
      <h1>分析カード</h1>
      <p className="lead no-print">
        各回の最後のステップを完了すると、その回の考え方を一文にまとめた分析カードが手に入ります。集めたカード：{got.length} / {weeks.length}
      </p>
      <div className="actions no-print">
        <button type="button" className="btn" onClick={() => window.print()} disabled={got.length === 0}>印刷する</button>
      </div>
      <div className="rule-grid">
        {weeks.map((w) => {
          const last = w.steps[w.steps.length - 1];
          return last && p.steps[last.id]?.done ? (
            <div key={w.id} className="rule-card">
              <p className="rule-kicker">分析カード {w.id}</p>
              <p className="rule-week">第{w.id}回 {w.issue}</p>
              <p className="rule-text">{w.card}</p>
            </div>
          ) : (
            <div key={w.id} className="rule-card is-locked no-print">
              <p className="rule-kicker">分析カード {w.id}</p>
              <p className="rule-week">第{w.id}回 {w.issue}</p>
              <p className="muted">
                まだ手に入れていません。{last ? <><Link to={`/step/${last.id}`}>ステップ{Number(last.id)}</Link>を完了すると手に入ります。</> : '準備中です。'}
              </p>
            </div>
          );
        })}
      </div>

      <section>
        <h2>保存した図</h2>
        {figures.length === 0 && <p className="muted">まだ保存した図はありません。ステップの「図を保存」で、ここに残せます。</p>}
        <ul className="figure-list">
          {figures.map((f) => (
            <li key={f.id} className="figure-item">
              <img src={src(f)} alt={f.title} />
              <div className="figure-meta">
                <strong>{f.title}</strong>
                {isSharedFigure(f.id) && <span className="tag tag-local">持ち寄り</span>}
                <span className="muted">{f.savedAt.slice(0, 10)}</span>
                {confirming === f.id ? (
                  <span className="figure-confirm" role="group" aria-label="図を消すかの確認">
                    <span>この図を消しますか。消すと元に戻せません。</span>
                    <button type="button" className="btn" onClick={() => { deleteFigure(f.id); setConfirming(null); }}>消す</button>
                    <button type="button" className="btn btn-quiet" onClick={() => setConfirming(null)}>やめる</button>
                  </span>
                ) : (
                  <button type="button" className="btn btn-quiet" onClick={() => setConfirming(f.id)}>この図を消す</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
