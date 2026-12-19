import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { allSteps, availableIds, TOTAL_STEPS, weeks } from '../content/loader';
import { doneCount, exportJson, importJson, useProgress } from '../store/progress';

export default function Progress() {
  const p = useProgress();
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ida108-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const upload = async (f: File) => {
    try {
      const saved = importJson(await f.text());
      setMsg(saved ? '進捗を読み込み、この端末の記録と合わせました。' : '進捗を読み込みましたが、この端末に保存できませんでした。保存した図を消すか、進捗を書き出してください。');
    } catch (e) {
      setMsg(`読み込めませんでした。${(e as Error).message}。この端末の記録はそのままです。`);
    }
  };

  return (
    <div className="page progress-page">
      <h1>進捗</h1>
      <p className="lead">完了 <strong>{doneCount(p)}</strong> / {TOTAL_STEPS} ステップ</p>

      <section>
        <h2>回ごとの進み具合</h2>
        <div className="stage-progress">
          {weeks.map((w) => {
            const total = w.steps.length;
            const done = w.steps.filter((s) => p.steps[s.id]?.done).length;
            const ready = w.steps.some((s) => availableIds.has(s.id));
            return (
              <div key={w.id} className="sp-row">
                <span className="sp-label">第{w.id}回 {w.issue}</span>
                <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={`第${w.id}回の進捗`}>
                  <div className="bar-fill" style={{ width: `${total ? (100 * done) / total : 0}%` }} />
                </div>
                <span className="sp-num">{done} / {total}</span>
                <span className="sp-hint">{ready ? '' : '準備中'}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2>別の端末に移す</h2>
        <p>進捗はこのブラウザにだけ保存されています。書き出したファイルを別の端末で読み込むと、続きから学べます。</p>
        <p>書き出すのは進捗だけです。保存した図は「<Link to="/proposal">提案1枚</Link>」の画面で持ち寄りファイルとして書き出すと、別の端末へ移せます。</p>
        <div className="actions">
          <button type="button" className="btn" onClick={download}>進捗を書き出す（JSON）</button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>進捗を読み込む</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            // 同じファイルを続けて選んでも読み込めるように、選択を空に戻す
            e.target.value = '';
            if (f) upload(f);
          }} />
        </div>
        {msg && <p className="note" role="status">{msg}</p>}
      </section>

      <section>
        <h2>完了したステップ</h2>
        <ul className="done-list">
          {allSteps
            .filter((s) => p.steps[s.id]?.done)
            .map((s) => (
              <li key={s.id}>
                <Link to={`/step/${s.id}`}>{Number(s.id)}. {s.title}</Link>
                <span className="muted">{p.steps[s.id]?.doneAt?.slice(0, 10)}</span>
              </li>
            ))}
        </ul>
        {doneCount(p) === 0 && <p className="muted">まだ完了したステップはありません。</p>}
      </section>
    </div>
  );
}
