import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Agg, Filter, Pipeline, Row } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';

// 第6回（041〜048）の本文に書いた数値を、receipts.csv・receipt_pairs.csv から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const receipts = parseCsv(readFileSync('public/data/receipts.csv', 'utf8'));
const pairs = parseCsv(readFileSync('public/data/receipt_pairs.csv', 'utf8'));
const truth = JSON.parse(readFileSync('data-raw/truth.json', 'utf8'));
const N: Agg = { col: 'receipt_id', fn: 'count', as: 'n' };
const work = (s: Step) => s.work as ExploreWork;
const data = (s: Step) => (work(s).data === 'receipts.csv' ? receipts : pairs);
const goal = (s: Step) => runPipeline(data(s), work(s).goal!);
const first = (s: Step) => runPipeline(data(s), work(s).pipeline);
const count = (filter: Filter[] = []) => Number(runPipeline(receipts, { filter, summarize: [N] })[0].n);
const eq = (col: string, value: string | number): Filter => ({ col, op: '==', value });
const pct = (a: number, b: number) => `約${Math.round((a / b) * 100)}%`;
const r2 = (v: unknown) => `約${Number(v).toFixed(2)}`;
const fmtN = (v: unknown) => Number(v).toLocaleString('ja-JP');
const IDS = ['041', '042', '043', '044', '045', '046', '047', '048'];
const ITEMS: [string, string][] = [
  ['bento', '弁当'], ['onigiri', 'おにぎり'], ['bread', 'パン'], ['coffee', 'コーヒー'], ['tea', 'お茶'], ['soda', '炭酸飲料'],
  ['beer', 'ビール'], ['otsumami', 'おつまみ'], ['karaage', 'からあげ'], ['sweets', '菓子'], ['ice', 'アイス'], ['dessert', 'デザート'],
];
const CH = { as: 'chance', expr: 'n_a * n_b / receipts' };
const RA = { as: 'ratio', expr: 'both / chance' };
const SH = { as: 'share', expr: 'both / receipts' };
const all: Pipeline = { mutate: [CH, RA, SH, { as: 'rate_a', expr: 'both / n_a' }, { as: 'rate_b', expr: 'both / n_b' }] };
const P = runPipeline(pairs, all);
const pair = (a: string, b: string) => P.find((r) => r.item_a === a && r.item_b === b)!;
const byRatio = runPipeline(pairs, { ...all, arrange: [{ col: 'ratio', desc: true }] });
const byBoth = runPipeline(pairs, { ...all, arrange: [{ col: 'both', desc: true }] });
const rankOf = (rows: Row[], a: string, b: string) => rows.findIndex((r) => r.item_a === a && r.item_b === b) + 1;
const nItem = (col: string) => count([eq(col, 1)]);

