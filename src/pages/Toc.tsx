import { Link } from 'react-router-dom';
import { allSteps, availableIds, TOTAL_STEPS, weeks } from '../content/loader';
import { doneCount, useProgress } from '../store/progress';
import WeekMap from '../components/WeekMap';

export default function Toc() {
  const progress = useProgress();
  const done = doneCount(progress);
  const next = allSteps.find((s) => availableIds.has(s.id) && !progress.steps[s.id]?.done);

  return (
    <div className="page toc">
      <section className="hero">
        <div className="hero-text">
          <p className="sticker">ゼミと自習のための教材</p>
          <h1>データ分析入門 <span className="hl">108ステップ</span></h1>
          <p className="lead">
            コンビニ Open24H の各部署から届く依頼に、データで答える練習です。先に予想を立て、手を動かして確かめ、分かったことに名前を付けます。
          </p>
          <ol className="how" aria-label="1ステップの進め方">
            <li><span className="how-no">1</span>依頼を読んで予想する</li>
            <li><span className="how-no">2</span>操作して結果を見る</li>
            <li><span className="how-no">3</span>確認問題に正解で完了</li>
          </ol>
          <p className="meta">1ステップ約10分。進捗はこのブラウザに保存されます（ログイン不要）。</p>
          <div className="hero-actions">
            {next && (
              <Link className="btn btn-primary btn-lg" to={`/step/${next.id}`}>
                {done === 0 ? 'ステップ1から始める' : `続きから（ステップ${Number(next.id)}）`}
              </Link>
            )}
            <span className="overall">完了 <strong>{done}</strong> / {TOTAL_STEPS}</span>
          </div>
        </div>
      </section>

      <section className="stage" aria-label="14回の目次">
        <div className="parts">
          {weeks.map((w) => {
            const ready = w.steps.filter((s) => availableIds.has(s.id)).length;
            const wdone = w.steps.filter((s) => progress.steps[s.id]?.done).length;
            return (
              <article key={w.id} className={`part-card ${ready === 0 ? 'is-pending' : ''}`}>
                <h3><span className="part-no">第{w.id}回</span> {w.issue}</h3>
                <p className="part-meta">{w.dept}{w.partner ? `・${w.partner}` : ''}</p>
                {w.steps.length > 0 && <WeekMap week={w} progress={progress} isReady={(id) => availableIds.has(id)} />}
                <p className="part-meta">{ready === 0 ? '準備中' : `完了 ${wdone} / ${w.steps.length}`}</p>
                <ul className="step-list">
                  {w.steps.map((s) => (
                    <li key={s.id} className={progress.steps[s.id]?.done ? 'is-done' : ''}>
                      {availableIds.has(s.id) ? (
                        <Link to={`/step/${s.id}`}><span className="sno">{Number(s.id)}</span>{s.title}{progress.steps[s.id]?.done && <span className="sr-only">（完了）</span>}</Link>
                      ) : (
                        <span className="is-pending"><span className="sno">{Number(s.id)}</span>{s.title}（準備中）</span>
                      )}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
