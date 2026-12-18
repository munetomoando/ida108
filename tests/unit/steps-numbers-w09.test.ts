import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import type { Row } from '../../src/explore/pipeline';
import type { RWork, Step } from '../../src/content/types';
import { fmt } from '../../src/content/format';

// 第9回（065〜072）：配送の記録（deliveries.csv）。本文の数値を CSV から計算して確かめる。
// R の表示（summary は4桁、tibble は有効数字3桁、data.frame は7桁）に合わせた文字列で照合する
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const W = (id: string) => load(id).work as RWork;
const dv = parseCsv(readFileSync('public/data/deliveries.csv', 'utf8'));
const weather = parseCsv(readFileSync('public/data/weather.csv', 'utf8'));
const precip = new Map(weather.map((w) => [String(w.date), Number(w.precip)]));
const truth = JSON.parse(readFileSync('data-raw/truth.json', 'utf8'));

const num = (r: Row, c: string) => Number(r[c]);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const delay = (rs: Row[]) => mean(rs.map((r) => num(r, 'delay_min')));
const late = (rs: Row[], th = 0) => mean(rs.map((r) => (num(r, 'delay_min') > th ? 1 : 0)));
const stock = (rs: Row[]) => mean(rs.map((r) => num(r, 'stockout_items')));
const where = (f: (r: Row) => boolean) => dv.filter(f);
const p3 = (x: number) => x.toPrecision(3);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const diffLines = (a: string, b: string) => {
  const x = a.split('\n'), y = b.split('\n');
  expect(y).toHaveLength(x.length);
  return x.map((l, i) => [l, y[i]]).filter(([u, v]) => u !== v);
};
const edit = (id: string) => {
  const q = W(id).quiz;
  if (q?.kind !== 'edit') throw new Error(`${id} に edit のクイズがありません`);
  return q;
};
const SORA = 'そらいろ物流', KAZE = 'かぜまち運輸', MIZU = 'みずなみ便';
const cell = (slot: string, carrier: string) => where((r) => r.slot === slot && r.carrier === carrier);

describe('065 全体をつかむ', () => {
  const s = load('065');
  const d = dv.map((r) => num(r, 'delay_min')).sort((a, b) => a - b);
  it('21,900便（365日 × 20店 × 3便）', () => {
    expect(dv).toHaveLength(21900);
    expect(new Set(dv.map((r) => r.date)).size).toBe(365);
    expect(new Set(dv.map((r) => r.store_id)).size).toBe(20);
    expect(s.result).toContain('21900');
    expect(s.result).toContain('365日 × 20店 × 1日3便 ＝ 21,900便');
  });
  it('summary の6つの数', () => {
    expect(d[0]).toBe(0);
    expect(d[Math.floor(d.length / 2)]).toBe(0);
    expect(delay(dv).toFixed(3)).toBe('5.032');
    expect(d[d.length - 1]).toBe(322);
    // R の分位点（type 7）：4分の1は 0、4分の3は 3
    const q = (p: number) => { const h = (d.length - 1) * p, lo = Math.floor(h); return d[lo] + (h - lo) * (d[lo + 1] - d[lo]); };
    expect(q(0.25)).toBe(0);
    expect(q(0.75)).toBe(3);
    for (const t of ['最小（Min.）が 0 分', '中央値（Median）が 0 分', '平均（Mean）が 5.032 分', '最大（Max.）が 322 分']) expect(s.result).toContain(t);
    expect(s.reveal).toContain('遅れは 0 分と 3 分');
    expect(W('065').quiz?.kind === 'choice' && W('065').quiz?.question).toContain('5.032');
  });
  it('いちばん長い遅れの便', () => {
    const top = dv.filter((r) => num(r, 'delay_min') === 322);
    expect(top).toHaveLength(1);
    expect([top[0].date, top[0].store_id, top[0].slot, top[0].carrier]).toEqual(['2025-07-06', 'S03', '朝便', SORA]);
    expect(s.result).toContain('2025年7月6日の S03 の朝便（そらいろ物流）');
    expect(322 / 60).toBeGreaterThan(5);
  });
});

