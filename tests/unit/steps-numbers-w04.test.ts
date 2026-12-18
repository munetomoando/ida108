import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Agg, Filter, Pipeline, Row } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';

// 第4回（025〜032）の本文に書いた数値を、receipts.csv（と stores.csv）から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const rows = parseCsv(readFileSync('public/data/receipts.csv', 'utf8'));
const stores = parseCsv(readFileSync('public/data/stores.csv', 'utf8'));
const run = (p: Pipeline) => runPipeline(rows, p);
const goal = (s: Step) => run((s.work as ExploreWork).goal!);
const n0 = (v: unknown) => Math.round(Number(v)).toLocaleString('ja-JP');
const pct = (a: unknown, b: unknown) => `約${Math.round((Number(a) / Number(b)) * 100)}%`;
const N: Agg = { col: 'receipt_id', fn: 'count', as: 'n' };
const eq = (col: string, value: string | number): Filter => ({ col, op: '==', value });
const count = (filter: Filter[] = []) => Number(run({ filter, summarize: [N] })[0].n);
const by = (rs: Row[], col: string, v: unknown) => rs.find((r) => r[col] === v)!;
const TOTAL = count();
const AGES = ['10代', '20代', '30代', '40代', '50代', '60代以上'];
const STORES: Record<string, string> = { S01: '駅前', S04: 'オフィス', S06: '住宅地', S16: '郊外' };
const all = (s: Step) => [s.request.text, s.result, s.reveal, ...s.check.flatMap((q) => [q.question, ...q.options.map((o) => o.text + o.why)])].join('\n');

describe('第4回の共通', () => {
  it('8ステップとも receipts.csv を使い、依頼は販売促進部の課長', () => {
    for (let i = 25; i <= 32; i++) {
      const s = load(String(i).padStart(3, '0'));
      expect((s.work as ExploreWork).data).toBe('receipts.csv');
      expect(s.request.from).toBe('販売促進部の課長');
    }
  });
  it('receipts は4店（S01・S04・S06・S16）の 2025-10-06〜10-12 の7日で、会計は全部で23,536回', () => {
    expect(TOTAL).toBe(23536);
    expect(run({ group: ['store_id'], summarize: [N] }).map((r) => r.store_id)).toEqual(Object.keys(STORES));
    const days = run({ group: ['date'], summarize: [N] }).map((r) => r.date);
    expect(days).toEqual(['2025-10-06', '2025-10-07', '2025-10-08', '2025-10-09', '2025-10-10', '2025-10-11', '2025-10-12']);
    expect(load('025').request.text).toContain('2025年10月6日（月）〜12日（日）');
    expect(load('027').request.text).toContain(`${n0(TOTAL)}回`);
    expect(load('027').result).toContain(`${n0(TOTAL)}回`);
  });
  it('依頼の文に書いた4店の店名と立地は stores.csv と同じ（026・028）', () => {
    for (const id of ['026', '028']) {
      const t = load(id).request.text;
      for (const [sid, area] of Object.entries(STORES)) {
        const st = stores.find((r) => r.store_id === sid)!;
        expect(st.area_type).toBe(area);
        const name = String(st.store_name).replace('Open24H ', '');
        expect(t, `${id} ${sid}`).toContain(`**${sid}** ${name}：${area}`);
      }
    }
  });
  it('age_group は6つ（10代〜60代以上）で、グループの並びもこの順', () => {
    expect(run({ group: ['age_group'], summarize: [N] }).map((r) => r.age_group)).toEqual(AGES);
  });
  it('どのステップも、色分け（color）を使わない', () => {
    for (let i = 25; i <= 32; i++) {
      const w = load(String(i).padStart(3, '0')).work as ExploreWork;
      expect(w.pipeline.chart?.color).toBeUndefined();
      expect(w.goal?.chart?.color).toBeUndefined();
    }
  });
});