describe('第6回の共通', () => {
  it('8ステップとも receipts か receipt_pairs を使い、依頼は商品企画部の課長。色分けは使わない', () => {
    for (const id of IDS) {
      const s = load(id);
      expect(['receipts.csv', 'receipt_pairs.csv']).toContain(work(s).data);
      expect(s.request.from).toBe('商品企画部の課長');
      expect(work(s).goal?.chart).toBeUndefined();
      expect(work(s).pipeline.chart).toBeUndefined();
    }
  });
  it('receipts は4店・2025-10-06〜10-12 の23,536回。12品の列は0か1で、n_items は1の数', () => {
    expect(receipts).toHaveLength(23536);
    expect(runPipeline(receipts, { group: ['store_id'], summarize: [N] }).map((r) => r.store_id)).toEqual(['S01', 'S04', 'S06', 'S16']);
    expect(truth.basket.receipts.stores).toEqual(['S01', 'S04', 'S06', 'S16']);
    const dates = runPipeline(receipts, { group: ['date'], summarize: [N] }).map((r) => r.date);
    expect(dates[0]).toBe('2025-10-06');
    expect(dates[dates.length - 1]).toBe('2025-10-12');
    expect(dates).toHaveLength(7);
    // 約28万回の expect は CI の遅い機械で5秒を超えるため、合わない行を数えてから1回だけ確かめる
    const bad = receipts.filter((r) => {
      let k = 0;
      for (const [c] of ITEMS) { if (r[c] !== 0 && r[c] !== 1) return true; k += Number(r[c]); }
      return r.n_items !== k;
    });
    expect(bad).toEqual([]);
    const t = load('041').request.text;
    expect(t).toContain('2025年10月6日（月）〜12日（日）');
    for (const [c, j] of ITEMS) expect(t).toContain(`**${c}**＝${j}`);
  });
  it('receipt_pairs は66組で、both・n_a・n_b・receipts は receipts から数えた値と一致する', () => {
    expect(pairs).toHaveLength(66);
    const col = new Map(ITEMS.map(([c, j]) => [j, c]));
    for (const p of pairs) {
      const a = col.get(String(p.item_a))!, b = col.get(String(p.item_b))!;
      expect(p.n_a).toBe(nItem(a));
      expect(p.n_b).toBe(nItem(b));
      expect(p.both).toBe(count([eq(a, 1), eq(b, 1)]));
      expect(p.receipts).toBe(23536);
    }
    for (const id of ['042', '043']) expect(load(id).request.text).toMatch(/23,536/);
  });
  it('仕込んだ組（truth.json の basket_pairs）が ratio の1位・2位', () => {
    expect(truth.basket_pairs.map((x: { item_a: string; item_b: string }) => [x.item_a, x.item_b]))
      .toEqual(byRatio.slice(0, 2).map((r) => [r.item_a, r.item_b]));
  });
});

describe('041 買上点数', () => {
  const s = load('041');
  const g = goal(s);
  const n = (k: number) => Number(g.find((r) => r.n_items === k)!.n);
  it('1品12,180回（約52%）、2品5,607回（約24%）、3品3,274回（約14%）、4品以上2,475回、最大10品1回', () => {
    expect(first(s)[0].n).toBe(23536);
    expect(g[0].n_items).toBe(1);
    expect(n(1)).toBe(12180);
    expect(s.result).toContain(`全体の23,536回の${pct(n(1), 23536)}`);
    expect(pct(n(1), 23536)).toBe('約52%');
    expect(s.result).toContain(`2品は${fmtN(n(2))}回（${pct(n(2), 23536)}）`);
    expect(s.result).toContain(`3品は${fmtN(n(3))}回（${pct(n(3), 23536)}）`);
    const four = g.filter((r) => Number(r.n_items) >= 4).reduce((t, r) => t + Number(r.n), 0);
    expect(four).toBe(2475);
    expect(s.result).toContain('4品以上は合わせて2,475回');
    expect(g[g.length - 1]).toEqual({ n_items: 10, n: 1 });
    expect(s.result).toContain('10品で、1回だけ');
  });
  it('平均は約1.9品、2品以上は11,356回（約48%）', () => {
    const m = runPipeline(receipts, { summarize: [{ col: 'n_items', fn: 'mean', as: 'm' }] })[0].m;
    expect(Number(m).toFixed(1)).toBe('1.9');
    expect(s.reveal).toContain('約1.9品');
    const two = count([{ col: 'n_items', op: '>=', value: 2 }]);
    expect(two).toBe(11356);
    expect(s.reveal).toContain(`2品以上を買った11,356回（${pct(two, 23536)}）`);
  });
});