describe('066 遅れた便の割合', () => {
  const s = load('066');
  const q = edit('066');
  it('正解は条件の1か所だけ', () => {
    expect(diffLines(W('066').code, q.solution)).toEqual([['  mutate(late = delay_min > 0) |>', '  mutate(late = delay_min >= 30) |>']]);
  });
  it('1分以上：6,569便、0.2999543（約30.0%）', () => {
    const n = dv.filter((r) => num(r, 'delay_min') > 0).length;
    expect(n).toBe(6569);
    expect((n / dv.length).toPrecision(7)).toBe('0.2999543');
    expect(s.result).toContain(`${fmt(n)}便で、share は 0.2999543、つまり約${pct(n / dv.length)}`);
    expect(s.reveal).toContain('6,569 ÷ 21,900 ＝ 0.2999543');
  });
  it('30分以上：998便、0.04557078（約4.6%）', () => {
    const n = dv.filter((r) => num(r, 'delay_min') >= 30).length;
    expect(n).toBe(998);
    expect((n / dv.length).toPrecision(7)).toBe('0.04557078');
    expect(s.result).toContain('998便で、share は 0.04557078（約4.6%）');
    expect(late(dv) / (n / dv.length)).toBeGreaterThan(6);
  });
});

describe('067 会社ごと・便ごと', () => {
  const s = load('067');
  it('正解は group_by の1か所だけ', () => {
    expect(diffLines(W('067').code, edit('067').solution)).toEqual([['  group_by(carrier) |>', '  group_by(slot) |>']]);
  });
  it('会社ごと：そらいろ物流 11.4分（0.436）、ほかの2社は約5分の1', () => {
    const by = (c: string) => where((r) => r.carrier === c);
    expect(s.result).toContain(`そらいろ物流で ${p3(delay(by(SORA)))}分、遅れた便の割合は ${p3(late(by(SORA)))}（${pct(late(by(SORA)))}）`);
    expect(s.result).toContain(`みずなみ便は ${p3(delay(by(MIZU)))}分（${p3(late(by(MIZU)))}）`);
    expect(s.result).toContain(`かぜまち運輸は ${p3(delay(by(KAZE)))}分（${p3(late(by(KAZE)))}）`);
    const r = delay(by(SORA)) / Math.max(delay(by(MIZU)), delay(by(KAZE)));
    expect(r).toBeGreaterThan(4.6);
    expect(r).toBeLessThan(5.4);
    expect(s.result).toContain('ほかの2社の約5倍');
  });
  it('便ごと：朝便 10.5分（0.41）、夜便・昼便 2.31分（0.245）', () => {
    const by = (sl: string) => where((r) => r.slot === sl);
    expect(p3(delay(by('朝便')))).toBe('10.5');
    expect(late(by('朝便'))).toBeCloseTo(0.41, 10);
    expect(s.result).toContain('朝便が 10.5分（0.41）');
    for (const sl of ['昼便', '夜便']) { expect(p3(delay(by(sl)))).toBe('2.31'); expect(p3(late(by(sl)))).toBe('0.245'); }
    expect(s.result).toContain('夜便と昼便がどちらも 2.31分（0.245）');
  });
});