describe('025 時刻ごとの会計の数', () => {
  const s = load('025');
  const r = goal(s);
  it('いちばん多いのは12時台の2,129回、次は18時台 1,819回、8時台 1,704回。最も少ないのは3時台の83回', () => {
    expect(r).toHaveLength(24);
    expect([r[0].hour, r[0].n]).toEqual([12, 2129]);
    expect([r[1].hour, r[1].n]).toEqual([18, 1819]);
    expect([r[2].hour, r[2].n]).toEqual([8, 1704]);
    expect([r[23].hour, r[23].n]).toEqual([3, 83]);
    expect(s.result).toContain(`${n0(TOTAL)}回`);
    expect(s.result).toContain(`{{answer}}時台の${n0(r[0].n)}回`);
    expect(s.result).toContain(`18時台の${n0(r[1].n)}回、8時台の${n0(r[2].n)}回`);
    expect(s.result).toContain(`3時台の${n0(r[23].n)}回`);
    expect((s.work as ExploreWork).answerFrom).toEqual({ row: 0, col: 'hour' });
  });
  it('12時台は1週間の会計の約9%', () => {
    expect(pct(r[0].n, TOTAL)).toBe('約9%');
    expect(s.reveal).toContain('12時台だけで、1週間の会計の約9%');
  });
  it('最初の表は1行（全部で何回か）', () => {
    expect(run((s.work as ExploreWork).pipeline)).toEqual([{ n: TOTAL }]);
  });
});

describe('026 店ごとの会計の多い時刻', () => {
  const s = load('026');
  const top = (sid: string) => run({ filter: [eq('store_id', sid)], group: ['hour'], summarize: [N], arrange: [{ col: 'n', desc: true }] });
  it('最初の表（S04）と goal（S06）は24時刻の棒グラフ', () => {
    expect(run((s.work as ExploreWork).pipeline)).toHaveLength(24);
    expect(goal(s)).toHaveLength(24);
    expect(goal(s).map((x) => x.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i));
  });
  it('S04 は12時台 836回・8時台 615回、S06 は18時台 512回・16時台 454回・17時台 452回', () => {
    const a = top('S04'), b = top('S06');
    expect([a[0].hour, a[0].n, a[1].hour, a[1].n]).toEqual([12, 836, 8, 615]);
    expect([b[0].hour, b[0].n, b[1].hour, b[1].n, b[2].hour, b[2].n]).toEqual([18, 512, 16, 454, 17, 452]);
    expect(s.result).toContain(`12時台の${a[0].n}回が飛び抜けて多く、次は8時台の${a[1].n}回`);
    expect(s.result).toContain(`18時台の${b[0].n}回で、16時台の${b[1].n}回、17時台の${b[2].n}回`);
    // 予想の正解は夕方（16〜19時台）
    expect(Number(b[0].hour)).toBeGreaterThanOrEqual(16);
    expect(Number(b[0].hour)).toBeLessThanOrEqual(19);
  });
  it('S01 は8時台 585回と18時台 538回、S16 は12時台 369回と18時台 333回', () => {
    const a = top('S01'), b = top('S16');
    expect([a[0].hour, a[0].n, a[1].hour, a[1].n]).toEqual([8, 585, 18, 538]);
    expect([b[0].hour, b[0].n, b[1].hour, b[1].n]).toEqual([12, 369, 18, 333]);
    expect(s.reveal).toContain(`8時台の${a[0].n}回と18時台の${a[1].n}回`);
    expect(s.reveal).toContain(`12時台の${b[0].n}回と18時台の${b[1].n}回`);
  });
  it('オフィスの店（S04）を除いた3店では、いちばん多いのは18時台', () => {
    const r = run({ filter: [{ col: 'store_id', op: '!=', value: 'S04' }], group: ['hour'], summarize: [N], arrange: [{ col: 'n', desc: true }] });
    expect(r[0].hour).toBe(18);
    expect(s.reveal).toContain('3店で数えると、いちばん多いのは18時台');
  });
});

