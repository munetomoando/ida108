// 結果の段に出す値の書き方（Step.tsx と E2E の共通の手順 tests/e2e/walk.ts の両方で使う）
export const fmt = (a: unknown) => (typeof a === 'number' ? a.toLocaleString('ja-JP') : String(a));
