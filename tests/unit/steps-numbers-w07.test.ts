import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Agg, Filter, Pipeline, Row } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';
import { fmt } from '../../src/content/format';

// 第7回（049〜056）の本文に書いた数値を、shifts.csv・shifts_minwage.csv・min_wage.csv・receipts.csv から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const csv = (f: string) => parseCsv(readFileSync(`public/data/${f}`, 'utf8'));
const DATA: Record<string, Row[]> = {
  'shifts.csv': csv('shifts.csv'),
  'shifts_minwage.csv': csv('shifts_minwage.csv'),
  'min_wage.csv': csv('min_wage.csv'),
};
const shifts = DATA['shifts.csv'];
const smw = DATA['shifts_minwage.csv'];
const mw = DATA['min_wage.csv'];
const receipts = csv('receipts.csv');
const work = (s: Step) => s.work as ExploreWork;
const goal = (s: Step) => runPipeline(DATA[work(s).data], work(s).goal!);
const first = (s: Step) => runPipeline(DATA[work(s).data], work(s).pipeline);
const eq = (col: string, value: string | number): Filter => ({ col, op: '==', value });
const N: Agg = { col: 'staff_id', fn: 'count', as: 'n' };
const one = (rows: Row[], p: Pipeline, col: string) => Number(runPipeline(rows, p)[0][col]);
const sum = (rows: Row[], col: string, p: Pipeline = {}) => one(rows, { ...p, summarize: [{ col, fn: 'sum', as: 'v' }] }, 'v');
const mean = (rows: Row[], col: string, p: Pipeline = {}) => one(rows, { ...p, summarize: [{ col, fn: 'mean', as: 'v' }] }, 'v');
const cnt = (rows: Row[], filter: Filter[]) => one(rows, { filter, summarize: [N] }, 'n');
const fmtN = (v: number) => v.toLocaleString('ja-JP');
const man = (v: number) => `約${fmtN(Math.round(v / 10000))}万円`;
const yen0 = (v: number) => `約${fmtN(Math.round(v))}円`;
const pct1 = (a: number, b: number) => `約${((a / b - 1) * 100).toFixed(1)}%`;
const all = (s: Step) => [s.request.text, s.result, s.reveal, ...s.check.flatMap((q) => [q.question, ...q.options.map((o) => o.text + o.why)])].join('\n');
const IDS = ['049', '050', '051', '052', '053', '054', '055', '056'];
const PREFS = ['東京都', '神奈川県', '埼玉県', '千葉県'] as const;
const mwOf = (pref: string, fy: number) => mw.find((r) => r.prefecture === pref && r.fiscal_year === fy)!;
const month = (m: string): Filter[] => [{ col: 'date', op: '>=', value: `2025-${m}-01` }, { col: 'date', op: '<=', value: `2025-${m}-31` }];
const PAY = { as: 'pay', expr: 'hourly_wage_yen * hours' };
const PAY2 = { as: 'pay2', expr: 'hourly_wage_yen * (hours + 0.25 * night_hours)' };
const pay2Sum = (filter: Filter[] = []) => sum(shifts, 'pay2', { filter, mutate: [PAY2] });

describe('第7回の共通', () => {
  it('依頼は人事部の課長。色分けは使わない', () => {
    for (const id of IDS) {
      const s = load(id);
      expect(s.request.from).toBe('人事部の課長');
      expect(work(s).goal?.chart?.color).toBeUndefined();
    }
  });
  it('shifts は全20店・2025-09-01〜11-30（91日）の11,578行で、shifts_minwage と同じ行。hours は6、night_hours は夕1・深夜6', () => {
    expect(shifts).toHaveLength(11578);
    expect(smw).toHaveLength(11578);
    shifts.forEach((r, i) => { for (const k of Object.keys(r)) expect(smw[i][k]).toBe(r[k]); });
    const dates = runPipeline(shifts, { group: ['date'], summarize: [N] });
    expect(dates).toHaveLength(91);
    expect([dates[0].date, dates[90].date]).toEqual(['2025-09-01', '2025-11-30']);
    expect(runPipeline(shifts, { group: ['store_id'], summarize: [N] })).toHaveLength(20);
    const night: Record<string, number> = { 朝: 0, 昼: 0, 夕: 1, 深夜: 6 };
    const time: Record<string, [string, string]> = { 朝: ['05:00', '11:00'], 昼: ['11:00', '17:00'], 夕: ['17:00', '23:00'], 深夜: ['23:00', '05:00'] };
    for (const r of shifts) {
      expect(r.hours).toBe(6);
      expect(r.night_hours).toBe(night[String(r.shift)]);
      expect([r.start_time, r.end_time]).toEqual(time[String(r.shift)]);
      expect(String(r.staff_id)).toMatch(/^ST\d{3}$/);
    }
    expect(load('049').request.text).toContain('2025年9月1日〜11月30日（91日）');
  });
});