describe('042 回数の多い順', () => {
  const s = load('042');
  const g = goal(s);
  it('最初の表は66組。both の大きい順の上位4組はすべてお茶を含み、1位はおにぎりとお茶', () => {
    expect(first(s)).toHaveLength(66);
    const top = [['おにぎり', 'お茶', 2490], ['弁当', 'お茶', 1924], ['お茶', '菓子', 1763], ['コーヒー', 'お茶', 1698]];
    top.forEach(([a, b, n], i) => {
      expect([g[i].item_a, g[i].item_b, g[i].both]).toEqual([a, b, n]);
    });
    expect(s.result).toContain('{{answer}}とお茶の組で、2,490回');
    expect(s.result).toContain('弁当とお茶（1,924回）');
    expect(s.result).toContain('お茶と菓子（1,763回）');
    expect(s.result).toContain('コーヒーとお茶（1,698回）');
    expect(rankOf(g, 'パン', 'コーヒー')).toBe(6);
    expect(s.result).toContain('パンとコーヒーは6位（1,157回）');
    expect(rankOf(g, 'ビール', 'おつまみ')).toBe(13);
    expect(s.result).toContain('ビールとおつまみは13位（837回）');
  });
  it('お茶9,737回（約41%）が12品で最多、おにぎり6,397回（約27%）が2番目', () => {
    const ns = ITEMS.map(([c, j]) => [j, nItem(c)] as const).sort((x, y) => y[1] - x[1]);
    expect(ns[0]).toEqual(['お茶', 9737]);
    expect(ns[1]).toEqual(['おにぎり', 6397]);
    expect(s.reveal).toContain(`お茶は9,737回（全体の${pct(9737, 23536)}）`);
    expect(s.reveal).toContain(`おにぎりも6,397回（${pct(6397, 23536)}）`);
    expect(s.reveal).toContain(`パン（${fmtN(nItem('bread'))}回）もコーヒー（${fmtN(nItem('coffee'))}回）`);
  });
});

describe('043 偶然でも重なる回数', () => {
  const s = load('043');
  const g = goal(s);
  const og = g.find((r) => r.item_a === 'おにぎり' && r.item_b === 'お茶')!;
  it('おにぎりとお茶の chance は約2,646回（表では2,646.5）で、実際の2,490回より約156回多い', () => {
    expect(first(s)[0].item_a).toBe('おにぎり');
    expect(Number(og.chance).toFixed(1)).toBe('2646.5');
    expect(Math.round(Number(og.chance))).toBe(2646);
    expect(s.result).toContain('約2,646回（表では2,646.5）');
    expect(Math.round(Number(og.chance) - 2490)).toBe(156);
    expect(s.result).toContain('約156回少なく');
    // 予想の選択肢の区切り：chance は2,490回より多い
    expect(Number(og.chance)).toBeGreaterThan(2490);
    expect(s.predict[0].type === 'choice' && s.predict[0].options[3]).toBe('2,490回より多い（実際より多い）');
  });
  it('依頼の割合（約27%・約41%・約11%）と、パンとコーヒーの chance 約495回', () => {
    expect(s.request.text).toContain(`6,397回で、全体の23,536回の${pct(6397, 23536)}`);
    expect(s.request.text).toContain(`9,737回で、${pct(9737, 23536)}`);
    expect(Math.round((6397 / 23536) * (9737 / 23536) * 100)).toBe(11);
    expect(Math.round(0.27 * 0.41 * 100)).toBe(11);
    expect(s.request.text).toContain('約27%×約41%になるはず');
    expect(s.request.text).not.toContain('約11%');
    const og2 = g.find((r) => r.item_a === 'おにぎり' && r.item_b === 'お茶')!;
    expect(pct(Number(og2.chance), 23536)).toBe('約11%');
    expect(s.result).toContain('全体の会計の約11%にあたります');
    const pc = g.find((r) => r.item_a === 'パン' && r.item_b === 'コーヒー')!;
    expect(Math.round(Number(pc.chance))).toBe(495);
    expect(s.result).toContain('chance が約495回なのに、実際は1,157回');
    expect(s.reveal).toContain('約495回の2倍以上');
    expect(Number(pc.both) / Number(pc.chance)).toBeGreaterThan(2);
  });
});