describe('068 便と会社の組', () => {
  const s = load('068');
  const cells = ['朝便', '昼便', '夜便'].flatMap((sl) => [SORA, KAZE, MIZU].map((c) => ({ sl, c, m: delay(cell(sl, c)), l: late(cell(sl, c)), n: cell(sl, c).length })))
    .sort((a, b) => b.m - a.m);
  it('最初のコードは 067 と同じで、正解は group_by の1か所だけ', () => {
    expect(W('068').code).toBe(W('067').code);
    expect(diffLines(W('068').code, edit('068').solution)).toEqual([['  group_by(carrier) |>', '  group_by(slot, carrier) |>']]);
  });
  it('1位は朝便のそらいろ物流、2位・3位と残りの範囲', () => {
    expect(cells).toHaveLength(9);
    expect([cells[0].sl, cells[0].c]).toEqual(['朝便', SORA]);
    expect(s.result).toContain(`朝便のそらいろ物流で ${p3(cells[0].m)}分、遅れた便の割合は ${p3(cells[0].l)}（${pct(cells[0].l)}）`);
    expect([cells[1].sl, cells[1].c, p3(cells[1].m)]).toEqual(['夜便', SORA, '2.56']);
    expect([cells[2].sl, cells[2].c, p3(cells[2].m)]).toEqual(['朝便', MIZU, '2.49']);
    expect(s.result).toContain('2番目は夜便のそらいろ物流で 2.56分、3番目は朝便のみずなみ便で 2.49分');
    const rest = cells.slice(3);
    expect(p3(Math.min(...rest.map((x) => x.m)))).toBe('2.17');
    expect(p3(Math.max(...rest.map((x) => x.m)))).toBe('2.35');
    const ls = cells.slice(1).map((x) => x.l);
    expect(p3(Math.min(...ls))).toBe('0.225');
    expect(p3(Math.max(...ls))).toBe('0.263');
    expect(s.result).toContain('残りの組も 2.17〜2.35分で、遅れた便の割合は 0.225〜0.263');
  });
  it('そらいろ物流の昼便・夜便、組の便の数、差の大きさ', () => {
    expect(p3(delay(cell('昼便', SORA)))).toBe('2.35');
    expect(s.result).toContain('昼便（2.35分）と夜便（2.56分）');
    expect(Math.min(...cells.map((x) => x.n))).toBe(1460);
    expect(s.reveal).toContain('少ない組でも1,460便');
    const others = cells.slice(1).map((x) => x.m);
    expect((Math.max(...others) - Math.min(...others)).toFixed(1)).toBe('0.4');
    expect(s.reveal).toContain('2分台どうしの0.4分ほどの差');
    expect(s.check[0].options[0].why).toContain('ほかの組（2.17〜2.49分）');
  });
});

describe('069 受け持つ便の数', () => {
  const s = load('069');
  const by = (c: string) => where((r) => r.carrier === c);
  const mor = (c: string) => by(c).filter((r) => r.slot === '朝便').length;
  it('そらいろ物流 6,570便のうち朝便 3,650便（0.556）、ほかの2社は 7,665便のうち 1,825便（0.238）', () => {
    expect(by(SORA)).toHaveLength(6570);
    expect(mor(SORA)).toBe(3650);
    expect(p3(mor(SORA) / 6570)).toBe('0.556');
    expect(s.result).toContain('6,570便を受け持ち、そのうち朝便が 3,650便で、morning_share は 0.556（55.6%）');
    for (const c of [KAZE, MIZU]) { expect(by(c)).toHaveLength(7665); expect(mor(c)).toBe(1825); }
    expect(p3(1825 / 7665)).toBe('0.238');
    expect(s.result).toContain('7,665便のうち朝便が 1,825便で、0.238（23.8%）');
  });
  it('会社の平均は便の数の重みを付けた平均（11.4分）。そのまま3で割ると約7.8分', () => {
    const m = ['朝便', '昼便', '夜便'].map((sl) => delay(cell(sl, SORA)));
    const n = ['朝便', '昼便', '夜便'].map((sl) => cell(sl, SORA).length);
    expect(n).toEqual([3650, 1460, 1460]);
    const wavg = (m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) / 6570;
    expect(wavg).toBeCloseTo(delay(by(SORA)), 10);
    expect(p3(wavg)).toBe('11.4');
    expect(s.reveal).toContain('（18.6分 × 3,650便 ＋ 2.35分 × 1,460便 ＋ 2.56分 × 1,460便）÷ 6,570便 ＝ 約11.4分');
    expect(((18.6 * 3650 + 2.35 * 1460 + 2.56 * 1460) / 6570).toFixed(1)).toBe('11.4');
    expect(((18.6 + 2.35 + 2.56) / 3).toFixed(1)).toBe('7.8');
    expect(where((r) => r.slot === '朝便')).toHaveLength(7300);
    expect(s.reveal).toContain('朝便の7,300便のうち半分（3,650便）');
  });
});

