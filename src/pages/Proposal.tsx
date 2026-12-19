import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { weeks } from '../content/loader';
import { useProgress } from '../store/progress';
import { listFigures, subscribeFigures } from '../store/figures';
import type { Figure } from '../store/figures';
import {
  clearSharedCards, exportShare, importShare, isSharedFigure, listSharedCards, loadProposal, saveProposal, subscribeShared,
} from '../store/share';
import type { Proposal as ProposalData } from '../store/share';
import '../print.css';

// 提案1枚（第13回で練習し、第14回でグループごとに書く）。欄は上から「結論 → 根拠の図1枚 → 数字 → 打ち手 → 注意点」。
// 氏名の欄は作らない（印刷した紙に手で書く）。下書きは localStorage（ida108.proposal.v1）にだけ置く。
// 画面の下に、印刷と同じ幅（A4 縦の余白の内側）の見本を出し、各欄の高さの合計が1ページの高さを超えたら注意を出す

/** A4 縦（297mm）から上下の余白 12mm ずつを引いた、1ページに書ける高さ。print.css の @page と合わせる */
const PAGE_MM = 297 - 12 * 2;
const PX_PER_MM = 96 / 25.4;
export const OVERFLOW_MESSAGE = 'A4 1枚に収まりません。文を短くしてください';

let figCache: { list: Figure[] } | null = null;
const figSnap = () => (figCache ??= { list: listFigures() });
const figSub = (l: () => void) => subscribeFigures(() => { figCache = null; l(); });
let sharedCache: { list: { week: number; text: string }[] } | null = null;
const sharedSnap = () => (sharedCache ??= { list: listSharedCards() });
const sharedSub = (l: () => void) => subscribeShared(() => { sharedCache = null; figCache = null; l(); });