describe('049 1日の勤務の数', () => {
  const s = load('049');
  const g = goal(s);
  it('S01 は9月1日8回分、91日とも6〜8回分（7回分54日・6回分20日・8回分17日）、合計634回分、1日あたり約7回分', () => {
    expect(first(s)[0].n).toBe(634);
    expect(g).toHaveLength(91);
    expect(g[0]).toEqual({ date: '2025-09-01', n: 8 });
    const days = (k: number) => g.filter((r) => r.n === k).length;
    expect([days(6), days(7), days(8)]).toEqual([20, 54, 17]);
    expect(g.every((r) => Number(r.n) >= 6 && Number(r.n) <= 8)).toBe(true);
    expect(s.result).toContain('どの日も6〜8回分で、7回分の日が54日といちばん多く、6回分が20日、8回分が17日');
    expect(s.result).toContain('91日の合計は634回分');
    expect(Math.round(634 / 91)).toBe(7);
  });
  it('同じ人は1日に1回だけ。S01 は17人で1人あたり約37日。date（勤務を始めた日）で数えると最長6日。深夜の勤務は翌朝まで続くことも書き添える', () => {
    const perDay = runPipeline(shifts, { group: ['date', 'staff_id'], summarize: [N] });
    expect(perDay.every((r) => r.n === 1)).toBe(true);
    const staff = runPipeline(shifts, { filter: [eq('store_id', 'S01')], group: ['staff_id'], summarize: [N] });
    expect(staff).toHaveLength(17);
    expect(Math.round(634 / 17)).toBe(37);
    expect(s.reveal).toContain('17人でした。1人あたり約37日');
    const byStaff = new Map<string, string[]>();
    for (const r of runPipeline(shifts, { arrange: [{ col: 'staff_id' }, { col: 'date' }] })) {
      const k = String(r.staff_id);
      byStaff.set(k, [...(byStaff.get(k) ?? []), String(r.date)]);
    }
    let longest = 0;
    for (const ds of byStaff.values()) {
      let run = 1;
      for (let i = 1; i < ds.length; i++) {
        run = (Date.parse(ds[i]) - Date.parse(ds[i - 1])) / 86400000 === 1 ? run + 1 : 1;
        longest = Math.max(longest, run);
      }
    }
    expect(longest).toBe(6);
    expect(s.reveal).toContain('date（勤務を始めた日）で数えると、全店のどのスタッフも、続けて勤務したのは最長6日');
    expect(s.reveal).toContain('勤務の終わりの時刻まで見て確かめる必要があります');
    expect(s.reveal).not.toContain('7日続けて勤務した人はいません');
  });
});

