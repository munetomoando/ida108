import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Filter, Pipeline, Row } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';

// 第3回（017〜024）の本文に書いた数値を、sales_weather.csv から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const rows = parseCsv(readFileSync('public/data/sales_weather.csv', 'utf8'));
const run = (p: Pipeline) => runPipeline(rows, p);
const goal = (s: Step) => run((s.work as ExploreWork).goal!);
const first = (s: Step) => run((s.work as ExploreWork).pipeline);
const n0 = (v: unknown) => Math.round(Number(v)).toLocaleString('ja-JP');
const pct = (r: number) => `約${Math.round(r * 100)}%`;
const ICE: Filter = { col: 'category', op: '==', value: 'アイス' };
const range = (a: string, b: string): Filter[] => [{ col: 'date', op: '>=', value: a }, { col: 'date', op: '<=', value: b }];
const SUM = [{ col: 'sales_yen', fn: 'sum' as const, as: 'sales' }, { col: 'temp_max', fn: 'mean' as const, as: 'tmax' }, { col: 'sales_yen', fn: 'count' as const, as: 'days' }];
const MEAN = [{ col: 'sales_yen', fn: 'mean' as const, as: 'avg' }, { col: 'sales_yen', fn: 'count' as const, as: 'days' }];
const byPromo = (rs: Row[]) => ({ p0: rs.find((r) => r.promo === 0)!, p1: rs.find((r) => r.promo === 1)! });

// 値引きの週（月曜始まり）と、その前の週
const WEEKS = ['2024-06-10', '2024-07-01', '2024-07-22', '2024-09-09', '2025-06-02', '2025-06-16', '2025-07-21', '2025-08-18'];
const addDays = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const week = (start: string) => run({ filter: [ICE, ...range(start, addDays(start, 6))], summarize: SUM })[0];
const pairs = WEEKS.map((w) => ({ w, promo: week(w), prev: week(addDays(w, -7)) }));
const naive = (ps: typeof pairs) => ps.reduce((s, p) => s + Number(p.promo.sales), 0) / ps.reduce((s, p) => s + Number(p.prev.sales), 0) - 1;

// 月（年・月）×最高気温1℃の区切りで値引きの日と値引きのない日の平均を比べ、値引きの日の数で重みをつけて合わせる
function matched(years: number[], withMonth = true) {
  let num = 0, den = 0, n = 0;
  const cells: Filter[][] = [];
  for (const t of Array.from({ length: 41 }, (_, i) => i)) {
    const band: Filter[] = [{ col: 'temp_max', op: '>=', value: t }, { col: 'temp_max', op: '<', value: t + 1 }];
    if (!withMonth) { cells.push([...range(`${years[0]}-01-01`, `${years[years.length - 1]}-12-31`), ...band]); continue; }
    for (const y of years) for (const m of [6, 7, 8, 9]) {
      const mm = String(m).padStart(2, '0');
      cells.push([...range(`${y}-${mm}-01`, `${y}-${mm}-31`), ...band]);
    }
  }
  for (const f of cells) {
    const { p0, p1 } = byPromo(run({ filter: [ICE, ...f], group: ['promo'], summarize: MEAN }));
    if (!p0 || !p1) continue;
    const k = Number(p1.days);
    n += k; num += k * Number(p1.avg); den += k * Number(p0.avg);
  }
  return { lift: num / den - 1, n };
}
const all24 = matched([2024]), all25 = matched([2024, 2025]), only25 = matched([2025]), noMonth = matched([2024, 2025], false);

describe('第3回の共通', () => {
  it('8ステップとも sales_weather.csv のアイスを使う。依頼は 017・024 がメーカー、ほかは販売促進部の課長', () => {
    for (let i = 17; i <= 24; i++) {
      const s = load(String(i).padStart(3, '0'));
      const w = s.work as ExploreWork;
      expect(w.data).toBe('sales_weather.csv');
      expect(w.pipeline.filter?.[0]).toEqual(ICE);
      expect(s.request.from).toBe(i === 17 || i === 24 ? '取引先のアイスメーカー（あおぞら冷菓）の営業担当' : '販売促進部の課長');
    }
  });
  it('値引きの日は56日で、8回の値引きの週と同じ（各週7日、前の週は値引きなし）', () => {
    const p = run({ filter: [ICE, { col: 'promo', op: '==', value: 1 }], summarize: SUM })[0];
    expect(p.days).toBe(56);
    for (const { w, promo, prev } of pairs) {
      expect(promo.days, w).toBe(7);
      expect(run({ filter: [ICE, ...range(w, addDays(w, 6)), { col: 'promo', op: '==', value: 1 }], summarize: SUM })[0].days).toBe(7);
      expect(run({ filter: [ICE, ...range(addDays(w, -7), addDays(w, -1)), { col: 'promo', op: '==', value: 1 }], summarize: SUM })[0].days).toBe(0);
      expect(prev.days).toBe(7);
    }
  });
});

