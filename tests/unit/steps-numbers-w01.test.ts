import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Pipeline } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';

// 第1回（001〜008）の本文に書いた数値を、CSV から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const rows = parseCsv(readFileSync('public/data/daily_sales.csv', 'utf8'));
const items = parseCsv(readFileSync('public/data/items_daily.csv', 'utf8'));
const stores = parseCsv(readFileSync('public/data/stores.csv', 'utf8'));
const nameOf = (id: unknown) => String(stores.find((s) => s.store_id === id)?.store_name).replace('Open24H ', '');
const Y = [{ col: 'date', op: '==' as const, value: '2025-12-31' }];
const yen = (v: unknown) => Number(v).toLocaleString('ja-JP');
const all = (s: Step) => [s.request.text, s.result, s.reveal, ...s.check.flatMap((q) => [q.question, ...q.options.map((o) => o.text + o.why)])].join('\n');

describe('001 担当店の昨日の売上', () => {
  it('ステップがある', () => expect(existsSync('content/steps/001.json')).toBe(true));
  const s = load('001');
  const w = s.work as ExploreWork;
  it('昨日＝データの最終日 2025-12-31 で、新宿西口店（S01）の8分類', () => {
    const last = rows.reduce((m, r) => (String(r.date) > m ? String(r.date) : m), '');
    expect(last).toBe('2025-12-31');
    expect(runPipeline(rows, w.pipeline)).toHaveLength(8);
    expect(s.request.text).toContain('2025年12月31日');
  });
  it('売上の大きい順の1位は弁当で、その金額を本文に書いている', () => {
    const r = runPipeline(rows, w.goal as Pipeline);
    expect(r[0].category).toBe('弁当');
    expect(s.predict[0].type === 'choice' && s.predict[0].options.includes(String(r[0].category))).toBe(true);
    // 2位はおにぎり（002 の種明かしで使う）、最下位はアイス（確認2で使う）
    expect(r[1].category).toBe('おにぎり');
    expect(load('002').reveal).toContain('2位は新宿西口店ではおにぎり');
    expect(r[7].category).toBe('アイス');
    expect(s.check[1].options.find((o) => o.correct)?.why).toContain('アイス');
    expect(s.result).toContain(`${yen(r[0].sales_yen)}円`);
    expect(w.answerFrom).toEqual({ row: 0, col: 'category' });
  });
  it('客数（customers）の大きい順にすると、1位は飲料、弁当は3位', () => {
    const r = runPipeline(rows, { filter: w.pipeline.filter, arrange: [{ col: 'customers', desc: true }] });
    expect(r[0].category).toBe('飲料');
    expect(r[2].category).toBe('弁当');
    expect(s.reveal).toContain(`飲料（${r[0].customers}人）`);
    expect(s.reveal).toContain(`弁当（${r[2].customers}人）`);
  });
  it('全店・全日の行数', () => {
    expect(rows.length).toBe(116960);
    expect(s.reveal).toContain(`${yen(rows.length)}行`);
  });
});

describe('002 全店の昨日の売上を分類ごとに', () => {
  it('ステップがある', () => expect(existsSync('content/steps/002.json')).toBe(true));
  const s = load('002');
  const w = s.work as ExploreWork;
  it('最初の表は全店・全分類の合計1行', () => {
    const r = runPipeline(rows, w.pipeline);
    expect(r).toHaveLength(1);
    expect(all(s)).toContain(`${yen(r[0].total)}円`);
  });
  it('予想のヒントの金額は 001 の答え', () => {
    const r = runPipeline(rows, (load('001').work as ExploreWork).goal as Pipeline);
    expect(JSON.stringify(s.predict)).toContain(`${yen(r[0].sales_yen)}円`);
  });
  it('分類ごとに合計すると、1〜3位は弁当・飲料・おにぎりで、金額を本文に書いている', () => {
    const r = runPipeline(rows, w.goal as Pipeline);
    expect(r).toHaveLength(8);
    expect(r.slice(0, 3).map((x) => x.category)).toEqual(['弁当', '飲料', 'おにぎり']);
    expect(w.answerFrom).toEqual({ row: 0, col: 'total' });
    expect(s.result).toContain('{{answer}}');
    expect(s.result).toContain('1位は弁当');
    expect(s.result).toContain(`飲料（${yen(r[1].total)}円）`);
    expect(s.result).toContain(`おにぎり（${yen(r[2].total)}円）`);
  });
  it('20店×8分類＝160行が8行にまとまる', () => {
    const f = runPipeline(rows, { filter: w.pipeline.filter });
    expect(f).toHaveLength(160);
    expect(s.reveal).toContain('160行');
  });
});