describe('050 時間帯ごとの勤務と会計', () => {
  const s = load('050');
  const g = goal(s);
  const band = (h: number) => (h >= 5 && h <= 10 ? '朝' : h >= 11 && h <= 16 ? '昼' : h >= 17 && h <= 22 ? '夕' : '深夜');
  const rc: Record<string, number> = { 朝: 0, 昼: 0, 夕: 0, 深夜: 0 };
  for (const r of receipts) rc[band(Number(r.hour))]++;
  it('依頼の会計の数（receipts を時間帯で数え直した値）', () => {
    expect(runPipeline(receipts, { group: ['store_id'], summarize: [{ col: 'receipt_id', fn: 'count', as: 'n' }] }).map((r) => r.store_id)).toEqual(['S01', 'S04', 'S06', 'S16']);
    expect(rc).toEqual({ 朝: 6088, 昼: 8920, 夕: 7527, 深夜: 1001 });
    expect(s.request.text).toContain('朝（5〜10時台）：6,088回');
    expect(s.request.text).toContain('昼（11〜16時台）：8,920回');
    expect(s.request.text).toContain('夕（17〜22時台）：7,527回');
    expect(s.request.text).toContain('深夜（23〜4時台）：1,001回');
  });
  it('勤務は昼57・夕50・朝39・深夜28回分で、会計と同じ順', () => {
    expect(g.map((r) => [r.shift, r.n])).toEqual([['昼', 57], ['夕', 50], ['朝', 39], ['深夜', 28]]);
    expect(s.result).toContain('{{answer}}で57回分');
    expect(s.result).toContain('夕の50回分、朝の39回分');
    expect(s.result).toContain('深夜の28回分');
    expect(Object.entries(rc).sort((a, b) => b[1] - a[1]).map((x) => x[0])).toEqual(g.map((r) => r.shift));
  });
  it('1回分あたりの会計は朝約156・昼約156・夕約151・深夜約36回。深夜は4店×7日で毎晩1人', () => {
    const per = (k: string) => Math.round(rc[k] / Number(g.find((r) => r.shift === k)!.n));
    expect([per('朝'), per('昼'), per('夕'), per('深夜')]).toEqual([156, 156, 151, 36]);
    expect(s.reveal).toContain('朝が約156回、昼が約156回、夕が約151回');
    expect(s.reveal).toContain('約36回');
    const nightly = runPipeline(shifts, { filter: [eq('shift', '深夜')], group: ['date', 'store_id'], summarize: [N] });
    expect(nightly).toHaveLength(91 * 20);
    expect(nightly.every((r) => r.n === 1)).toBe(true);
    expect(all(s)).toContain('約156回');
  });
});

describe('051 時給×時間', () => {
  const s = load('051');
  const g = goal(s);
  const total = sum(shifts, 'pay', { mutate: [PAY] });
  it('3か月の合計は86,842,320円（約8,684万円）、11,578回分・69,468時間、1回あたり約7,501円', () => {
    expect(first(s)[0]).toEqual({ n: 11578, hours_total: 69468 });
    expect(g[0].total).toBe(86842320);
    expect(total).toBe(86842320);
    expect(s.result).toContain(`{{answer}}円（${man(total)}）`);
    expect(man(total)).toBe('約8,684万円');
    expect(s.result).toContain('勤務は11,578回分、働いた時間は69,468時間');
    expect(yen0(total / 11578)).toBe('約7,501円');
    expect(s.result).toContain('平均約7,501円');
    expect(s.check[1].question).toContain('約8,684万円');
  });
});

describe('052 深夜の割増', () => {
  const s = load('052');
  const g = goal(s);
  it('割増は4,440,152.5円（約444万円）、合計91,282,472.5円（約9,128万円）で約5.1%多い', () => {
    expect(first(s)[0].total).toBe(86842320);
    expect(g[0].night_total).toBe(4440152.5);
    expect(fmt(g[0].night_total)).toBe('4,440,152.5');
    expect(s.result).toContain('{{answer}}円（約444万円）');
    expect(man(4440152.5)).toBe('約444万円');
    const t2 = pay2Sum();
    expect(t2).toBe(91282472.5);
    expect(Number(g[0].total) + Number(g[0].night_total)).toBe(t2);
    expect(s.result).toContain('total の86,842,320円と合わせると91,282,472.5円（約9,128万円）');
    expect(pct1(t2, 86842320)).toBe('約5.1%');
    expect(s.result).toContain('約5.1%多く');
    expect(s.predict[0].type === 'number' && s.predict[0].prompt).toContain('約8,684万円');
  });
  it('深夜の時間は14,229時間で、69,468時間の約20%', () => {
    const nh = sum(shifts, 'night_hours');
    expect(nh).toBe(14229);
    expect(Math.round((nh / 69468) * 100)).toBe(20);
    expect(s.reveal).toContain('69,468時間のうち、22時〜翌5時の時間は14,229時間で、約20%');
    expect(s.reveal).toContain('約444万円少なく');
  });
});