describe('017 前の週との比較', () => {
  const s = load('017');
  it('2024年7月15〜21日 2,309,234円、22〜28日 3,848,968円で約67%多い', () => {
    const { p0, p1 } = byPromo(goal(s));
    expect([p0.days, p1.days]).toEqual([7, 7]);
    expect(s.result).toContain(`前の週（7日）の売上は${n0(p0.sales)}円`);
    expect(s.result).toContain(`値引きの週（7日）は${n0(p1.sales)}円`);
    expect(n0(p0.sales)).toBe('2,309,234');
    expect(s.result).toContain(pct(Number(p1.sales) / Number(p0.sales) - 1));
    expect(pct(Number(p1.sales) / Number(p0.sales) - 1)).toBe('約67%');
  });
  it('8回の合計 25,153,095円 と 15,371,701円 で約64%。1回ずつは約39%〜約112%', () => {
    const tp = pairs.reduce((a, p) => a + Number(p.promo.sales), 0);
    const tq = pairs.reduce((a, p) => a + Number(p.prev.sales), 0);
    expect(s.reveal).toContain(`合計は${n0(tp)}円`);
    expect(s.reveal).toContain(`前の週の合計は${n0(tq)}円で、${pct(naive(pairs))}多く`);
    expect(pct(naive(pairs))).toBe('約64%');
    const rs = pairs.map((p) => Number(p.promo.sales) / Number(p.prev.sales) - 1);
    expect(s.reveal).toContain(`${pct(Math.min(...rs))}〜${pct(Math.max(...rs))}多く`);
    expect(pct(Math.min(...rs))).toBe('約39%');
    expect(pct(Math.max(...rs))).toBe('約112%');
    for (const id of ['023', '024']) expect(JSON.stringify(load(id))).toContain('約64%');
  });
});

describe('018 前の週との気温の違い', () => {
  const s = load('018');
  it('前の週 32.1℃、値引きの週 35.7℃で 3.6℃高い', () => {
    const { p0, p1 } = byPromo(goal(s));
    const t0 = Number(p0.avg_tmax), t1 = Number(p1.avg_tmax);
    expect(s.result).toContain(`前の週の最高気温の平均は${t0.toFixed(1)}℃、値引きの週は${t1.toFixed(1)}℃`);
    expect(s.result).toContain(`${(t1 - t0).toFixed(1)}℃高く`);
    expect([t0.toFixed(1), t1.toFixed(1), (t1 - t0).toFixed(1)]).toEqual(['32.1', '35.7', '3.6']);
  });
  it('8回とも値引きの週のほうが暑く、差は 2.1℃〜7.2℃', () => {
    const ds = pairs.map((p) => Number(p.promo.tmax) - Number(p.prev.tmax));
    expect(Math.min(...ds)).toBeGreaterThan(0);
    expect(s.reveal).toContain(`差は${Math.min(...ds).toFixed(1)}℃〜${Math.max(...ds).toFixed(1)}℃`);
    expect(Math.min(...ds).toFixed(1)).toBe('2.1');
    expect(Math.max(...ds).toFixed(1)).toBe('7.2');
  });
});

describe('019 1年分の値引きしなかった日と比べる', () => {
  const s = load('019');
  it('2024年の値引きのない338日 約182,117円、値引きの28日 約449,313円で約2.5倍（約147%多い）', () => {
    const { p0, p1 } = byPromo(goal(s));
    expect([p0.days, p1.days]).toEqual([338, 28]);
    const r = Number(p1.avg_sales) / Number(p0.avg_sales);
    expect(s.result).toContain(`値引きのない338日の平均は約${n0(p0.avg_sales)}円、値引きの28日の平均は約${n0(p1.avg_sales)}円`);
    expect(s.result).toContain(`約${r.toFixed(1)}倍（${pct(r - 1)}多い）`);
    expect(r.toFixed(1)).toBe('2.5');
    expect(r - 1).toBeGreaterThan(naive(pairs));
  });
  it('最高気温の平均は 21.4℃ と 32.9℃。値引きの日はどれも6〜9月', () => {
    const { p0, p1 } = byPromo(goal(s));
    expect(s.reveal).toContain(`値引きのない日が${Number(p0.avg_tmax).toFixed(1)}℃、値引きの日が${Number(p1.avg_tmax).toFixed(1)}℃`);
    const outside = run({ filter: [ICE, { col: 'promo', op: '==', value: 1 }] }).filter((r) => !['06', '07', '08', '09'].includes(String(r.date).slice(5, 7)));
    expect(outside).toHaveLength(0);
  });
});