describe('044 偶然の何倍か', () => {
  const s = load('044');
  const g = goal(s);
  it('ratio の1位ビールとおつまみ約5.05（837回、偶然なら約166回）、2位パンとコーヒー約2.34、3位アイスとデザート約1.17', () => {
    expect([g[0].item_a, g[0].item_b]).toEqual(['ビール', 'おつまみ']);
    expect(s.result).toContain(`{{answer}}とおつまみで、${r2(g[0].ratio)}`);
    expect(r2(g[0].ratio)).toBe('約5.05');
    expect(Math.round(Number(g[0].chance))).toBe(166);
    expect(s.result).toContain('実際は837回、偶然なら約166回');
    expect([g[1].item_a, g[1].item_b, r2(g[1].ratio)]).toEqual(['パン', 'コーヒー', '約2.34']);
    expect(s.result).toContain('2位はパンとコーヒーで約2.34');
    expect([g[2].item_a, g[2].item_b, r2(g[2].ratio)]).toEqual(['アイス', 'デザート', '約1.17']);
    expect(s.result).toContain('3位はアイスとデザートで約1.17');
  });
  it('おにぎりとお茶は約0.94で36位。1を超えたのは17組、2を超えたのは2組、3位からあとは1.2より小さい', () => {
    expect(r2(pair('おにぎり', 'お茶').ratio)).toBe('約0.94');
    expect(rankOf(g, 'おにぎり', 'お茶')).toBe(36);
    expect(s.result).toContain('おにぎりとお茶は約0.94で、66組の中で36位');
    expect(g.filter((r) => Number(r.ratio) > 1)).toHaveLength(17);
    expect(g.filter((r) => Number(r.ratio) > 2)).toHaveLength(2);
    expect(Number(g[2].ratio)).toBeLessThan(1.2);
    expect(s.reveal).toContain('66組のうち17組');
    expect(s.reveal).toContain('3位からあとは1.2より小さく');
  });
  it('ratio は both × receipts ÷ (n_a × n_b) と同じ値', () => {
    for (const r of P) expect(Number(r.ratio)).toBeCloseTo((Number(r.both) * 23536) / (Number(r.n_a) * Number(r.n_b)), 10);
    expect(s.reveal).toContain('ビールは1,851回、おつまみは2,109回');
    expect(s.reveal).toContain('お茶（9,737回）');
    expect(s.reveal).toContain('偶然の約5倍');
  });
});

describe('045 ビールを買った会計でおつまみも買った割合', () => {
  const s = load('045');
  const g = goal(s);
  it('最初の表は23,536回。ビールを買った会計は1,851回で、otsumami_rate は約0.452（約45%）', () => {
    expect(first(s)[0].n).toBe(23536);
    expect(g[0].n).toBe(1851);
    expect(Number(g[0].otsumami_rate).toFixed(3)).toBe('0.452');
    expect(s.result).toContain('1,851回で、otsumami_rate は約0.452');
    expect(s.result).toContain(`${pct(837, 1851)}で、おつまみも`);
  });
  it('全体のおつまみは約9.0%で、約5.05倍は ratio と同じ値。向きを変えると約40%、パンとコーヒーは約42%と約28%', () => {
    const all = Number(first(s)[0].otsumami_rate);
    expect(all).toBe(2109 / 23536);
    expect(`約${(all * 100).toFixed(1)}%`).toBe('約9.0%');
    expect(s.reveal).toContain('約9.0%（23,536回のうち2,109回）');
    expect(Number(g[0].otsumami_rate) / all).toBeCloseTo(Number(pair('ビール', 'おつまみ').ratio), 10);
    expect(s.reveal).toContain(`${r2(Number(g[0].otsumami_rate) / all)}倍`);
    const back = runPipeline(receipts, { filter: [eq('otsumami', 1)], summarize: [N, { col: 'beer', fn: 'mean', as: 'r' }] })[0];
    expect(back.n).toBe(2109);
    expect(`約${Math.round(Number(back.r) * 100)}%`).toBe('約40%');
    expect(s.reveal).toContain('おつまみを買った2,109回のうち、ビールも買ったのは約40%（837回）');
    const pc = pair('パン', 'コーヒー');
    expect(`約${Math.round(Number(pc.rate_a) * 100)}%`).toBe('約42%');
    expect(`約${Math.round(Number(pc.rate_b) * 100)}%`).toBe('約28%');
    expect(s.reveal).toContain('パンを買った会計の約42%でコーヒーも');
    expect(s.reveal).toContain('パンも買われたのは約28%');
  });
});