describe('053 1都3県の最低賃金', () => {
  const s = load('053');
  const g = goal(s);
  it('min_wage は47都道府県×25年度（2002〜2026）、取得日は2026-12-18', () => {
    expect(mw).toHaveLength(1175);
    expect(runPipeline(mw, { group: ['prefecture'], summarize: [{ col: 'fiscal_year', fn: 'count', as: 'n' }] })).toHaveLength(47);
    expect(one(mw, { summarize: [{ col: 'fiscal_year', fn: 'min', as: 'v' }] }, 'v')).toBe(2002);
    expect(one(mw, { summarize: [{ col: 'fiscal_year', fn: 'max', as: 'v' }] }, 'v')).toBe(2026);
    expect(mw.every((r) => r.retrieved === '2026-12-18')).toBe(true);
    expect(s.request.text).toContain('2002〜2026年度の47都道府県');
    expect(s.request.text).toContain('2026年12月18日取得');
  });
  it('2025年度：東京都1,226円（10月3日）・神奈川県1,225円（10月4日）・埼玉県1,141円（11月1日）・千葉県1,140円（10月3日）。最低は3県の1,023円', () => {
    expect(g).toHaveLength(47);
    expect([g[0].prefecture, g[0].min_wage_yen, g[0].effective_date]).toEqual(['東京都', 1226, '2025-10-03']);
    expect(s.result).toContain('東京都の{{answer}}円で、2025年10月3日から');
    const exp: Record<string, [number, string]> = { 東京都: [1226, '10月3日'], 神奈川県: [1225, '10月4日'], 埼玉県: [1141, '11月1日'], 千葉県: [1140, '10月3日'] };
    for (const p of PREFS) {
      const r = mwOf(p, 2025);
      expect(r.min_wage_yen).toBe(exp[p][0]);
      expect(`${Number(String(r.effective_date).slice(5, 7))}月${Number(String(r.effective_date).slice(8, 10))}日`).toBe(exp[p][1]);
      expect(s.result).toContain(`${p}：${fmtN(exp[p][0])}円（2025年${exp[p][1]}から）`);
    }
    const low = Number(g[g.length - 1].min_wage_yen);
    expect(low).toBe(1023);
    expect(g.filter((r) => r.min_wage_yen === low)).toHaveLength(3);
    expect(s.result).toContain('いちばん低いのは3つの県で1,023円、東京都とは203円の差');
    expect(1226 - low).toBe(203);
    expect(1226 - 1141).toBe(85);
    expect(s.reveal).toContain('東京都と埼玉県で85円の差');
  });
  it('2024年度は1,163・1,162・1,078・1,076円で、2025年度は63〜64円上がった', () => {
    const d = PREFS.map((p) => Number(mwOf(p, 2025).min_wage_yen) - Number(mwOf(p, 2024).min_wage_yen));
    expect(PREFS.map((p) => mwOf(p, 2024).min_wage_yen)).toEqual([1163, 1162, 1078, 1076]);
    expect(Math.min(...d)).toBe(63);
    expect(Math.max(...d)).toBe(64);
    expect(s.reveal).toContain('東京都1,163円・神奈川県1,162円・埼玉県1,078円・千葉県1,076円で、2025年度はそこから63〜64円');
    // 確認問題：S13 は埼玉県
    expect(smw.find((r) => r.store_id === 'S13')!.prefecture).toBe('埼玉県');
    expect(smw.find((r) => r.store_id === 'S13' && r.date === '2025-10-15')!.min_wage_yen).toBe(1078);
  });
});