describe('027 年代ごとの会計の数と割合', () => {
  const s = load('027');
  const r = goal(s);
  it('60代以上は4,105回で約17%。answerFrom は60代以上の行', () => {
    expect(r.map((x) => x.age_group)).toEqual(AGES);
    expect((s.work as ExploreWork).answerFrom).toEqual({ row: 5, col: 'n' });
    expect(r[5].n).toBe(4105);
    expect(s.result).toContain(`{{answer}}回で、全体の${n0(TOTAL)}回で割ると${pct(r[5].n, TOTAL)}`);
    expect(pct(r[5].n, TOTAL)).toBe('約17%');
  });
  it('ほかの年代の回数と割合', () => {
    for (const x of r.slice(0, 5)) expect(s.result).toContain(`${x.age_group}が${n0(x.n)}回（${pct(x.n, TOTAL)}）`);
  });
  it('10代を除く5つの年代はどれも17〜20%', () => {
    for (const x of r.slice(1)) {
      const p = Math.round((Number(x.n) / TOTAL) * 100);
      expect(p).toBeGreaterThanOrEqual(17);
      expect(p).toBeLessThanOrEqual(20);
    }
    expect(s.reveal).toContain('10代を除く5つの年代はどれも17〜20%');
  });
  it('四捨五入した6つの割合を足すと99%', () => {
    expect(r.reduce((a, x) => a + Math.round((Number(x.n) / TOTAL) * 100), 0)).toBe(99);
    expect(s.reveal).toContain('四捨五入した値を足すと99%');
  });
});

describe('028 店と年代の組み合わせ', () => {
  const s = load('028');
  const r = goal(s);
  const cell = (sid: string, age: string) => r.find((x) => x.store_id === sid && x.age_group === age)!;
  const storeN = (sid: string) => count([eq('store_id', sid)]);
  it('goal は4店×6年代の24行', () => expect(r).toHaveLength(24));
  it('60代以上の割合：S06 1,703/5,911（約29%）、S16 976/4,503（約22%）、S01 926/6,925（約13%）、S04 500/6,197（約8%）', () => {
    const want: [string, string, number, string][] = [['S06', '1,703', 5911, '約29%'], ['S16', '976', 4503, '約22%'], ['S01', '926', 6925, '約13%'], ['S04', '500', 6197, '約8%']];
    for (const [sid, n, tot, p] of want) {
      const c = cell(sid, '60代以上');
      expect(n0(c.n)).toBe(n);
      expect(storeN(sid)).toBe(tot);
      expect(pct(c.n, tot)).toBe(p);
      // 店の会計の数は、goal の表の6行を足しても同じ
      expect(r.filter((x) => x.store_id === sid).reduce((a, x) => a + Number(x.n), 0)).toBe(tot);
    }
    expect(s.result).toContain(`（S06）が1,703回で、店の会計5,911回の約29%`);
    expect(s.result).toContain('（S16）は976回（4,503回の約22%）');
    expect(s.result).toContain('（S01）は926回（6,925回の約13%）');
    expect(s.result).toContain('（S04）は500回（6,197回の約8%）');
    expect(s.reveal).toContain('約8%の店から約29%の店まで');
    expect(s.check[0].options[1].why).toContain('約8%〜約29%');
  });
  it('S06 の割合が4店でいちばん高い', () => {
    const shares = Object.keys(STORES).map((sid) => Number(cell(sid, '60代以上').n) / storeN(sid));
    expect(Math.max(...shares)).toBe(shares[2]);
  });
  it('S04 の20〜50代は5,560回で約90%', () => {
    const n = ['20代', '30代', '40代', '50代'].reduce((a, g) => a + Number(cell('S04', g).n), 0);
    expect(n0(n)).toBe('5,560');
    expect(pct(n, storeN('S04'))).toBe('約90%');
    expect(s.reveal).toContain('20〜50代の会計が5,560回で、店の会計の約90%');
  });
  it('依頼に書いた4店の会計の数', () => {
    expect(s.request.text).toContain(`S01 が${n0(storeN('S01'))}回、S04 が${n0(storeN('S04'))}回、S06 が${n0(storeN('S06'))}回、S16 が${n0(storeN('S16'))}回`);
  });
  it('依頼の「約17%」は 027 の結果', () => {
    expect(s.request.text).toContain(pct(count([eq('age_group', '60代以上')]), TOTAL));
  });
});