describe('046 回数の少ない組', () => {
  const s = load('046');
  const g = goal(s);
  it('share はビールとおつまみ0.0356、パンとコーヒー0.0492、アイスとデザート0.0054（127回）', () => {
    expect(first(s)[2].item_a).toBe('アイス');
    expect(s.request.text).toContain('3位はアイスとデザート');
    expect(s.predict[0].prompt).toContain(`ratio ${r2(g[2].ratio)}`);
    const v = (i: number) => String(Number(Number(g[i].share).toPrecision(3)));
    expect([v(0), v(1), v(2)]).toEqual(['0.0356', '0.0492', '0.0054']);
    expect(s.result).toContain('ビールとおつまみが0.0356（会計の約3.6%）');
    expect(s.result).toContain('パンとコーヒーが0.0492（約4.9%）');
    expect(s.result).toContain('アイスとデザートは0.0054で、会計の約0.5%（127回）');
    expect(g[2].both).toBe(127);
  });
  it('1店1日あたり約4.5回、偶然でも約108回、偶然より約19回多く、1店1日あたり1回に満たない', () => {
    const ice = pair('アイス', 'デザート');
    expect((127 / 28).toFixed(1)).toBe('4.5');
    expect(Math.round(Number(ice.chance))).toBe(108);
    expect(Math.round(127 - Number(ice.chance))).toBe(19);
    expect((127 - Number(ice.chance)) / 28).toBeLessThan(1);
    expect(s.reveal).toContain('4店の1週間で127回');
    expect(s.reveal).toContain('約4.5回');
    expect(s.reveal).toContain('約108回は重なる');
    expect(s.reveal).toContain('偶然より多いのは約19回');
  });
  it('3位は ratio 約1.17で偶然に近い。上位2組は ratio が2を超え、share も3〜5位（約0.5〜1.0%）よりずっと大きい', () => {
    expect(s.reveal).toContain(`ratio が${r2(g[2].ratio)}と偶然に近い`);
    expect(Number(g[1].ratio)).toBeGreaterThan(2);
    const rest = g.slice(2, 5).map((r) => (Number(r.share) * 100).toFixed(1));
    expect([Math.min(...rest.map(Number)), Math.max(...rest.map(Number))]).toEqual([0.5, 1.0]);
    expect(Math.min(Number(g[0].share), Number(g[1].share))).toBeGreaterThan(3 * Math.max(...g.slice(2, 5).map((r) => Number(r.share))));
    expect(s.reveal).toContain('ビールとおつまみ（会計の約3.6%）とパンとコーヒー（約4.9%）は、ratio が2を超え、share も3〜5位の組（約0.5〜1.0%）よりずっと大きい');
  });
});

describe('047 パンとコーヒーの時刻と店', () => {
  const s = load('047');
  const g = goal(s);
  it('上位5行は S01 8時台66・S04 8時台62・S01 7時台41・S04 7時台37・S04 12時台34', () => {
    expect(first(s)[0].n).toBe(1157);
    const want = [[8, 'S01', 66], [8, 'S04', 62], [7, 'S01', 41], [7, 'S04', 37], [12, 'S04', 34]];
    expect(g.slice(0, 5).map((r) => [r.hour, r.store_id, r.n])).toEqual(want);
    expect(g).toHaveLength(10);
    expect(s.result).toContain('新宿西口店（S01）の{{answer}}時台で66回');
    expect(s.result).toContain('大手町一丁目店（S04）の8時台で62回');
    expect(s.result).toContain('S01 の7時台で41回');
    expect(s.result).toContain('S04 の7時台で37回');
    expect(s.result).toContain('S04 の12時台で34回');
  });
  it('7〜9時台は1,157回のうち416回（約36%）。7〜9時台の会計に占める割合は店ごとに約9%・9%・11%・10%', () => {
    const bc = [eq('bread', 1), eq('coffee', 1)];
    const morning: Filter[] = [{ col: 'hour', op: '>=', value: 7 }, { col: 'hour', op: '<=', value: 9 }];
    const m = count([...bc, ...morning]);
    expect(m).toBe(416);
    expect(s.reveal).toContain(`1,157回のうち、7〜9時台が416回（${pct(m, 1157)}）`);
    const mAll = count(morning);
    expect(mAll).toBe(4262);
    expect(s.reveal).toContain(`4,262回と、1日の会計の${pct(mAll, 23536)}`);
    const rm = (m / mAll) * 100, rd = (1157 / 23536) * 100;
    expect(`約${rm.toFixed(1)}%`).toBe('約9.8%');
    expect(`約${rd.toFixed(1)}%`).toBe('約4.9%');
    expect(Math.round(rm / rd)).toBe(2);
    expect(s.reveal).toContain('7〜9時台の会計の約9.8%でパンとコーヒーが一緒に買われていて、1日全体の約4.9%の約2倍');
    const rate = runPipeline(receipts, { filter: morning, mutate: [{ as: 'pc', expr: 'bread * coffee' }], group: ['store_id'], summarize: [{ col: 'pc', fn: 'mean', as: 'r' }] });
    const got = rate.map((r) => `約${Math.round(Number(r.r) * 100)}%`);
    expect(got).toEqual(['約9%', '約9%', '約11%', '約10%']);
    expect(s.reveal).toContain(`新宿西口店が${got[0]}、大手町一丁目店が${got[1]}、世田谷桜丘店が${got[2]}、越谷国道4号店が${got[3]}`);
  });
});

