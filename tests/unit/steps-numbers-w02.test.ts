import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Filter, Pipeline, Row } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';
import { niceTicks } from '../../src/components/Chart';

// 第2回（009〜016）の本文に書いた数値を、items_weather.csv から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const rows = parseCsv(readFileSync('public/data/items_weather.csv', 'utf8'));
const run = (p: Pipeline) => runPipeline(rows, p);
const all = (s: Step) => [s.request.text, JSON.stringify(s.predict), s.result, s.reveal, s.name?.definition ?? '', ...s.check.flatMap((q) => [q.question, ...q.options.map((o) => o.text + o.why)])].join('\n');
const n0 = (v: unknown) => Math.round(Number(v)).toLocaleString('ja-JP');
const HC: Filter = { col: 'item', op: '==', value: 'ホットコーヒー' };
const T79: Filter[] = [{ col: 'temp_mean', op: '>=', value: 7 }, { col: 'temp_mean', op: '<=', value: 9 }];
const WD: Filter[] = [{ col: 'holiday', op: '==', value: 0 }, { col: 'weekday', op: '!=', value: '土' }, { col: 'weekday', op: '!=', value: '日' }];
const AVG = [{ col: 'qty', fn: 'mean' as const, as: 'avg_qty' }, { col: 'qty', fn: 'count' as const, as: 'days' }];
const avg = (filter: Filter[]) => run({ filter, summarize: AVG })[0];
const qtys = (filter: Filter[]) => run({ filter }).map((r) => Number(r.qty));
const mean = (vs: number[]) => vs.reduce((a, b) => a + b, 0) / vs.length;
const corr = (rs: Row[], x: string, y: string) => {
  const a = rs.map((r) => Number(r[x])), b = rs.map((r) => Number(r[y]));
  const ma = mean(a), mb = mean(b);
  let sab = 0, saa = 0, sbb = 0;
  a.forEach((v, i) => { sab += (v - ma) * (b[i] - mb); saa += (v - ma) ** 2; sbb += (b[i] - mb) ** 2; });
  return sab / Math.sqrt(saa * sbb);
};
const allHc = avg([HC]);

describe('第2回の共通', () => {
  it('8ステップとも items_weather.csv を使い、依頼は店舗運営部の課長', () => {
    for (let i = 9; i <= 16; i++) {
      const s = load(String(i).padStart(3, '0'));
      expect((s.work as ExploreWork).data).toBe('items_weather.csv');
      expect(s.request.from).toBe('店舗運営部の課長');
    }
  });
  it('ホットコーヒーは731日分で、2年分の平均は約892杯（009・012・015）', () => {
    expect(allHc.days).toBe(731);
    expect(n0(allHc.avg_qty)).toBe('892');
    for (const id of ['009', '012', '015']) expect(all(load(id))).toContain('約892杯');
  });
});

describe('009 杯数の分かれ方', () => {
  const s = load('009');
  const q = qtys([HC]);
  // Chart の buildHist と同じ区切り（niceTicks で10個ほどに区切る）
  const lo = Math.min(...q), hi = Math.max(...q);
  const edges = niceTicks(lo, hi, 10);
  const w = edges[1] - edges[0];
  const bins = new Array(edges.length - 1).fill(0) as number[];
  for (const v of q) bins[Math.min(bins.length - 1, Math.max(0, Math.floor((v - edges[0]) / w)))]++;
  const at = (from: number) => bins[edges.indexOf(from)];
  it('棒は200杯ごとで、山は400〜600杯（237日）と1,400〜1,600杯（95日）の2つ', () => {
    expect(w).toBe(200);
    expect(at(400)).toBe(237);
    expect(at(1400)).toBe(95);
    expect(Math.max(...bins)).toBe(237);
    // 1,400〜1,600 は両隣より多い（2つ目の山）
    expect(at(1400)).toBeGreaterThan(at(1200));
    expect(at(1400)).toBeGreaterThan(at(1600));
    expect(s.result).toContain('400〜600杯の幅（237日）');
    expect(s.result).toContain('1,400〜1,600杯の幅（95日）');
  });
  it('平均の約892杯が入る800〜1,000杯の幅は60日で、谷にあたる', () => {
    expect(at(800)).toBe(60);
    expect(at(800)).toBeLessThan(at(400));
    expect(at(800)).toBeLessThan(at(1400));
    expect(s.result).toContain('800〜1,000杯の幅は60日');
  });
  it('2つの山の日の平均気温の平均は 25.5℃ と 7.7℃', () => {
    const t = (a: number, b: number) => run({ filter: [HC, { col: 'qty', op: '>=', value: a }, { col: 'qty', op: '<', value: b }], summarize: [{ col: 'temp_mean', fn: 'mean', as: 't' }, { col: 'qty', fn: 'count', as: 'n' }] })[0];
    expect(t(400, 600).n).toBe(237);
    expect(Number(t(400, 600).t).toFixed(1)).toBe('25.5');
    expect(Number(t(1400, 1600).t).toFixed(1)).toBe('7.7');
    expect(s.reveal).toContain('237日は、平均気温の平均が25.5℃');
    expect(s.reveal).toContain('95日は、平均気温の平均が7.7℃');
  });
});