describe('020 同じ月・同じくらいの最高気温の日どうし', () => {
  const s = load('020');
  it('2024年9月の値引きの7日の最高気温は 33.7〜34.5℃', () => {
    const ts = run({ filter: [ICE, ...range('2024-09-01', '2024-09-30'), { col: 'promo', op: '==', value: 1 }] }).map((r) => Number(r.temp_max));
    expect(ts).toHaveLength(7);
    expect(s.request.text).toContain(`${Math.min(...ts).toFixed(1)}〜${Math.max(...ts).toFixed(1)}℃`);
  });
  it('9月のすべての日では約61%、33℃以上35℃未満では 402,136円 と 約477,671円 で約19%', () => {
    const a = byPromo(first(s));
    expect(s.result).toContain(`値引きの日は${pct(Number(a.p1.avg_sales) / Number(a.p0.avg_sales) - 1)}多く見えて`);
    const { p0, p1 } = byPromo(goal(s));
    expect([p0.days, p1.days]).toEqual([7, 7]);
    expect(s.result).toContain(`値引きのない7日の平均は${n0(p0.avg_sales)}円、値引きの7日の平均は約${n0(p1.avg_sales)}円`);
    expect(Number.isInteger(p0.avg_sales)).toBe(true);
    const r = Number(p1.avg_sales) / Number(p0.avg_sales) - 1;
    expect(s.result).toContain(`値引きの日は${pct(r)}多い`);
    expect(pct(r)).toBe('約19%');
    expect(s.result).toContain(`${Number(p0.avg_tmax).toFixed(1)}℃と${Number(p1.avg_tmax).toFixed(1)}℃`);
    // 前の週との比較（約67%）の3分の1より小さい
    const n17 = byPromo(goal(load('017')));
    expect(r).toBeLessThan((Number(n17.p1.sales) / Number(n17.p0.sales) - 1) / 3);
  });
  it('6〜9月のすべての月で1℃ごとに比べると、56日のうち50日に相手があり約21%。月をそろえないと約22%', () => {
    expect(all25.n).toBe(50);
    expect(s.reveal).toContain(`値引きの56日のうち、比べる相手のある${all25.n}日で、値引きの日は${pct(all25.lift)}多い`);
    expect(pct(all25.lift)).toBe('約21%');
    expect(noMonth.n).toBe(56);
    expect(s.reveal).toContain(`月をそろえないと${pct(noMonth.lift)}`);
    expect(pct(noMonth.lift)).toBe('約22%');
    expect(load('023').request.text).toContain(`条件をそろえて比べた${pct(all25.lift)}`);
  });
});

describe('021 年を分けて確かめる', () => {
  const s = load('021');
  it('2025年7月・33℃以上35℃未満では 約407,761円 と 約497,725円 で約22%', () => {
    const { p0, p1 } = byPromo(goal(s));
    expect([p0.days, p1.days]).toEqual([10, 5]);
    expect(s.result).toContain(`値引きのない10日の平均は約${n0(p0.avg_sales)}円、値引きの5日の平均は約${n0(p1.avg_sales)}円`);
    expect(s.result).toContain(`値引きの日は${pct(Number(p1.avg_sales) / Number(p0.avg_sales) - 1)}多い`);
    expect(s.request.text).toContain('21日〜27日が値引きの週');
    expect(run({ filter: [ICE, ...range('2025-07-21', '2025-07-27'), { col: 'promo', op: '==', value: 1 }], summarize: SUM })[0].days).toBe(7);
  });
  it('条件をそろえると 2024年 約23%・2025年 約18%。前の週との比較は 約52%・約77%', () => {
    expect([pct(all24.lift), pct(only25.lift)]).toEqual(['約23%', '約18%']);
    expect(s.reveal).toContain(`2024年は${pct(all24.lift)}、2025年は${pct(only25.lift)}`);
    const n24 = naive(pairs.filter((p) => p.w.startsWith('2024'))), n25 = naive(pairs.filter((p) => p.w.startsWith('2025')));
    expect(s.reveal).toContain(`2024年の4回は${pct(n24)}、2025年の4回は${pct(n25)}`);
    expect(s.check[1].question).toContain(`2024年が${pct(all24.lift)}、2025年が${pct(only25.lift)}`);
    expect(s.check[1].options[0].why).toContain(`${pct(n24)}と${pct(n25)}`);
  });
  it('2025年のほうが、値引きの週と前の週の最高気温の差が大きい', () => {
    const d = (y: string) => { const ps = pairs.filter((p) => p.w.startsWith(y)); return ps.reduce((a, p) => a + Number(p.promo.tmax) - Number(p.prev.tmax), 0) / ps.length; };
    expect(d('2025')).toBeGreaterThan(d('2024'));
  });
  it('022 の確認の「約18〜23%」は年ごとの結果', () => {
    expect(load('022').check[1].options[0].text).toContain(`約${Math.round(only25.lift * 100)}〜${Math.round(all24.lift * 100)}%`);
  });
});