describe('054 最低賃金を下回る時給', () => {
  const s = load('054');
  const g = goal(s);
  it('gap の最小は30円で、マイナスはない。ちょうど30円は128回分', () => {
    expect(first(s)).toHaveLength(10);
    expect(g[0].gap).toBe(30);
    const all30 = one(smw, { mutate: [{ as: 'gap', expr: 'hourly_wage_yen - min_wage_yen' }], summarize: [{ col: 'gap', fn: 'min', as: 'v' }] }, 'v');
    expect(all30).toBe(30);
    const exactly30 = runPipeline(smw, { mutate: [{ as: 'gap', expr: 'hourly_wage_yen - min_wage_yen' }] }).filter((r) => r.gap === 30).length;
    expect(exactly30).toBe(128);
    expect(s.result).toContain('ちょうど30円の勤務は128回分');
    expect(s.result).toContain('11,578回分のすべてで');
  });
  it('2025年度の額とすべて比べると1,354回分が下回るが、どれも発効日より前', () => {
    let below = 0, beforeEff = 0;
    for (const p of PREFS) {
      const m = mwOf(p, 2025);
      const f: Filter[] = [eq('prefecture', p), { col: 'hourly_wage_yen', op: '<', value: Number(m.min_wage_yen) }];
      below += cnt(smw, f);
      beforeEff += cnt(smw, [...f, { col: 'date', op: '<', value: String(m.effective_date) }]);
      // その日の最低賃金は、発効日の前は2024年度、後は2025年度
      expect(cnt(smw, [eq('prefecture', p), { col: 'date', op: '<', value: String(m.effective_date) }, { col: 'min_wage_yen', op: '!=', value: Number(mwOf(p, 2024).min_wage_yen) }])).toBe(0);
      expect(cnt(smw, [eq('prefecture', p), { col: 'date', op: '>=', value: String(m.effective_date) }, { col: 'min_wage_yen', op: '!=', value: Number(m.min_wage_yen) }])).toBe(0);
    }
    expect(below).toBe(1354);
    expect(beforeEff).toBe(1354);
    expect(s.reveal).toContain('1,354回分の勤務');
    // 確認問題：東京都の9月20日は1,163円
    expect(smw.find((r) => r.prefecture === '東京都' && r.date === '2025-09-20')!.min_wage_yen).toBe(1163);
  });
});

describe('055 平均の時給の動き', () => {
  const s = load('055');
  const g = goal(s);
  const at = (d: string) => Number(g.find((r) => r.date === d)!.avg_wage);
  const monthMean = (m: string, extra: Filter[] = []) => mean(smw, 'hourly_wage_yen', { filter: [...month(m), ...extra] });
  it('埼玉県は10月31日まで横ばいで、11月1日に上がる。東京都は10月3日に上がる', () => {
    expect(g).toHaveLength(91);
    const jump = (rows: Row[]) => {
      let best = '', d = -Infinity;
      for (let i = 1; i < rows.length; i++) {
        const x = Number(rows[i].avg_wage) - Number(rows[i - 1].avg_wage);
        if (x > d) { d = x; best = String(rows[i].date); }
      }
      return best;
    };
    expect(jump(g)).toBe('2025-11-01');
    expect(jump(first(s))).toBe('2025-10-03');
    // 10月31日までの日ごとの平均は、9月1日から ±20円の中（横ばい）、11月は9月の平均より50円以上高い
    const sept = monthMean('09', [eq('prefecture', '埼玉県')]);
    for (const r of g) {
      if (String(r.date) <= '2025-10-31') expect(Math.abs(Number(r.avg_wage) - sept)).toBeLessThan(25);
      else expect(Number(r.avg_wage) - sept).toBeGreaterThan(50);
    }
    expect(at('2025-11-01') - at('2025-10-31')).toBeGreaterThan(50);
  });
  it('月の平均：埼玉県 約1,162円→約1,233円、全店 約1,214円→約1,277円（約63円）、10月は約1,259円', () => {
    expect(yen0(monthMean('09', [eq('prefecture', '埼玉県')]))).toBe('約1,162円');
    expect(yen0(monthMean('11', [eq('prefecture', '埼玉県')]))).toBe('約1,233円');
    expect(s.result).toContain('9月の約1,162円から11月の約1,233円');
    expect(yen0(monthMean('09'))).toBe('約1,214円');
    expect(yen0(monthMean('11'))).toBe('約1,277円');
    expect(Math.round(monthMean('11') - monthMean('09'))).toBe(63);
    expect(s.result).toContain('9月の約1,214円から11月の約1,277円へ、約63円上がりました');
    expect(yen0(monthMean('10'))).toBe('約1,259円');
    expect(s.reveal).toContain('約1,259円');
    expect(s.check[0].question).toContain('約1,259円）が、9月（約1,214円）と11月（約1,277円）の間の値');
  });
  it('時給の決まり：最低賃金＋30円＋0〜100円を10円単位に切り上げ（gap は30〜139円）', () => {
    for (const r of smw) {
      const w = Number(r.hourly_wage_yen), m = Number(r.min_wage_yen);
      expect(w % 10).toBe(0);
      expect(w - m).toBeGreaterThanOrEqual(30);
      expect(w).toBeLessThanOrEqual(Math.ceil((m + 130) / 10) * 10);
    }
  });
});

