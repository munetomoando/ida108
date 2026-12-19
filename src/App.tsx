import { lazy, Suspense } from 'react';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import Toc from './pages/Toc';
import Step from './pages/Step';
import Progress from './pages/Progress';
import Cards from './pages/Cards';
import Proposal from './pages/Proposal';
import { TOTAL_STEPS } from './content/loader';
import { doneCount, useProgress, useSaveFailed } from './store/progress';

// 開発用の見本ページ。公開用のビルドには入らない
// VITE_IDA108_DEV_PAGES=1 を付けたビルドにも入れる（GitHub Pages と同じ静的配信で E2E を確かめるため。公開用のビルドには付けない）
const devPages = import.meta.env.DEV || import.meta.env.VITE_IDA108_DEV_PAGES === '1';
const DevExplore = devPages ? lazy(() => import('./pages/DevExplore')) : null;
const DevR = devPages ? lazy(() => import('./pages/DevR')) : null;
const DevStep = devPages ? lazy(() => import('./pages/DevStep')) : null;

// GitHub Pages ではサーバー側の書き換えができないため、ハッシュ方式のルーティングを使う（#/step/011）
export default function App() {
  const p = useProgress();
  const saveFailed = useSaveFailed();
  return (
    <HashRouter>
      <a className="skip-link" href="#main">本文へ移動</a>
      <header className="site-header no-print">
        <NavLink to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">D</span>
          <span>データ分析入門 108ステップ</span>
        </NavLink>
        <nav className="site-nav" aria-label="サイト">
          <NavLink to="/" end>目次</NavLink>
          <NavLink to="/progress">進捗 {doneCount(p)}/{TOTAL_STEPS}</NavLink>
          <NavLink to="/cards">分析カード</NavLink>
          <NavLink to="/proposal">提案1枚</NavLink>
        </nav>
      </header>
      {saveFailed && (
        <p className="feedback feedback-error save-failed no-print" role="alert">
          進捗を保存できませんでした。保存した図を消すか、進捗を書き出してください。
          <NavLink to="/cards">保存した図</NavLink> ・ <NavLink to="/progress">進捗を書き出す</NavLink>
        </p>
      )}
      <main id="main">
        <Routes>
          <Route path="/" element={<Toc />} />
          <Route path="/step/:id" element={<Step />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/cards" element={<Cards />} />
          <Route path="/proposal" element={<Proposal />} />
          {DevExplore && <Route path="/dev/explore" element={<Suspense fallback={null}><DevExplore /></Suspense>} />}
          {DevR && <Route path="/dev/r" element={<Suspense fallback={null}><DevR /></Suspense>} />}
          {DevStep && <Route path="/dev/step/:fixture" element={<Suspense fallback={null}><DevStep /></Suspense>} />}
          <Route path="*" element={<Toc />} />
        </Routes>
      </main>
      <footer className="site-footer no-print">
        <p>著者：安藤至大（日本大学経済学部）・ 本文は CC BY 4.0、コードは MIT ライセンス</p>
      </footer>
    </HashRouter>
  );
}