describe('010 気温と杯数の点の図', () => {
  const s = load('010');
  it('731個の点。10℃未満の201日は約1,516杯、25℃以上の183日は約424杯で、3倍以上', () => {
    const cold = avg([HC, { col: 'temp_mean', op: '<', value: 10 }]);
    const hot = avg([HC, { col: 'temp_mean', op: '>=', value: 25 }]);
    expect(cold.days).toBe(201);
    expect(hot.days).toBe(183);
    expect(s.result).toContain(`10℃未満の201日は平均約${n0(cold.avg_qty)}杯`);
    expect(s.result).toContain(`25℃以上の183日は平均約${n0(hot.avg_qty)}杯`);
    expect(Number(cold.avg_qty) / Number(hot.avg_qty)).toBeGreaterThan(3);
    expect(s.reveal).toContain('731個の点');
  });
});

describe('011 杯数が増え始める気温', () => {
  const s = load('011');
  const w = s.work as ExploreWork;
  const band = (a: number, b: number) => avg([HC, { col: 'temp_mean', op: '>=', value: a }, { col: 'temp_mean', op: '<', value: b }]);
  it('最初の表は26℃以上の173日（約423杯）、goal は22℃以上26℃未満の78日（約434杯）', () => {
    const first = runPipeline(rows, w.pipeline)[0];
    const goal = runPipeline(rows, w.goal!)[0];
    expect(first.days).toBe(173);
    expect(goal.days).toBe(78);
    expect(s.result).toContain(`78日の平均は約${n0(goal.avg_qty)}杯`);
    expect(s.result).toContain(`173日の平均（約${n0(first.avg_qty)}杯）`);
  });
  it('22℃台〜29℃台の1℃ごとの平均は約415〜457杯', () => {
    const vs = [22, 23, 24, 25, 26, 27, 28, 29].map((t) => Number(band(t, t + 1).avg_qty));
    expect(n0(Math.min(...vs))).toBe('415');
    expect(n0(Math.max(...vs))).toBe('457');
    expect(s.reveal).toContain('約415〜457杯');
    expect(s.check[0].options[0].why).toContain('約415〜457杯');
  });
  it('21℃台 約460杯、20℃台 約552杯、18℃台 約681杯、15℃台 約921杯', () => {
    for (const [t, v] of [[21, '460'], [20, '552'], [18, '681'], [15, '921']] as const) {
      expect(n0(band(t, t + 1).avg_qty)).toBe(v);
      expect(s.reveal).toContain(`${t}℃台で約${Number(v).toLocaleString('ja-JP')}杯`);
    }
  });
  it('暑い日にも約420杯（22℃以上の日の平均）', () => {
    expect(Math.abs(Number(avg([HC, { col: 'temp_mean', op: '>=', value: 22 }]).avg_qty) - 420)).toBeLessThan(10);
    expect(s.reveal).toContain('約420杯');
  });
});

describe('012 似た気温の日だけの平均', () => {
  const s = load('012');
  const w = s.work as ExploreWork;
  it('最初の表は731日の平均、goal は7〜9℃の76日で約1,468杯', () => {
    expect(runPipeline(rows, w.pipeline)[0].days).toBe(731);
    const g = runPipeline(rows, w.goal!)[0];
    expect(g.days).toBe(76);
    expect(s.result).toContain(`76日の平均は約${n0(g.avg_qty)}杯`);
    expect(n0(g.avg_qty)).toBe('1,468');
  });
  it('2年分の平均の約1.6倍で、約576杯少なく見積もることになる', () => {
    const g = avg([HC, ...T79]);
    expect((Number(g.avg_qty) / Number(allHc.avg_qty)).toFixed(1)).toBe('1.6');
    expect(s.result).toContain('約1.6倍');
    expect(s.reveal).toContain(`約${n0(Number(g.avg_qty) - Number(allHc.avg_qty))}杯も少なく`);
  });
  it('2026年1月8日は木曜日', () => {
    expect(new Date('2026-01-08T00:00:00Z').getUTCDay()).toBe(4);
  });
});