describe('056 来年度の見込み', () => {
  const s = load('056');
  const g = goal(s);
  const nov: Filter[] = [{ col: 'date', op: '>=', value: '2025-11-01' }];
  const H = { as: 'h', expr: 'hours + 0.25 * night_hours' };
  const next = (inc: number) => sum(shifts, 'p', { filter: nov, mutate: [H, { as: 'p', expr: `(hourly_wage_yen + ${inc}) * h` }] });
  it('11月から先は、1都3県すべて2025年度の最低賃金が効いている', () => {
    for (const p of PREFS) expect(cnt(smw, [...nov, eq('prefecture', p), { col: 'min_wage_yen', op: '!=', value: Number(mwOf(p, 2025).min_wage_yen) }])).toBe(0);
    expect(runPipeline(shifts, { filter: nov, group: ['date'], summarize: [N] })).toHaveLength(30);
  });
  it('11月は約3,083万円、63円上がると約3,235万円（約4.9%、約152万円）。54円なら約4.2%', () => {
    const base = Number(first(s)[0].total);
    expect(base).toBe(pay2Sum(nov));
    expect(man(base)).toBe('約3,083万円');
    expect(Number(g[0].total)).toBe(base);
    const n63 = Number(g[0].next_total);
    expect(n63).toBeCloseTo(next(63), 6);
    expect(man(n63)).toBe('約3,235万円');
    expect(pct1(n63, base)).toBe('約4.9%');
    expect(man(n63 - base)).toBe('約152万円');
    expect(s.result).toContain('約3,083万円で、時給が63円上がると約3,235万円');
    expect(s.result).toContain('約4.9%の増加で、1か月あたり約152万円');
    expect(pct1(next(54), base)).toBe('約4.2%');
    expect(s.reveal).toContain('約4.2%');
    expect(all(s)).toContain('4.9%');
  });
  it('2026年度の1都3県は1,280・1,279・1,196・1,195円で、上がり幅は54〜55円', () => {
    expect(PREFS.map((p) => mwOf(p, 2026).min_wage_yen)).toEqual([1280, 1279, 1196, 1195]);
    const d = PREFS.map((p) => Number(mwOf(p, 2026).min_wage_yen) - Number(mwOf(p, 2025).min_wage_yen));
    expect([Math.min(...d), Math.max(...d)]).toEqual([54, 55]);
    expect(s.reveal).toContain('東京都1,280円・神奈川県1,279円・埼玉県1,196円・千葉県1,195円で、上がり幅は54〜55円');
    expect(s.request.text).toContain('63〜64円上がりました。ここでは63円');
  });
  it('分析カードは weeks.json と同じ文で、確認の約444万円（約5.1%）は 052 と同じ', () => {
    const weeks = JSON.parse(readFileSync('content/weeks.json', 'utf8'));
    expect(s.card).toBe(weeks.weeks.find((w: { id: number }) => w.id === 7).card);
    expect(man(pay2Sum() - 86842320)).toBe('約444万円');
    expect(s.check[1].options[0].why).toContain('約444万円（約5.1%）');
  });
});