describe('003 品目の表から新宿西口店の昨日の分', () => {
  const s = load('003');
  const w = s.work as ExploreWork;
  it('品目の表は146,200行。最初の1行目は 2024-07-24 の S17 のアイスクリーム', () => {
    expect(items).toHaveLength(146200);
    expect(s.request.text).toContain('146,200行');
    expect(s.result).toContain('146,200行');
    const r = runPipeline(items, w.pipeline);
    expect([r[0].date, r[0].store_id, r[0].item]).toEqual(['2024-07-24', 'S17', 'アイスクリーム']);
    expect(nameOf('S17')).toBe('千葉駅前店');
    expect(s.reveal).toContain(`2024年7月24日の千葉駅前店（S17）のアイスクリーム（${r[0].qty}個）`);
  });
  it('2つの条件で10行。1位はおでん（59個）、2位はホットコーヒー（57杯）', () => {
    const r = runPipeline(items, w.goal as Pipeline);
    expect(r).toHaveLength(10);
    expect(s.result).toContain('10行');
    expect(r[0].item).toBe('おでん');
    expect(s.result).toContain(`${r[0].qty}個`);
    expect(r[1].item).toBe('ホットコーヒー');
    expect(s.result).toContain(`ホットコーヒー（${r[1].qty}杯）`);
    expect(s.result).toContain(`差は${Number(r[0].qty) - Number(r[1].qty)}つ`);
    expect(w.answerFrom).toEqual({ row: 0, col: 'item' });
  });
  it('条件1つだけの行数と、確認問題の行数', () => {
    const n = (f: Pipeline['filter']) => runPipeline(items, { filter: f }).length;
    expect(s.reveal).toContain(`日付だけなら${n(Y)}行`);
    expect(s.reveal).toContain(`店だけなら${yen(n([{ col: 'store_id', op: '==', value: 'S01' }]))}行`);
    const ans = all(s);
    expect(n([...Y, { col: 'item', op: '==', value: 'おでん' }])).toBe(20);
    expect(ans).toContain('20店分（20行）');
    expect(ans).toContain(`2年分（${n([{ col: 'store_id', op: '==', value: 'S01' }, { col: 'item', op: '==', value: 'おでん' }])}行）`);
    expect(ans).toContain(`${yen(n([{ col: 'item', op: '==', value: 'おでん' }]))}行が残ります`);
    expect(n([...Y, { col: 'date', op: '==', value: '2025-12-30' }])).toBe(0);
    expect(s.check[1].options.find((o) => o.correct)?.text).toBe('0行');
  });
});

describe('004 店と品目の組の上位5件', () => {
  const s = load('004');
  const w = s.work as ExploreWork;
  it('昨日の店×品目は200行', () => {
    expect(runPipeline(items, w.pipeline)).toHaveLength(200);
    expect(s.request.text).toContain('200行');
  });
  it('上位5件の店・品目・個数を本文に書いている', () => {
    const r = runPipeline(items, w.goal as Pipeline);
    expect(r).toHaveLength(5);
    expect(r[0].item).toBe('ホットコーヒー');
    expect(s.result).toContain(`${nameOf(r[0].store_id)}（${r[0].store_id}）`);
    expect(s.result).toContain(`${r[0].qty}杯`);
    const list = r.map((x) => `${x.store_id} の${x.item}（${x.qty}）`).join('、');
    expect(s.result).toContain(list);
    expect(r.every((x) => x.item === 'ホットコーヒー' || x.item === 'おでん')).toBe(true);
    expect(r.filter((x) => x.store_id === 'S17')).toHaveLength(2);
  });
  it('並べ替えずに先頭5行だと新宿西口店の5品目', () => {
    const r = runPipeline(items, { filter: Y, head: 5 });
    expect(r.every((x) => x.store_id === 'S01')).toBe(true);
    expect(s.reveal).toContain(`新宿西口店の${r.map((x) => x.item).join('・')}`);
  });
  it('店ごとの合計でも S17 が1位（285個）', () => {
    const r = runPipeline(items, { filter: Y, group: ['store_id'], summarize: [{ col: 'qty', fn: 'sum', as: 't' }], arrange: [{ col: 't', desc: true }] });
    expect(r[0].store_id).toBe('S17');
    expect(s.reveal).toContain(`いちばん多く売れた店（${r[0].t}個）`);
  });
  it('0個の組は34件で、冷やし中華は20店すべて0個', () => {
    const z = runPipeline(items, { filter: [...Y, { col: 'qty', op: '==', value: 0 }] });
    expect(all(s)).toContain(`0個の組は${z.length}件`);
    expect(z.filter((x) => x.item === '冷やし中華')).toHaveLength(20);
    expect(all(s)).toContain(`${200 - 3}行が残り`);
  });
});