describe('022 値引きしなかった場合の売上', () => {
  const s = load('022');
  const tq = pairs.reduce((a, p) => a + Number(p.prev.sales), 0);
  it('値引きの56日の売上 25,153,095円、÷1.2 で 約2,096万円、差は約419万円', () => {
    const g = goal(s)[0];
    expect(g.days).toBe(56);
    expect(s.result).toContain(`売上の合計は${n0(g.sales)}円`);
    expect(s.result).toContain(`約${Math.round(Number(g.base_sales) / 1e4).toLocaleString('ja-JP')}万円（表では${Number(g.base_sales).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}円）`);
    const gain = Number(g.sales) - Number(g.base_sales);
    expect(s.result).toContain(`約${Math.round(gain / 1e4)}万円`);
    expect(Math.round(gain / 1e4)).toBe(419);
    expect(load('024').reveal).toContain(`8週で約${Math.round(gain / 1e4)}万円`);
  });
  it('メーカーの約978万円のうち、残りの約559万円は気温などの分。見積もり 約2,096万円は前の週 約1,537万円より約36%多い', () => {
    const g = goal(s)[0];
    const maker = Number(g.sales) - tq;
    expect(s.reveal).toContain(`（${n0(g.sales)}円−${n0(tq)}円）`);
    expect(s.predict[0].type === 'choice' && s.predict[0].prompt).toContain(`約${Math.round(maker / 1e4)}万円`);
    expect(s.reveal).toContain(`約${Math.round((Number(g.sales) - Number(g.base_sales)) / 1e4)}万円で、半分にもなりません`);
    expect((Number(g.sales) - Number(g.base_sales)) / maker).toBeLessThan(0.5);
    expect(s.reveal).toContain(`残りの約${Math.round((Number(g.base_sales) - tq) / 1e4)}万円`);
    expect(s.reveal).toContain(`約${Math.round(Number(g.base_sales) / 1e4).toLocaleString('ja-JP')}万円）は、前の週の合計（約${Math.round(tq / 1e4).toLocaleString('ja-JP')}万円）より${pct(Number(g.base_sales) / tq - 1)}多く`);
    expect(pct(Number(g.base_sales) / tq - 1)).toBe('約36%');
  });
});

describe('023 1枚の図', () => {
  const s = load('023');
  it('最高気温20℃以上の419日のうち値引きの56日、そのうち43日は30℃以上', () => {
    const g = goal(s);
    expect(g).toHaveLength(419);
    const p = g.filter((r) => r.promo === 1);
    expect(p).toHaveLength(56);
    expect(p.filter((r) => Number(r.temp_max) >= 30)).toHaveLength(43);
    expect(s.result).toContain('419日のうち、値引きの56日');
    expect(s.result).toContain('43日は最高気温30℃以上');
  });
  it('点の数は図に描ける数（3,000）より少なく、色は2つ（0 と 1）', () => {
    const g = goal(s);
    expect(new Set(g.map((r) => r.promo))).toEqual(new Set([0, 1]));
    expect((s.work as ExploreWork).saveFigure).toBe(true);
  });
});

describe('024 値引きのない週どうし', () => {
  const s = load('024');
  it('6月17〜23日 1,598,779円・26.9℃、24〜30日 2,005,222円・29.7℃で約25%多い。どちらも値引きなし', () => {
    const a = first(s)[0], b = goal(s)[0];
    expect(s.result).toContain(`売上は${n0(a.sales)}円で、最高気温の平均は${Number(a.avg_tmax).toFixed(1)}℃`);
    expect(s.result).toContain(`6月24日〜30日は${n0(b.sales)}円で、${Number(b.avg_tmax).toFixed(1)}℃`);
    expect(s.result).toContain(`${pct(Number(b.sales) / Number(a.sales) - 1)}多く売れて`);
    expect(pct(Number(b.sales) / Number(a.sales) - 1)).toBe('約25%');
    expect(run({ filter: [ICE, ...range('2024-06-17', '2024-06-30'), { col: 'promo', op: '==', value: 1 }], summarize: SUM })[0].days).toBe(0);
  });
});