describe('070 遅れと欠品の直線', () => {
  const s = load('070');
  const x = dv.map((r) => num(r, 'delay_min')), y = dv.map((r) => num(r, 'stockout_items'));
  const mx = mean(x), my = mean(y);
  const b = x.reduce((a, xi, i) => a + (xi - mx) * (y[i] - my), 0) / x.reduce((a, xi) => a + (xi - mx) ** 2, 0);
  const a = my - b * mx;
  it('切片 0.3963、傾き 0.05005（10分で約0.5品、30分で約1.5品）', () => {
    expect(a.toFixed(4)).toBe('0.3963');
    expect(b.toPrecision(7)).toBe('0.05005423');
    expect(s.result).toContain('(Intercept)（切片）が 0.3963、delay_min（傾き）が 0.05005');
    expect(s.result).toContain('約0.050品');
    expect((b * 10).toFixed(1)).toBe('0.5');
    expect((b * 30).toFixed(1)).toBe('1.5');
    expect(W('070').quiz?.question).toContain('0.05005423');
    expect(Math.abs(b - truth.delay_cause.stockout_per_min)).toBeLessThan(0.005);
  });
  it('図を保存できる', () => expect(W('070').saveFigure).toBe(true));
});

describe('071 気象のデータをつなぐ', () => {
  const s = load('071');
  const rainy = (r: Row) => (precip.get(String(r.date)) as number) >= 10;
  it('2025年のすべての配送の日に、気象の値がある', () => {
    expect(dv.every((r) => precip.has(String(r.date)) && Number.isFinite(precip.get(String(r.date))))).toBe(true);
  });
  it('雨の日 40日（0.437）、それ以外 325日（0.283）、差は約15.4ポイント', () => {
    const R = dv.filter(rainy), D = dv.filter((r) => !rainy(r));
    expect(new Set(R.map((r) => r.date)).size).toBe(40);
    expect(new Set(D.map((r) => r.date)).size).toBe(325);
    expect(s.result).toContain(`40日あり、遅れた便の割合は ${p3(late(R))}（${pct(late(R))}）`);
    expect(s.result).toContain(`325日は ${p3(late(D))}（${pct(late(D))}）`);
    expect(((late(R) - late(D)) * 100).toFixed(1)).toBe('15.4');
    expect(s.result).toContain('約15.4ポイント');
    expect(late(R)).toBeCloseTo(truth.delay_cause.rain.late_share_rain, 4);
    expect(late(D)).toBeCloseTo(truth.delay_cause.rain.late_share_dry, 4);
  });
  it('正解は group_by の1か所だけ（rain・slot・carrier の3列）', () => {
    expect(diffLines(W('071').code, edit('071').solution)).toEqual([['  group_by(rain) |>', '  group_by(rain, slot, carrier) |>']]);
  });
  it('クイズの表：18行。雨でない日の朝便 0.217・0.564・0.238（325日）、雨の日の朝便 0.29・0.72・0.385（40日）', () => {
    const groups = new Set(dv.map((r) => `${rainy(r)}|${r.slot}|${r.carrier}`));
    expect(groups.size).toBe(18);
    expect(s.result).toContain('18行');
    const sh = (rain: boolean, c: string) => late(cell('朝便', c).filter((r) => rainy(r) === rain));
    const t = (x: number) => String(Number(x.toPrecision(3)));
    expect([KAZE, SORA, MIZU].map((c) => t(sh(false, c)))).toEqual(['0.217', '0.564', '0.238']);
    expect([KAZE, SORA, MIZU].map((c) => t(sh(true, c)))).toEqual(['0.29', '0.72', '0.385']);
    expect(s.result).toContain('かぜまち運輸が 0.217、そらいろ物流が 0.564、みずなみ便が 0.238');
    expect(s.result).toContain('0.29・0.72・0.385');
    expect(s.reveal).toContain(`そらいろ物流が 0.564（${pct(sh(false, SORA))}）、かぜまち運輸が 0.217（${pct(sh(false, KAZE))}）、みずなみ便が 0.238（${pct(sh(false, MIZU))}）`);
    expect(sh(false, SORA) / Math.max(sh(false, KAZE), sh(false, MIZU))).toBeGreaterThan(2);
    expect(s.check[0].options[0].why).toContain('0.564（56.4%）');
    expect(s.reveal).not.toContain('作り手');
    // 雨の日の上がり方は組によってばらつく（同じようにとは書かない）
    const up = ['朝便', '昼便', '夜便'].flatMap((sl) => [KAZE, SORA, MIZU].map((c) => late(cell(sl, c).filter(rainy)) - late(cell(sl, c).filter((r) => !rainy(r)))));
    expect(Math.min(...up)).toBeGreaterThan(0);
    expect(s.reveal).not.toContain('同じように遅らせます');
  });
  it('1日の天気の行が60便に付く', () => {
    const perDay = new Map<string, number>();
    for (const r of dv) perDay.set(String(r.date), (perDay.get(String(r.date)) ?? 0) + 1);
    expect([...perDay.values()].every((n) => n === 60)).toBe(true);
  });
});