describe('013 平日と土日・祝日', () => {
  const s = load('013');
  const w = s.work as ExploreWork;
  const r = runPipeline(rows, w.goal!);
  it('上位4行は祝日でない金・木・水・火で約1,485〜1,594杯', () => {
    expect(r.slice(0, 4).map((x) => `${x.holiday}${x.weekday}`)).toEqual(['0金', '0木', '0水', '0火']);
    expect(n0(r[3].avg_qty)).toBe('1,485');
    expect(n0(r[0].avg_qty)).toBe('1,594');
    expect(s.result).toContain('約1,485〜1,594杯');
  });
  it('祝日でない土曜（約1,360杯）・日曜（約1,286杯）は、祝日でない月〜金のどの曜日より少ない', () => {
    const get = (h: number, d: string) => r.find((x) => x.holiday === h && x.weekday === d)!;
    expect(s.result).toContain(`土曜（約${n0(get(0, '土').avg_qty)}杯）`);
    expect(s.result).toContain(`日曜（約${n0(get(0, '日').avg_qty)}杯）`);
    const weekdayMin = Math.min(...['月', '火', '水', '木', '金'].map((d) => Number(get(0, d).avg_qty)));
    expect(Number(get(0, '土').avg_qty)).toBeLessThan(weekdayMin);
    expect(Number(get(0, '日').avg_qty)).toBeLessThan(weekdayMin);
  });
  it('平日55日は約1,526杯、土日・祝日21日は約1,318杯、差は約208杯（約14%）、012 より約57杯多い', () => {
    const wd = avg([HC, ...T79, ...WD]);
    const we = qtys([HC, ...T79]).length - Number(wd.days);
    const all79 = avg([HC, ...T79]);
    const weMean = (Number(all79.avg_qty) * Number(all79.days) - Number(wd.avg_qty) * Number(wd.days)) / we;
    expect(wd.days).toBe(55);
    expect(we).toBe(21);
    expect(s.reveal).toContain(`55日をまとめると平均は約${n0(wd.avg_qty)}杯`);
    expect(s.reveal).toContain(`21日をまとめると約${n0(weMean)}杯`);
    const diff = Number(wd.avg_qty) - weMean;
    expect(s.reveal).toContain(`約${n0(diff)}杯（約${Math.round((diff / Number(wd.avg_qty)) * 100)}%）`);
    expect(s.reveal).toContain(`約${n0(Number(wd.avg_qty) - Number(all79.avg_qty))}杯少なく`);
    expect(n0(wd.avg_qty)).toBe('1,526');
  });
  it('祝日の水曜日は2日（うち1日は元日）', () => {
    const d = run({ filter: [HC, ...T79, { col: 'holiday', op: '==', value: 1 }, { col: 'weekday', op: '==', value: '水' }] }).map((x) => x.date);
    expect(d).toEqual(['2024-03-20', '2025-01-01']);
    expect(s.check[1].question).toContain('祝日の水曜日は2日');
  });
});

describe('014 気温で売れ方が変わる品目', () => {
  const s = load('014');
  const it_ = (name: string) => run({ filter: [{ col: 'item', op: '==', value: name }] });
  it('からあげは377〜905個の帯', () => {
    const q = it_('からあげ').map((r) => Number(r.qty));
    expect(Math.min(...q)).toBe(377);
    expect(Math.max(...q)).toBe(905);
    expect(s.result).toContain('377〜905個');
    expect(s.check[1].options[2].why).toContain('377個以上');
  });
  it('おでんは0個の日が246日で、すべて5月〜8月', () => {
    const z = it_('おでん').filter((r) => r.qty === 0);
    expect(z).toHaveLength(246);
    expect([...new Set(z.map((r) => String(r.date).slice(5, 7)))].sort()).toEqual(['05', '06', '07', '08']);
    expect(s.reveal).toContain('246日分');
    expect(s.reveal).toContain('5月〜8月');
  });
  it('平均気温との相関係数：ホットコーヒー−0.93、おでん−0.91、アイスクリーム0.84、からあげ0.19', () => {
    for (const [name, v] of [['ホットコーヒー', '-0.93'], ['おでん', '-0.91'], ['アイスクリーム', '0.84'], ['からあげ', '0.19']] as const) {
      expect(corr(it_(name), 'temp_mean', 'qty').toFixed(2)).toBe(v);
      expect(s.name!.definition).toContain(`${name}${v.replace('-', '−')}`);
    }
  });
});

