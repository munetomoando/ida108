import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import RStep from '../components/RStep';
import type { RWork } from '../content/types';

// 開発用の見本（npm run dev のときだけ使える）。第8回の R のステップができるまで、E2E はこれで確かめる
export const FIXTURE: RWork = {
  type: 'r',
  data: ['daily_sales.csv'],
  setup: 'suppressPackageStartupMessages({\n  library(dplyr)\n  library(ggplot2)\n})',
  code: [
    'sales <- read.csv("data/daily_sales.csv")',
    'by_cat <- sales |>',
    '  group_by(category) |>',
    '  summarise(total = sum(sales_yen)) |>',
    '  arrange(desc(total))',
    'by_cat',
    'ggplot(by_cat, aes(x = category, y = total)) +',
    '  geom_col()',
  ].join('\n'),
  quiz: {
    kind: 'edit',
    question: '合計する列を、売上（`sales_yen`）から客数（`customers`）に変えて「答え合わせ」を押してください。',
    solution: [
      'sales <- read.csv("data/daily_sales.csv")',
      'by_cat <- sales |>',
      '  group_by(category) |>',
      '  summarise(total = sum(customers)) |>',
      '  arrange(desc(total))',
    ].join('\n'),
    check: 'expect_df_equal(by_cat, .sol$by_cat)',
    hints: ['変えるのは `summarise()` の中の1か所です。', '`sum(sales_yen)` の列名を `customers` にします。'],
  },
  answerFrom: 'by_cat$total[1]',
  saveFigure: true,
};

/** 選択肢のクイズの見本（#/dev/r?quiz=choice） */
export const CHOICE_FIXTURE: RWork = {
  ...FIXTURE,
  quiz: {
    kind: 'choice',
    question: 'カテゴリーごとに分けているのは、コードのどの部分ですか。',
    options: [
      { text: 'group_by(category)', correct: true, why: 'group_by() で、後の集計をカテゴリーごとに行うよう指定しています。' },
      { text: 'summarise(total = sum(sales_yen))', why: 'これはグループごとの合計を計算する部分です。' },
      { text: 'arrange(desc(total))', why: 'これは並べ替えの部分です。' },
      { text: 'geom_col()', why: 'これは棒グラフを描く部分です。' },
    ],
  },
};

export default function DevR() {
  const [params] = useSearchParams();
  const work = useMemo(() => (params.get('quiz') === 'choice' ? CHOICE_FIXTURE : FIXTURE), [params]);
  const [done, setDone] = useState(false);
  return (
    <div className="step-flow">
      <h1>開発用：R のステップの部品</h1>
      {done && <p className="explore-note" data-testid="dev-done">onDone が呼ばれました。</p>}
      <RStep
        work={work}
        onDone={(a) => { (window as unknown as { __answer?: unknown }).__answer = a; setDone(true); }}
        onFigure={(png) => { (window as unknown as { __figure?: unknown }).__figure = png; }}
      />
    </div>
  );
}