describe('072 改善を求める根拠', () => {
  const s = load('072');
  it('正解は filter の1か所だけ', () => {
    expect(diffLines(W('072').code, edit('072').solution)).toEqual([['  filter(slot == "朝便") |>', '  filter(slot == "昼便") |>']]);
  });
  it('朝便と昼便の会社ごとの表', () => {
    const t = (sl: string, c: string) => `${p3(delay(cell(sl, c)))}分・${p3(late(cell(sl, c)))}・${p3(stock(cell(sl, c)))}品`;
    expect(s.result).toContain(`そらいろ物流（3,650便）の遅れの平均が ${p3(delay(cell('朝便', SORA)))}分、遅れた便の割合が ${p3(late(cell('朝便', SORA)))}（${pct(late(cell('朝便', SORA)))}）、欠品の品目数の平均が ${p3(stock(cell('朝便', SORA)))}品`);
    expect(s.result).toContain(`かぜまち運輸（1,825便）は ${t('朝便', KAZE)}`);
    expect(s.result).toContain(`みずなみ便（1,825便）は ${t('朝便', MIZU)}`);
    expect(s.result).toContain(`そらいろ物流は ${t('昼便', SORA)}`);
    expect(s.result).toContain(`かぜまち運輸（${t('昼便', KAZE)}）、みずなみ便（${t('昼便', MIZU)}）`);
  });
  it('遅れた便の割合は2倍以上、欠品は約2.6倍', () => {
    const l = late(cell('朝便', SORA)), so = stock(cell('朝便', SORA));
    for (const c of [KAZE, MIZU]) {
      expect(l / late(cell('朝便', c))).toBeGreaterThan(2);
      expect((so / stock(cell('朝便', c))).toFixed(1)).toBe('2.6');
    }
    expect(s.reveal).toContain(`58.1%（他社は${pct(late(cell('朝便', KAZE)))}と${pct(late(cell('朝便', MIZU)))}）`);
  });
  it('30分以上の998便のうち826便が朝便のそらいろ物流', () => {
    const long = dv.filter((r) => num(r, 'delay_min') >= 30);
    expect(long).toHaveLength(998);
    expect(long.filter((r) => r.slot === '朝便' && r.carrier === SORA)).toHaveLength(826);
    expect(s.reveal).toContain('作り手が数えると、30分以上遅れた998便のうち826便が朝便のそらいろ物流');
  });
  it('そらいろ物流が朝便で受け持つ10店の、昼便・夜便の遅れ', () => {
    const st = new Set(cell('朝便', SORA).map((r) => r.store_id));
    expect(st.size).toBe(10);
    const m = (sl: string) => delay(where((r) => st.has(r.store_id) && r.slot === sl));
    expect(s.reveal).toContain(`遅れの平均は ${p3(m('昼便'))}分と ${p3(m('夜便'))}分`);
  });
  it('第9回の分析カードと truth.json の原因', () => {
    expect(s.card).toBe('遅れや欠品の原因は、会社ごとだけでなく便（時間帯）ごとにも分けて集計すると、見当がつく。');
    expect([truth.delay_cause.slot, truth.delay_cause.carrier]).toEqual(['朝便', SORA]);
  });
});
