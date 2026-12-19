// 全ステップの依頼の下に出す、架空の会社であることの表示
export const FICTION_TEXT = 'Open24H と取引先・競合は架空の会社で、売上などの社内のデータは教材用に作ったものです。';

export default function FictionNote() {
  return <p className="fiction-note">{FICTION_TEXT}</p>;
}