describe('029 1回の会計の金額を年代で比べる', () => {
  const s = load('029');
  const r = goal(s);
  it('20代〜60代以上は約426〜432円、10代は約387円で、全体の約426円より約40円低い', () => {
    const avg = r.map((x) => Math.round(Number(x.avg_yen)));
    expect(avg[0]).toBe(387);
    expect(Math.min(...avg.slice(1))).toBe(426);
    expect(Math.max(...avg.slice(1))).toBe(432);
    const overall = Number(run({ summarize: [{ col: 'total_yen', fn: 'mean', as: 'm' }] })[0].m);
    expect(Math.round(overall)).toBe(426);
    expect(Math.round((overall - Number(r[0].avg_yen)) / 10) * 10).toBe(40);
    expect(s.result).toContain('約426〜432円');
    expect(s.result).toContain('10代だけが約387円で、4店の1週間を合わせた平均（約426円）より約40円低く');
  });
  it('予想の正解の「10代を除けば違いは1割未満」に当たる', () => {
    const avg = r.slice(1).map((x) => Number(x.avg_yen));
    expect(Math.max(...avg) / Math.min(...avg) - 1).toBeLessThan(0.1);
  });
  it('10代は平均約1.8品でビールは0回、ほかの年代は約1.9品', () => {
    const items = run({ group: ['age_group'], summarize: [{ col: 'n_items', fn: 'mean', as: 'items' }, { col: 'beer', fn: 'sum', as: 'beer' }] });
    expect(Number(items[0].items).toFixed(1)).toBe('1.8');
    expect(items[0].beer).toBe(0);
    for (const x of items.slice(1)) {
      expect(Number(x.items).toFixed(1)).toBe('1.9');
      expect(Number(x.beer)).toBeGreaterThan(0);
    }
    expect(s.reveal).toContain('平均で約1.8品、ほかの年代は約1.9品');
    expect(s.reveal).toContain('10代のビールの会計は0回');
  });
  it('4店では、会計の数の違いは1回の金額の違いよりずっと大きい（店・年代とも）', () => {
    for (const g of ['store_id', 'age_group']) {
      const x = run({ group: [g], summarize: [N, { col: 'total_yen', fn: 'mean', as: 'm' }] });
      const ns = x.map((y) => Number(y.n)), ms = x.map((y) => Number(y.m));
      expect(Math.max(...ns) / Math.min(...ns)).toBeGreaterThan(1.5);
      expect(Math.max(...ms) / Math.min(...ms)).toBeLessThan(1.15);
    }
  });
});

