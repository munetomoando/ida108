import Explore from '../components/Explore';
import type { ExploreWork } from '../content/types';

// 開発用の見本（npm run dev のときだけ使える）。第1回のステップ001ができるまで、E2E はこれで確かめる
export const FIXTURE: ExploreWork = {
  type: 'explore',
  data: 'daily_sales.csv',
  pipeline: { arrange: [{ col: 'date' }], head: 100 },
  editable: ['arrange'],
  goal: { arrange: [{ col: 'sales_yen', desc: true }], head: 100 },
  answerFrom: { row: 0, col: 'sales_yen' },
  saveFigure: false,
};

export default function DevExplore() {
  return (
    <div className="step-flow">
      <h1>開発用：画面の操作の部品</h1>
      <p>目標：売上（sales_yen）の大きい順に並べる。</p>
      <Explore work={FIXTURE} onDone={(a) => { (window as unknown as { __answer?: unknown }).__answer = a; }} onFigure={() => {}} />
    </div>
  );
}
