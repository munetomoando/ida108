import { Link } from 'react-router-dom';
import type { Progress } from '../store/progress';

// タスク2で src/content/types.ts ができるまでの、この部品だけで使う型
export type WeekMapStep = { id: string; title: string };
export type WeekMapWeek = { id: number; steps: WeekMapStep[] };

/** 1回分の8ステップを、完了状況つきで並べる。isReady で教材のあるステップだけをリンクにする */
export default function WeekMap({ week, progress, current, isReady = () => true }: { week: WeekMapWeek; progress: Progress; current?: string; isReady?: (id: string) => boolean }) {
  return (
    <ol className="part-map" aria-label={`第${week.id}回のステップ`}>
      {week.steps.map((s, i) => {
        const done = progress.steps[s.id]?.done;
        const ready = isReady(s.id);
        const cls = ['pm-step', done && 'is-done', !ready && 'is-pending', s.id === current && 'is-current'].filter(Boolean).join(' ');
        const label = `${Number(s.id)}. ${s.title}${done ? '（完了）' : ready ? '' : '（準備中）'}`;
        return (
          <li key={s.id} className={cls}>
            {ready ? (
              <Link to={`/step/${s.id}`} title={label} aria-label={label} aria-current={s.id === current ? 'step' : undefined}>{i + 1}</Link>
            ) : (
              <span title={label} aria-label={label}>{i + 1}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