const src = (f: Figure) => (f.kind === 'svg' ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f.data)}` : f.data);
const when = (f: Figure) => f.savedAt.slice(0, 16).replace('T', ' ');

type TextKey = 'conclusion' | 'numbers' | 'actions' | 'cautions';
const FIELDS: { key: TextKey | 'figure'; no: number; label: string; hint: string }[] = [
  { key: 'conclusion', no: 1, label: '結論', hint: '何をするか（しないか）を一文で書きます。' },
  { key: 'figure', no: 2, label: '根拠の図', hint: '保存した図から1枚選びます。図の題が結論を支えているかを確かめます。' },
  { key: 'numbers', no: 3, label: '数字', hint: '単位・期間・幅・出どころ（データのファイル名）を書きます。' },
  { key: 'actions', no: 4, label: '打ち手', hint: '結論を実行する中身を書きます。結論と同じことを言っているかを確かめます。' },
  { key: 'cautions', no: 5, label: '注意点', hint: 'このデータからは言えないことと、それを確かめる方法を書きます。' },
];

export default function Proposal() {
  const p = useProgress();
  const figures = useSyncExternalStore(figSub, figSnap, figSnap).list;
  const sharedCards = useSyncExternalStore(sharedSub, sharedSnap, sharedSnap).list;
  const [prop, setProp] = useState<ProposalData>(loadProposal);
  const [saveError, setSaveError] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  const ownCards = weeks.filter((w) => w.steps.length > 0 && p.steps[w.steps[w.steps.length - 1].id]?.done);
  const [pickCards, setPickCards] = useState<Set<number> | null>(null);
  const [pickFigs, setPickFigs] = useState<Set<string> | null>(null);
  // 書き出しの既定：自分のカードと自分の図はすべて選んでおく（持ち寄りの図は選ばない）
  const cardsChosen = pickCards ?? new Set(ownCards.map((w) => w.id));
  const figsChosen = pickFigs ?? new Set(figures.filter((f) => !isSharedFigure(f.id)).map((f) => f.id));
  const toggle = <T,>(set: Set<T>, v: T, put: (s: Set<T>) => void) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v); else n.add(v);
    put(n);
  };

  const update = (patch: Partial<ProposalData>) => {
    const next = { ...prop, ...patch };
    setProp(next);
    setSaveError(!saveProposal(next));
  };

  const chosen = figures.find((f) => f.id === prop.figureId) ?? null;

  // 各欄の高さの合計で、A4 1枚に収まるかを判断する（見本は印刷と同じ幅・同じ書体で並べてある）
  const measure = useCallback(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    let total = 0;
    for (const el of Array.from(sheet.querySelectorAll<HTMLElement>('.ps-block'))) {
      const cs = getComputedStyle(el);
      total += el.getBoundingClientRect().height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
    }
    setOverflow(total > PAGE_MM * PX_PER_MM);
  }, []);
  useLayoutEffect(measure, [measure, prop, chosen]);
  useEffect(() => {
    const sheet = sheetRef.current;
    window.addEventListener('beforeprint', measure);
    const ro = typeof ResizeObserver === 'undefined' || !sheet ? null : new ResizeObserver(() => measure());
    if (ro && sheet) {
      ro.observe(sheet);
      sheet.querySelectorAll('.ps-block').forEach((el) => ro.observe(el));
    }
    // Web フォントが読み込まれると文字の幅が変わるので、読み込み後に測り直す
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) measure(); });
    return () => { alive = false; window.removeEventListener('beforeprint', measure); ro?.disconnect(); };
  }, [measure]);

  const download = () => {
    const blob = new Blob([exportShare([...cardsChosen], [...figsChosen])], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ida108-share-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const upload = async (f: File) => {
    const r = importShare(await f.text());
    setImportMsg(r.ok
      ? { ok: true, text: (r.added > 0 ? `持ち寄りファイルを読み込みました。カードと図を合わせて${r.added}件足しました。` : '持ち寄りファイルを読み込みました。新しいカードと図はありませんでした（すでに読み込み済みです）。')
          + (r.skipped ? `同じ識別子の図があったため、${r.skipped}枚は足しませんでした。` : '') }
      : { ok: false, text: r.message });
    if (fileRef.current) fileRef.current.value = '';
  };

  const text = (k: TextKey) => prop[k];
  const exportCount = [...cardsChosen].filter((w) => ownCards.some((c) => c.id === w)).length + figures.filter((f) => figsChosen.has(f.id)).length;

  return (
    <div className="page proposal-page">
      <div className="no-print">
        <h1>提案1枚</h1>
        <p className="lead">
          経営会議に出す提案を、1枚にまとめます。上から「結論 → 根拠の図 → 数字 → 打ち手 → 注意点」の順に書き、ブラウザの印刷で A4 1枚にします（印刷の画面で PDF にも保存できます）。
        </p>
        <p className="note">
          入力した内容は、このブラウザにだけ保存されます。氏名はアプリに入力せず、印刷した紙に手で書いてください。
        </p>

        <section className="pr-section">
          <h2>材料：分析カードと図</h2>
          <h3>自分のカード</h3>
          {ownCards.length === 0 ? (
            <p className="muted">まだ分析カードはありません。各回の最後のステップを完了すると手に入ります。</p>
          ) : (
            <ul className="pr-cards">
              {ownCards.map((w) => (
                <li key={w.id} className="pr-card"><span className="pr-card-week">第{w.id}回</span>{w.card}</li>
              ))}
            </ul>
          )}
          <h3>持ち寄りのカード</h3>
          {sharedCards.length === 0 ? (
            <p className="muted">グループの人の持ち寄りファイルを読み込むと、ここに並びます。</p>
          ) : (
            <>
              <ul className="pr-cards">
                {sharedCards.map((c) => (
                  <li key={`${c.week}-${c.text}`} className="pr-card is-shared">
                    <span className="tag tag-local">持ち寄り</span><span className="pr-card-week">第{c.week}回</span>{c.text}
                  </li>
                ))}
              </ul>
              <div className="actions"><button type="button" className="btn btn-quiet" onClick={clearSharedCards}>持ち寄りのカードを消す</button></div>
            </>
          )}
        </section>

        <section className="pr-section">
          <h2>グループで持ち寄る</h2>
          <p>
            提案に使いたいカードと図を選んで「持ち寄りファイル」に書き出し、グループの代表の人に渡します。代表の人は、受け取ったファイルをこの画面で読み込みます。読み込んでも、自分の進捗は変わりません。
          </p>
          <fieldset className="pr-pick">
            <legend>書き出すもの</legend>
            {ownCards.length === 0 && figures.length === 0 && <p className="muted">書き出せるカードと図がまだありません。</p>}
            {ownCards.map((w) => (
              <label key={w.id} className="pr-check">
                <input type="checkbox" checked={cardsChosen.has(w.id)} onChange={() => toggle(cardsChosen, w.id, setPickCards)} />
                第{w.id}回のカード
              </label>
            ))}
            {figures.map((f) => (
              <label key={f.id} className="pr-check">
                <input type="checkbox" checked={figsChosen.has(f.id)} onChange={() => toggle(figsChosen, f.id, setPickFigs)} />
                図：{f.title}（{when(f)}）{isSharedFigure(f.id) && <span className="tag tag-local">持ち寄り</span>}
              </label>
            ))}
          </fieldset>
          <div className="actions">
            <button type="button" className="btn" onClick={download} disabled={exportCount === 0}>持ち寄りファイルを書き出す</button>
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>持ち寄りファイルを読み込む</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="持ち寄りファイル" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </div>
          {importMsg && <p className={importMsg.ok ? 'note' : 'note note-error'} role="status">{importMsg.text}</p>}
        </section>

        <section className="pr-section">
          <h2>提案を書く</h2>
          <div className="pr-form">
            <label className="pr-field">
              <span className="pr-label">グループ名</span>
              <input type="text" value={prop.group} onChange={(e) => update({ group: e.target.value })} />
            </label>
            <label className="pr-field">
              <span className="pr-label">役割</span>
              <span className="pr-hint">だれが、どの欄を担当したかを書きます（例：結論の担当、根拠の図の担当）。氏名は印刷した紙に書きます。</span>
              <textarea rows={2} value={prop.roles} onChange={(e) => update({ roles: e.target.value })} />
            </label>
            {FIELDS.map((f) => f.key === 'figure' ? (
              <fieldset key="figure" className="pr-field pr-figures">
                <legend className="pr-label">{f.no}. {f.label}</legend>
                <span className="pr-hint">{f.hint}</span>
                {figures.length === 0 ? (
                  <p className="muted">まだ保存した図はありません。ステップの「図を保存」で保存するか、持ち寄りファイルを読み込みます。</p>
                ) : (
                  <div className="pr-figure-grid">
                    {figures.map((g) => (
                      <label key={g.id} className={`pr-figure${prop.figureId === g.id ? ' is-selected' : ''}`}>
                        <input type="radio" name="proposal-figure" checked={prop.figureId === g.id} onChange={() => update({ figureId: g.id })} />
                        <img src={src(g)} alt="" />
                        <span>{g.title}{isSharedFigure(g.id) && <span className="tag tag-local">持ち寄り</span>}</span>
                        <span className="muted">{when(g)}</span>
                      </label>
                    ))}
                  </div>
                )}
                {prop.figureId && !chosen && <p className="note note-error">選んでいた図が見つかりません。消されたようです。別の図を選んでください。</p>}
                {prop.figureId && <div className="actions"><button type="button" className="btn btn-quiet" onClick={() => update({ figureId: null })}>図を選ばない</button></div>}
              </fieldset>
            ) : (
              <label key={f.key} className="pr-field">
                <span className="pr-label">{f.no}. {f.label}</span>
                <span className="pr-hint">{f.hint}</span>
                <textarea rows={3} value={text(f.key as TextKey)} onChange={(e) => update({ [f.key]: e.target.value } as Partial<ProposalData>)} />
              </label>
            ))}
          </div>
          {saveError && <p className="note note-error" role="alert">提案を保存できませんでした。保存先がいっぱいです。カードの一覧で古い図を消してください。入力した内容は、この画面を閉じるまで残ります。</p>}
        </section>

        <section className="pr-section">
          <h2>印刷する</h2>
          {overflow && <p className="feedback feedback-fail pr-overflow" role="alert"><strong>{OVERFLOW_MESSAGE}</strong></p>}
          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>印刷する</button>
          </div>
          <p className="muted">印刷の画面で「PDF に保存」を選ぶと、PDF にできます。下は印刷の見本（A4 縦）です。</p>
        </section>
      </div>

      <div className="pr-preview">
        <article ref={sheetRef} className="proposal-sheet" aria-label="印刷される提案1枚">
          <header className="ps-block ps-head">
            <p className="ps-title">提案</p>
            <dl className="ps-meta">
              <dt>グループ名</dt><dd>{prop.group}</dd>
              <dt>役割</dt><dd className="ps-text">{prop.roles}</dd>
            </dl>
          </header>
          {FIELDS.map((f) => (
            <section key={f.key} className="ps-block ps-field">
              <h2 className="ps-label">{f.no}. {f.label}</h2>
              {f.key === 'figure' ? (
                chosen ? (
                  <figure className="ps-figure">
                    <img src={src(chosen)} alt={chosen.title} onLoad={measure} />
                    <figcaption>{chosen.title}</figcaption>
                  </figure>
                ) : <p className="ps-text ps-empty" />
              ) : (
                <p className={`ps-text${text(f.key as TextKey) ? '' : ' ps-empty'}`}>{text(f.key as TextKey)}</p>
              )}
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