describe('005 品目ごとの全店の合計を図に', () => {
  const s = load('005');
  const w = s.work as ExploreWork;
  it('1・2位はおでんとホットコーヒーで1つ差、3位のからあげの約1.8倍、冷やし中華は0個、傘は7本', () => {
    const r = runPipeline(items, w.goal as Pipeline);
    expect(r).toHaveLength(10);
    expect(r.slice(0, 3).map((x) => x.item)).toEqual(['おでん', 'ホットコーヒー', 'からあげ']);
    expect(s.result).toContain(`おでん（${yen(r[0].total)}個）`);
    expect(s.result).toContain(`ホットコーヒー（${yen(r[1].total)}杯）`);
    expect(s.result).toContain(`からあげ（${r[2].total}個）`);
    expect((Number(r[0].total) / Number(r[2].total)).toFixed(1)).toBe('1.8');
    expect(s.result).toContain('約1.8倍');
    expect(Number(r[0].total) - Number(r[1].total)).toBe(1);
    expect(all(s)).toContain(`おでんが${yen(r[0].total)}個、ホットコーヒーが${yen(r[1].total)}杯で、差は1つ`);
    expect(r.find((x) => x.item === '冷やし中華')?.total).toBe(0);
    expect(s.reveal).toContain(`ビニール傘（${r.find((x) => x.item === 'ビニール傘')?.total}本）`);
    expect(w.goal?.chart).toEqual({ kind: 'bar', x: 'item', y: 'total' });
  });
});

describe('006 12月の全店の売上', () => {
  const s = load('006');
  const w = s.work as ExploreWork;
  const r = runPipeline(rows, w.goal as Pipeline);
  const val = (d: string) => Number(r.find((x) => x.date === d)?.total);
  it('31行で、30行目（0始まり）が大晦日。値はステップ2の1行と同じ', () => {
    expect(r).toHaveLength(31);
    expect(r[30].date).toBe('2025-12-31');
    expect(w.answerFrom).toEqual({ row: 30, col: 'total' });
    const t002 = runPipeline(rows, (load('002').work as ExploreWork).pipeline)[0].total;
    expect(r[30].total).toBe(t002);
    expect(s.request.text).toContain(`${yen(t002)}円`);
  });
  it('12月1日〜28日の幅と、29〜31日は600万円未満', () => {
    const early = r.slice(0, 28).map((x) => Number(x.total));
    expect(s.result).toContain(`${yen(Math.min(...early))}〜${yen(Math.max(...early))}円`);
    expect(Math.min(...early)).toBeGreaterThan(val('2025-12-31'));
    expect(['2025-12-29', '2025-12-30', '2025-12-31'].every((d) => val(d) < 6_000_000)).toBe(true);
    expect(s.result).toContain('6,000,000円を下回って');
  });
  it('1〜28日では、どの土日もどの平日より少ない', () => {
    const early = r.slice(0, 28);
    const wd = (d: unknown) => new Date(`${d}T00:00:00Z`).getUTCDay();
    const we = early.filter((x) => [0, 6].includes(wd(x.date))).map((x) => Number(x.total));
    const wk = early.filter((x) => ![0, 6].includes(wd(x.date))).map((x) => Number(x.total));
    expect(Math.max(...we)).toBeLessThan(Math.min(...wk));
    expect(s.reveal).toContain('どの土曜・日曜も、どの平日より少ない');
  });
  it('オフィスの4店は、大晦日が12月22〜26日の平均の半分未満', () => {
    const office = stores.filter((x) => x.area_type === 'オフィス').map((x) => String(x.store_id));
    expect(office).toHaveLength(4);
    for (const id of office) {
      const by = (f: Pipeline['filter']) => runPipeline(rows, { filter: [...f!, { col: 'store_id', op: '==', value: id }], summarize: [{ col: 'sales_yen', fn: 'sum', as: 't' }] })[0].t as number;
      const eve = by(Y);
      const base = by([{ col: 'date', op: '>=', value: '2025-12-22' }, { col: 'date', op: '<=', value: '2025-12-26' }]) / 5;
      expect(eve / base).toBeLessThan(0.5);
    }
    expect(s.reveal).toContain('オフィス街の4店では、大晦日の売上が12月22日〜26日の平日の平均の半分を下回りました');
  });
});