describe('030 平均と真ん中の値', () => {
  const s = load('030');
  const r = goal(s)[0];
  it('平均は約426円、真ん中の値は320円で約100円低い', () => {
    expect(Math.round(Number(r.avg_yen))).toBe(426);
    expect(r.mid_yen).toBe(320);
    expect(Math.round((Number(r.avg_yen) - 320) / 100) * 100).toBe(100);
    expect((s.work as ExploreWork).answerFrom).toEqual({ row: 0, col: 'mid_yen' });
    expect(s.request.text).toContain('約426円');
    expect(s.result).toContain('平均は約426円ですが');
    expect(s.result).toContain('{{answer}}円で、平均より約100円低く');
  });
  it('平均より少ない会計は14,195回で約60%', () => {
    const n = count([{ col: 'total_yen', op: '<', value: Number(r.avg_yen) }]);
    expect(n0(n)).toBe('14,195');
    expect(pct(n, TOTAL)).toBe('約60%');
    expect(s.result).toContain('14,195回で、全体の約60%');
  });
  it('1品だけの会計は12,180回（約52%）で平均は約225円', () => {
    const x = run({ filter: [eq('n_items', 1)], summarize: [N, { col: 'total_yen', fn: 'mean', as: 'm' }] })[0];
    expect(n0(x.n)).toBe('12,180');
    expect(pct(x.n, TOTAL)).toBe('約52%');
    expect(Math.round(Number(x.m))).toBe(225);
    expect(s.reveal).toContain('1品だけの会計が12,180回（約52%）あり、その平均は約225円');
  });
  it('1,000円以上の会計は1,579回（約7%）で、合計1,942,900円は全体10,031,590円の約19%', () => {
    const x = run({ filter: [{ col: 'total_yen', op: '>=', value: 1000 }], summarize: [N, { col: 'total_yen', fn: 'sum', as: 's' }] })[0];
    const tot = Number(run({ summarize: [{ col: 'total_yen', fn: 'sum', as: 's' }] })[0].s);
    expect(n0(x.n)).toBe('1,579');
    expect(pct(x.n, TOTAL)).toBe('約7%');
    expect(n0(x.s)).toBe('1,942,900');
    expect(n0(tot)).toBe('10,031,590');
    expect(pct(x.s, tot)).toBe('約19%');
    expect(s.reveal).toContain('1,000円以上の会計は1,579回（約7%）');
    expect(s.reveal).toContain('1,942,900円で、全体の金額10,031,590円の約19%');
  });
  it('500円まで約180円以上足りない会計（320円以下）は半分より多い', () => {
    expect(500 - 320).toBe(180);
    expect(count([{ col: 'total_yen', op: '<=', value: 320 }]) / TOTAL).toBeGreaterThan(0.5);
    expect(s.reveal).toContain('半分以上のお客さまにとって、あと約180円以上');
  });
  it('集計の方法の一覧で、真ん中の値を出すもの（median）は上から3つめ', () => {
    const src = readFileSync('src/components/PipelineEditor.tsx', 'utf8');
    expect(src).toContain("const FNS: Agg['fn'][] = ['sum', 'mean', 'median'");
    expect(s.request.text).toContain('一覧の上から3つめ');
  });
});

describe('031 朝の会計で買われるもの', () => {
  const s = load('031');
  const R: Agg[] = [N, { col: 'bread', fn: 'mean', as: 'b' }, { col: 'coffee', fn: 'mean', as: 'c' }, { col: 'bread', fn: 'sum', as: 'bs' }, { col: 'coffee', fn: 'sum', as: 'cs' }];
  const am = goal(s)[0];
  const early = run({ filter: [{ col: 'hour', op: '<', value: 7 }], summarize: R })[0];
  const late = run({ filter: [{ col: 'hour', op: '>', value: 9 }], summarize: R })[0];
  const allr = run({ summarize: R })[0];
  const otherN = Number(early.n) + Number(late.n);
  const otherB = (Number(early.bs) + Number(late.bs)) / otherN;
  const otherC = (Number(early.cs) + Number(late.cs)) / otherN;
  it('朝7〜9時台は4,262回で、パン約20%・コーヒー約30%', () => {
    expect(am.n).toBe(4262);
    expect(Math.round(Number(am.bread_rate) * 100)).toBe(20);
    expect(Math.round(Number(am.coffee_rate) * 100)).toBe(30);
    expect(s.result).toContain('4,262回で、パンを買った会計は約20%、コーヒーを買った会計は約30%');
  });
  it('それ以外の時間は19,274回で、パン約10%・コーヒー約15%。どちらも約2倍', () => {
    expect(otherN).toBe(19274);
    expect(otherN + Number(am.n)).toBe(TOTAL);
    expect(Math.round(otherB * 100)).toBe(10);
    expect(Math.round(otherC * 100)).toBe(15);
    expect(Math.round(Number(am.bread_rate) / otherB * 10) / 10).toBe(2);
    expect(Math.round(Number(am.coffee_rate) / otherC * 10) / 10).toBe(2);
    expect(s.result).toContain('19,274回では、パンが約10%、コーヒーが約15%なので、朝はどちらも約2倍');
  });
  it('すべての会計ではパン約12%・コーヒー約18%。朝に買わない会計はパン約80%・コーヒー約70%', () => {
    expect(Math.round(Number(allr.b) * 100)).toBe(12);
    expect(Math.round(Number(allr.c) * 100)).toBe(18);
    expect(s.reveal).toContain('パンは約12%、コーヒーは約18%');
    expect(Math.round((1 - Number(am.bread_rate)) * 100)).toBe(80);
    expect(Math.round((1 - Number(am.coffee_rate)) * 100)).toBe(70);
    expect(s.reveal).toContain('（約80%）、コーヒーを買わない会計も約70%');
  });
  it('bread と coffee は 0 と 1 だけ', () => {
    for (const c of ['bread', 'coffee']) expect(run({ group: [c], summarize: [N] }).map((x) => x[c])).toEqual([0, 1]);
  });
});