describe('015 過去の1日を伏せる', () => {
  const s = load('015');
  const w = s.work as ExploreWork;
  const X = '2025-01-15';
  const day = runPipeline(rows, w.goal!)[0];
  const est = avg([HC, ...T79, ...WD, { col: 'date', op: '!=', value: X }]);
  it('伏せる日は水曜日・祝日ではない・7.6℃で、実際は1,672杯', () => {
    expect(runPipeline(rows, w.goal!)).toHaveLength(1);
    expect([day.weekday, day.holiday, day.temp_mean, day.qty]).toEqual(['水', 0, 7.6, 1672]);
    expect(s.request.text).toContain('2025年1月15日（水曜日・祝日ではない・平均気温7.6℃）');
    expect(w.answerFrom).toEqual({ row: 0, col: 'qty' });
  });
  it('この日を除いた54日の平均は約1,523杯で、ずれは約149杯・約9%', () => {
    expect(est.days).toBe(54);
    expect(s.request.text).toContain(`54日の平均は、約${n0(est.avg_qty)}杯`);
    const d = 1672 - Number(est.avg_qty);
    expect(s.result).toContain(`約${n0(d)}杯多く`);
    expect(s.result).toContain(`約${Math.round((d / 1672) * 100)}%少なく`);
    // 予想の正解の幅（50〜200杯）
    expect(d).toBeGreaterThanOrEqual(50);
    expect(d).toBeLessThan(200);
  });
  it('2年分の平均ならずれは約780杯（似た日の平均のずれの5分の1ほど）', () => {
    const d2 = 1672 - Number(allHc.avg_qty);
    expect(Math.round(d2 / 10) * 10).toBe(780);
    expect(s.reveal).toContain('約780杯');
    expect((1672 - Number(est.avg_qty)) / d2).toBeCloseTo(0.2, 1);
  });
  it('似た日の55日のうち、平均の上下1割以内は42日。1,100杯未満の6日はすべて12月29日〜1月3日', () => {
    const q = run({ filter: [HC, ...T79, ...WD] });
    const m = mean(q.map((r) => Number(r.qty)));
    expect(n0(m)).toBe('1,526');
    expect(q.filter((r) => Math.abs(Number(r.qty) - m) <= m * 0.1)).toHaveLength(42);
    expect(s.reveal).toContain('約1,526杯から上下1割以内に入るのは42日');
    const low = q.filter((r) => Number(r.qty) < 1100).map((r) => String(r.date).slice(5));
    expect(low).toHaveLength(6);
    for (const md of low) expect(['12-29', '12-30', '12-31', '01-01', '01-02', '01-03']).toContain(md);
    expect(s.reveal).toContain('1,100杯未満の6日');
  });
});

describe('016 手配数を決める', () => {
  const s = load('016');
  const w = s.work as ExploreWork;
  const q = qtys([HC, ...WD, ...T79]);
  const loss = (order: number) => {
    const short = q.reduce((a, v) => a + Math.max(0, v - order), 0);
    const left = q.reduce((a, v) => a + Math.max(0, order - v), 0);
    return { short, left, days: q.filter((v) => v > order).length, yen: short * 110 + left * 30 };
  };
  it('最初の表は55日、goal（1,526杯より多い日）は36日で半分より多い', () => {
    expect(runPipeline(rows, w.pipeline)[0].days).toBe(55);
    const g = runPipeline(rows, w.goal!)[0];
    expect(g.days).toBe(36);
    expect(Number(g.days)).toBeGreaterThan(55 / 2);
    expect(s.result).toContain('55日のうち');
    expect(w.answerFrom).toEqual({ row: 0, col: 'days' });
  });
  it('売り切れの損は 140−30＝110円', () => {
    expect(s.request.text).toContain('1杯140円');
    expect(s.request.text).toContain('110円（140円−30円）');
  });
  it('1,526杯なら不足3,631杯（399,410円）・余り3,658杯（109,740円）・合計509,150円', () => {
    const l = loss(1526);
    expect(l.short).toBe(3631);
    expect(l.left).toBe(3658);
    expect(l.yen).toBe(509150);
    expect(s.reveal).toContain(`合わせて${l.short.toLocaleString('ja-JP')}杯（もうけを逃した分は${(l.short * 110).toLocaleString('ja-JP')}円）`);
    expect(s.reveal).toContain(`${l.left.toLocaleString('ja-JP')}杯（${(l.left * 30).toLocaleString('ja-JP')}円）`);
    expect(s.reveal).toContain(`${l.yen.toLocaleString('ja-JP')}円でした`);
  });
  it('約1割多い1,680杯なら足りない日は5日、損は286,690円', () => {
    expect(Math.round(1526 * 1.1 / 10) * 10).toBe(1680);
    const l = loss(1680);
    expect(l.days).toBe(5);
    expect(l.yen).toBe(286690);
    expect(l.yen).toBeLessThan(loss(1526).yen);
    expect(s.reveal).toContain('足りなかった日は5日');
    expect(s.reveal).toContain(`${l.yen.toLocaleString('ja-JP')}円まで減ります`);
  });
  it('分析カードは weeks.json と同じ文', () => {
    const wk = JSON.parse(readFileSync('content/weeks.json', 'utf8')).weeks[1];
    expect(s.card).toBe(wk.card);
  });
});