describe('007 1人あたりの金額', () => {
  const s = load('007');
  const w = s.work as ExploreWork;
  const r = runPipeline(rows, w.goal as Pipeline);
  const per = (c: string) => Number(r.find((x) => x.category === c)?.per_customer);
  it('依頼の数字は 001 と同じ', () => {
    const f = runPipeline(rows, { filter: w.pipeline.filter });
    const g = (c: string) => f.find((x) => x.category === c)!;
    expect(s.request.text).toContain(`弁当が1位（${yen(g('弁当').sales_yen)}円）`);
    expect(s.request.text).toContain(`飲料（${g('飲料').customers}人）`);
    expect(s.request.text).toContain(`弁当（${g('弁当').customers}人）`);
    expect(Number(g('弁当').customers) / Number(g('飲料').customers)).toBeLessThan(0.5);
    expect(s.reveal).toContain(`${g('弁当').customers}人と${g('飲料').customers}人`);
  });
  it('弁当は約686円、飲料は約227円で約3倍。2位は酒（約556円）', () => {
    expect(Math.round(per('弁当'))).toBe(686);
    expect(Math.round(per('飲料'))).toBe(227);
    expect(Math.round(per('弁当') / per('飲料'))).toBe(3);
    expect(s.result).toContain('約686円');
    expect(s.result).toContain('約227円の約3倍');
    const sorted = [...r].sort((a, b) => Number(b.per_customer) - Number(a.per_customer));
    expect(sorted[0].category).toBe('弁当');
    expect(sorted[1].category).toBe('酒');
    expect(s.result).toContain(`酒（約${Math.round(per('酒'))}円）`);
  });
  it('確認2：おにぎりと飲料', () => {
    const f = runPipeline(rows, { filter: w.pipeline.filter });
    const g = (c: string) => f.find((x) => x.category === c)!;
    const q = s.check[1].question;
    expect(q).toContain(`おにぎり（${g('おにぎり').customers}人、${yen(g('おにぎり').sales_yen)}円）`);
    expect(q).toContain(`飲料（${g('飲料').customers}人、${yen(g('飲料').sales_yen)}円）`);
    expect(s.check[1].options.find((o) => o.correct)?.text).toBe(`おにぎりは約${Math.round(per('おにぎり'))}円で、飲料の約${Math.round(per('飲料'))}円より大きい`);
  });
});

describe('008 去年の大晦日との比較', () => {
  const s = load('008');
  const w = s.work as ExploreWork;
  const tot = (p: Pipeline) => Number(runPipeline(rows, p)[0].total);
  const now = tot(w.pipeline);
  const last = tot(w.goal as Pipeline);
  it('昨日は去年の大晦日より約1.2%少ない（向きを決めつけない予想）', () => {
    expect(s.request.text).toContain(`${yen(now)}円`);
    expect(s.reveal).toContain(`（${yen(now)} − ${yen(last)}）÷ ${yen(last)}`);
    const pct = ((now - last) / last) * 100;
    expect(pct.toFixed(1)).toBe('-1.2');
    expect(s.result).toContain(`${yen(last - now)}円、約1.2%少ない`);
    expect(s.reveal).toContain('−1.2%');
    const p = s.predict[0];
    expect(p.type === 'choice' && p.options).toEqual(['5%以上多い', '多いが、差は5%未満', '少ないが、差は5%未満', '5%以上少ない']);
    expect(w.answerFrom).toEqual({ row: 0, col: 'total' });
  });
  it('去年の1月6〜10日の平日の幅と、大晦日の約1.3〜1.5倍', () => {
    const r = runPipeline(rows, { filter: [{ col: 'date', op: '>=', value: '2025-01-06' }, { col: 'date', op: '<=', value: '2025-01-10' }], group: ['date'], summarize: [{ col: 'sales_yen', fn: 'sum', as: 't' }] });
    expect(r).toHaveLength(5);
    const v = r.map((x) => Number(x.t));
    expect(s.reveal).toContain(`${yen(Math.min(...v))}〜${yen(Math.max(...v))}円`);
    expect((Math.min(...v) / now).toFixed(1)).toBe('1.3');
    expect((Math.max(...v) / now).toFixed(1)).toBe('1.5');
    expect(all(s).split('約1.3〜1.5倍').length - 1).toBe(2);
  });
  it('曜日：2025-12-31 は水曜、2024-12-31 は火曜、2024-12-06 は金曜、2024-12-07 は土曜、2026-01-05 は月曜', () => {
    const wd = (d: string) => '日月火水木金土'[new Date(`${d}T00:00:00Z`).getUTCDay()];
    expect([wd('2025-12-31'), wd('2024-12-31'), wd('2025-12-06'), wd('2024-12-06'), wd('2024-12-07'), wd('2026-01-05'), wd('2026-01-09'), wd('2025-01-06'), wd('2025-01-10')]).toEqual(['水', '火', '土', '金', '土', '月', '金', '月', '金']);
  });
  it('分析カードは weeks.json と同じ文', () => {
    const cat = JSON.parse(readFileSync('content/weeks.json', 'utf8'));
    expect(s.card).toBe(cat.weeks[0].card);
  });
});
