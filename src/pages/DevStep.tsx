import { Link, useParams } from 'react-router-dom';
import type { Step } from '../content/types';
import { StepView } from './Step';

// 開発用：tests/fixtures/steps の見本ステップを、本番と同じステップ画面で出す（#/dev/step/explore・#/dev/step/r）
const fixtures = import.meta.glob<{ default: Step }>('../../tests/fixtures/steps/*.json', { eager: true });

export default function DevStep() {
  const { fixture = '' } = useParams();
  const m = fixtures[`../../tests/fixtures/steps/${fixture}.json`];
  if (!m) return <div className="page"><p>見本 {fixture} はありません。</p><Link to="/">目次へ</Link></div>;
  return <StepView id={m.default.id} step={m.default} />;
}
