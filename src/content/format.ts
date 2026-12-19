// 結果の段に出す値の書き方（Step.tsx と E2E の共通の手順 tests/e2e/walk.ts の両方で使う）
export const fmt = (a: unknown) => (typeof a === 'number' ? a.toLocaleString('ja-JP') : String(a));

/** 表のセルの数値の書き方。整数はけた区切りだけ。小数はけた区切りを入れて小数第1位にそろえる。
 *  ただし絶対値が1未満の小数（割合など）は、0.0 にならないよう有効数字3けたで書く */
export const fmtCell = (v: number) =>
  Number.isInteger(v) ? v.toLocaleString('ja-JP')
    : Math.abs(v) >= 1 ? v.toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : String(Number(v.toPrecision(3)));