describe('032 販促の時間帯と対象', () => {
  const s = load('032');
  const r = goal(s);
  const tot = count([eq('store_id', 'S06'), eq('age_group', '60代以上')]);
  it('S06 の60代以上は16時台141回・19時台140回・18時台139回・17時台128回', () => {
    expect(r.slice(0, 4).map((x) => [x.hour, x.n])).toEqual([[16, 141], [19, 140], [18, 139], [17, 128]]);
    expect((s.work as ExploreWork).answerFrom).toEqual({ row: 0, col: 'hour' });
    expect(s.result).toContain('{{answer}}時台の141回で、19時台の140回、18時台の139回、17時台の128回');
  });
  it('16〜19時台で548回、S06 の60代以上1,703回の約32%', () => {
    const n = count([eq('store_id', 'S06'), eq('age_group', '60代以上'), { col: 'hour', op: '>=', value: 16 }, { col: 'hour', op: '<=', value: 19 }]);
    expect(n).toBe(548);
    expect(tot).toBe(1703);
    expect(pct(n, tot)).toBe('約32%');
    expect(s.result).toContain('16〜19時台の4時間で548回あり、この店の60代以上の会計1,703回の約32%');
  });
  it('stores.csv の全20店は駅前6・オフィス4・住宅地6・郊外4（結合はせず、依頼の文で示す）', () => {
    const a = runPipeline(stores, { group: ['area_type'], summarize: [{ col: 'store_id', fn: 'count', as: 'n' }] });
    expect(a.reduce((x, y) => x + Number(y.n), 0)).toBe(20);
    expect(Object.fromEntries(a.map((x) => [x.area_type, x.n]))).toEqual({ 駅前: 6, オフィス: 4, 住宅地: 6, 郊外: 4 });
    expect(s.request.text).toContain('全20店の立地は、駅前が6店・オフィスが4店・住宅地が6店・郊外が4店');
    expect(s.reveal).toContain('住宅地の店は6店ありますが、ほかの5店');
  });
  it('種明かし・確認で引いた 4店合わせた数字（12時台・約17%・約426円）', () => {
    const t = all(s);
    expect(t).toContain('12時台が最も多い、60代以上は約17%');
    expect(t).toContain('「12時台」「約17%」は店ごとの違いを打ち消した数字');
    // 「約426円」の問題は、店や年代の違いではなく、真ん中の会計の金額とのずれ（030）
    const m = goal(load('030'))[0];
    expect(Math.round(Number(m.avg_yen))).toBe(426);
    expect(m.mid_yen).toBe(320);
    expect(Math.round((Number(m.avg_yen) - Number(m.mid_yen)) / 100) * 100).toBe(100);
    expect(t).toContain('「約426円」は少数の大きな会計に引き上げられ、真ん中の会計（320円）より約100円高い数字');
    expect(goal(load('025'))[0].hour).toBe(12);
    expect(pct(count([eq('age_group', '60代以上')]), TOTAL)).toBe('約17%');
  });
  it('最初の表（S06 全体）の上位5つは18・16・17・12・19時台', () => {
    expect(run((s.work as ExploreWork).pipeline).map((x) => x.hour)).toEqual([18, 16, 17, 12, 19]);
  });
});