describe('048 提案', () => {
  const s = load('048');
  const g = goal(s);
  it('ratio の上位5組の rate_a：ビールとおつまみ約0.452、パンとコーヒー約0.417、3〜5位は約0.11', () => {
    expect(g).toHaveLength(5);
    expect(g.map((r) => `${r.item_a}${r.item_b}`)).toEqual(['ビールおつまみ', 'パンコーヒー', 'アイスデザート', 'おつまみデザート', 'ビールデザート']);
    expect(Number(g[0].rate_a).toFixed(3)).toBe('0.452');
    expect(Number(g[1].rate_a).toFixed(3)).toBe('0.417');
    for (const i of [2, 3, 4]) expect(Number(g[i].rate_a).toFixed(2)).toBe('0.11');
    expect(s.result).toContain('ビールとおつまみが約0.452（ビールを買った会計の約45%）');
    expect(s.result).toContain('パンとコーヒーが約0.417（パンを買った会計の約42%）');
    expect(s.result).toContain('（アイスとデザート、おつまみとデザート、ビールとデザート）は、どれも約0.11');
  });
  it('まとめの数値：おにぎりとお茶2,490回・約0.94、ビールとおつまみ約5.05・約3.6%、パンとコーヒー約2.34・約4.9%、約36%、約55%', () => {
    const t = s.reveal;
    expect(t).toContain('おにぎりとお茶（2,490回）');
    expect(t).toContain(`ratio は${r2(pair('おにぎり', 'お茶').ratio)}`);
    const bo = pair('ビール', 'おつまみ'), pc = pair('パン', 'コーヒー');
    expect(t).toContain(`ビールとおつまみ（ratio ${r2(bo.ratio)}、会計の約${(Number(bo.share) * 100).toFixed(1)}%）`);
    expect(t).toContain(`パンとコーヒー（ratio ${r2(pc.ratio)}、会計の約${(Number(pc.share) * 100).toFixed(1)}%）`);
    expect(t).toContain('7〜9時台の会計では約9.8%と、1日全体（約4.9%）の約2倍の割合');
    expect(t).not.toContain('2品目を足してもらいやすい');
    expect(t).toContain(`ビールを買った会計の${pct(837, 1851)}ではすでにおつまみも買われている`);
    expect(`約${Math.round((1 - Number(bo.rate_a)) * 100)}%`).toBe('約55%');
    expect(t).toContain('ビールを買った会計の約55%ではまだおつまみが買われていない');
    expect(rankOf(byRatio, 'ビール', 'おつまみ')).toBe(1);
    expect(t).toContain('66組の中で結びつきがいちばん強い（ratio 約5.05）');
  });
  it('確認：おにぎりとお茶は偶然なら約2,646回で、実際の回数より多い', () => {
    const og = pair('おにぎり', 'お茶');
    expect(Math.round(Number(og.chance))).toBe(2646);
    expect(s.check[0].options[0].text).toContain('約2,646回は重なるはず');
    expect(s.check[0].options[1].why).toContain('837回で、おにぎりとお茶の2,490回より少ない');
    expect(rankOf(byBoth, 'おにぎり', 'お茶')).toBe(1);
  });
});
