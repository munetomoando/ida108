import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import type { Row } from '../../src/explore/pipeline';
import type { RWork, Step } from '../../src/content/types';
import { fmt } from '../../src/content/format';

// 第10回（073〜080）：ネット広告の A/B テスト（ad_test.csv）。本文の数値を CSV から計算して確かめる。
// R の表示（tibble は有効数字3桁、data.frame と t.test は7桁）に合わせた文字列で照合する
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const W = (id: string) => load(id).work as RWork;
const ad = parseCsv(readFileSync('public/data/ad_test.csv', 'utf8'));
const truth = JSON.parse(readFileSync('data-raw/truth.json', 'utf8'));

const AD = '広告あり', NO = '広告なし';
const num = (r: Row, c: string) => Number(r[c]);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const col = (rs: Row[], c: string) => rs.map((r) => num(r, c));
const p3 = (x: number) => String(Number(x.toPrecision(3)));
const p7 = (x: number) => String(Number(x.toPrecision(7)));
const yen = (x: number) => fmt(Math.round(x));
const grp = (rs: Row[], g: string) => rs.filter((r) => r.group === g);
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
const allText = (s: Step) => JSON.stringify(s);

// R の t.test()（Welch）の95%の幅。t 分布の 0.975 点は、自由度が大きいので Cornish-Fisher 展開で求める
function welch(rs: Row[], c: string) {
  const a = col(grp(rs, AD), c), b = col(grp(rs, NO), c);
  const v = (xs: number[]) => { const m = mean(xs); return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1); };
  const sa = v(a) / a.length, sb = v(b) / b.length;
  const df = (sa + sb) ** 2 / (sa ** 2 / (a.length - 1) + sb ** 2 / (b.length - 1));
  const z = 1.959963984540054;
  const t = z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2);
  const d = mean(a) - mean(b), se = Math.sqrt(sa + sb);
  return { lo: d - t * se, hi: d + t * se, d, ma: mean(a), mb: mean(b) };
}

const S = { ad: mean(col(grp(ad, AD), 'sales_yen')), no: mean(col(grp(ad, NO), 'sales_yen')) };
const diff = S.ad - S.no, lift = S.ad / S.no - 1;
const ci = welch(ad, 'sales_yen');
const clickers = ad.filter((r) => r.group === AD && num(r, 'clicked') === 1);

describe('データ', () => {
  it('4万人、くじで2万人ずつ', () => {
    expect(ad).toHaveLength(truth.ad.n);
    expect(grp(ad, AD)).toHaveLength(20000);
    expect(grp(ad, NO)).toHaveLength(20000);
    expect(load('073').request.text).toContain('11月4日から17日までの2週間');
    expect(truth.ad.period).toEqual(['2025-11-04', '2025-11-17']);
  });
});

describe('073 クリックした会員の割合', () => {
  const s = load('073');
  it('2,086人、0.104（約10.4%）。広告なしの群は0人', () => {
    expect(clickers).toHaveLength(2086);
    expect(grp(ad, NO).filter((r) => num(r, 'clicked') === 1)).toHaveLength(0);
    expect(p3(2086 / 20000)).toBe('0.104');
    expect(s.result).toContain('20,000人のうち 2,086人がクリックし、click_share は 0.104（約10.4%）');
    expect(s.reveal).toContain('2,086 ÷ 20,000 ＝ 0.1043');
  });
});

describe('074 クリックした会員と比べる', () => {
  const s = load('074');
  const non = ad.filter((r) => r.group === AD && num(r, 'clicked') === 0);
  it('3つの組の人数・来店回数・購入金額', () => {
    expect(non).toHaveLength(17914);
    expect(p3(mean(col(clickers, 'visits')))).toBe('4.35');
    expect(p3(mean(col(non, 'visits')))).toBe('3.15');
    expect(p3(mean(col(grp(ad, NO), 'visits')))).toBe('3.02');
    expect(yen(mean(col(clickers, 'sales_yen')))).toBe('2,845');
    expect(yen(mean(col(non, 'sales_yen')))).toBe('2,049');
    expect(yen(S.no)).toBe('1,959');
    expect(s.result).toContain('クリックした会員（2,086人）は、来店回数の平均が 4.35回、購入金額の平均が 2,845円');
    expect(s.result).toContain('（17,914人）は 3.15回・2,049円、広告なしの群（20,000人）は 3.02回・1,959円');
  });
  it('広告なしの群より 886円、約45%多い（truth の ad_lift の3倍を超えて大きく見える）', () => {
    const c = mean(col(clickers, 'sales_yen'));
    expect(Math.round(c - S.no)).toBe(886);
    expect(Math.round((c / S.no - 1) * 100)).toBe(45);
    expect(c / S.no - 1).toBeGreaterThan(3 * truth.ad_lift);
    expect(s.result).toContain('1人あたり 886円、約45%多く');
  });
});

describe('075 群全体で比べる（ad_lift を学生のコードで取り出す）', () => {
  const s = load('075');
  it('2,132.25円と1,958.959円、差 173.2908円、lift 0.08846064', () => {
    expect(p7(S.ad)).toBe('2132.25');
    expect(p7(S.no)).toBe('1958.959');
    expect(p7(diff)).toBe('173.2908');
    expect(p7(lift)).toBe('0.08846064');
    expect(s.result).toContain('2,132.25円、広告なしの群は 1,958.959円で、差（diff）は 173.2908円、lift は 0.08846064（約8.8%）');
    expect(W('075').quiz?.kind === 'choice' && W('075').quiz?.question).toContain('0.08846064');
  });
  it('truth.json の ad_lift（0.10）とは、ぶれの範囲で合う。ぴったり同じとは書かない', () => {
    expect(truth.ad_lift).toBe(0.1);
    // 差の95%の幅を、広告なしの群の平均で割った範囲に、仕込んだ値が入る
    expect(ci.lo / S.no).toBeLessThan(truth.ad_lift);
    expect(ci.hi / S.no).toBeGreaterThan(truth.ad_lift);
    expect(Math.abs(lift - truth.ad_lift)).toBeLessThan(0.2 * truth.ad_lift);
    // 本文には仕込んだ値（本当の効果）を出さない
    for (const id of ['073', '074', '075', '076', '077', '078', '079', '080']) expect(allText(load(id))).not.toMatch(/本当の効果は|0\.10（|1割増える/);
  });
  it('クリックした会員の比べ方（約45%）の5分の1ほど', () => {
    const c = mean(col(clickers, 'sales_yen')) / S.no - 1;
    expect(c / lift).toBeGreaterThan(4.5);
    expect(c / lift).toBeLessThan(5.5);
    expect(s.result).toContain('5分の1ほど');
  });
});

describe('076 年代の構成', () => {
  const s = load('076');
  const ages = ['10代', '20代', '30代', '40代', '50代', '60代以上'];
  const share = (a: string) => { const rs = ad.filter((r) => r.age_group === a); return { n: rs.length, ad: grp(rs, AD).length, no: grp(rs, NO).length, sh: grp(rs, AD).length / rs.length }; };
  it('どの年代も 0.491〜0.503', () => {
    const sh = ages.map((a) => share(a).sh);
    expect(p3(Math.min(...sh))).toBe('0.491');
    expect(p3(Math.max(...sh))).toBe('0.503');
    expect(s.result).toContain('ad_share は 0.491〜0.503');
    // 0.5 からいちばん離れているのは10代
    const far = ages.reduce((a, b) => (Math.abs(share(a).sh - 0.5) >= Math.abs(share(b).sh - 0.5) ? a : b));
    expect(far).toBe('10代');
  });
  it('10代：2,336人、1,148人と1,188人、いちばん少ない年代', () => {
    const t = share('10代');
    expect([t.n, t.ad, t.no]).toEqual([2336, 1148, 1188]);
    expect(Math.min(...ages.map((a) => share(a).n))).toBe(2336);
    expect(s.result).toContain('10代（2,336人）の 0.491 で、広告ありの群が 1,148人、広告なしの群が 1,188人');
    expect(W('076').quiz?.kind === 'choice' && JSON.stringify(W('076').quiz)).toContain('1,148 ÷ 2,336 ＝ 0.491');
  });
});

describe('077 差の幅', () => {
  const s = load('077');
  const v = welch(ad, 'visits');
  it('正解は比べる列の1か所だけ', () => {
    expect(diffLines(W('077').code, edit('077').solution)).toEqual([['t.test(sales_yen ~ group, data = df)', 't.test(visits ~ group, data = df)']]);
  });
  it('購入金額：141.2952〜205.2864、平均 2132.250 と 1958.959', () => {
    expect(p7(ci.lo)).toBe('141.2952');
    expect(p7(ci.hi)).toBe('205.2864');
    expect(s.result).toContain('141.2952 と 205.2864');
    expect(s.result).toContain('2132.250 と 1958.959');
    expect(Math.round(ci.lo)).toBe(141);
    expect(Math.round(ci.hi)).toBe(205);
    expect(s.result).toContain('おおよそ141円〜205円');
    // 予想の正解の「±30円くらい」
    expect(Math.round((ci.hi - ci.lo) / 2)).toBe(32);
  });
  it('7.2%〜10.5%、まん中の8.8%', () => {
    expect((ci.lo / S.no * 100).toFixed(1)).toBe('7.2');
    expect((ci.hi / S.no * 100).toFixed(1)).toBe('10.5');
    expect(s.reveal).toContain('おおよそ7.2%〜10.5%');
    expect(s.reveal).toContain('「約8.8%（幅は約7%〜10.5%）」');
    expect(s.name?.job).toContain('「幅は約7%〜10.5%」');
    expect(s.reveal).toContain('これほど以上に大きな差がたまたま出る確からしさ');
    expect(allText(s)).not.toMatch(/約7%?〜10%/);
    expect(ci.lo).toBeGreaterThan(0);
  });
  it('来店回数：0.2079639〜0.3034361、平均 3.2784 と 3.0227、約8.5%', () => {
    expect(p7(v.lo)).toBe('0.2079639');
    expect(p7(v.hi)).toBe('0.3034361');
    expect(p7(v.ma)).toBe('3.2784');
    expect(p7(v.mb)).toBe('3.0227');
    expect(s.result).toContain('0.2079639 から 0.3034361（回）、2つの群の来店回数の平均は 3.2784回と 3.0227回');
    expect(Math.round((v.ma / v.mb - 1) * 1000) / 10).toBe(8.5);
    expect(s.reveal).toContain('3.2784 ÷ 3.0227 − 1 ＝ 約8.5%');
  });
  it('0円から1万円以上買う会員までいる', () => {
    const y = col(ad, 'sales_yen');
    expect(Math.min(...y)).toBe(0);
    expect(y.filter((x) => x >= 10000).length).toBeGreaterThan(0);
    expect(s.reveal).toContain('0円の会員から1万円以上買う会員まで');
  });
});

describe('078 年代ごとの効果', () => {
  const s = load('078');
  const by = (a: string) => ad.filter((r) => r.age_group === a);
  const L = (a: string) => { const rs = by(a); return mean(col(grp(rs, AD), 'sales_yen')) / mean(col(grp(rs, NO), 'sales_yen')) - 1; };
  it('lift：0.0384・0.0728・0.101・0.0919・0.0857・0.122', () => {
    const want: [string, string][] = [['10代', '0.0384'], ['20代', '0.0728'], ['30代', '0.101'], ['40代', '0.0919'], ['50代', '0.0857'], ['60代以上', '0.122']];
    for (const [a, x] of want) expect(p3(L(a))).toBe(x);
    expect(s.result).toContain('10代が 0.0384、20代が 0.0728、30代が 0.101、40代が 0.0919、50代が 0.0857、60代以上が 0.122');
  });
  it('表の「2108.」は10代の ad（約2,108円）', () => {
    expect(Math.round(mean(col(grp(by('10代'), AD), 'sales_yen')))).toBe(2108);
    expect(s.request.text).toContain('「2108.」');
  });
  it('10代の幅 −55円〜211円、60代以上 134円〜346円、20代〜50代の差 144円〜195円', () => {
    const t = welch(by('10代'), 'sales_yen');
    expect([Math.round(t.lo), Math.round(t.hi)]).toEqual([-55, 211]);
    const o = welch(by('60代以上'), 'sales_yen');
    expect([Math.round(o.lo), Math.round(o.hi)]).toEqual([134, 346]);
    expect(by('60代以上')).toHaveLength(4017);
    const mid = ['20代', '30代', '40代', '50代'].map((a) => welch(by(a), 'sales_yen').d);
    expect(Math.round(Math.min(...mid))).toBe(144);
    expect(Math.round(Math.max(...mid))).toBe(195);
    for (const d of mid) { expect(d).toBeGreaterThan(t.lo); expect(d).toBeLessThan(t.hi); }
    expect(t.hi).toBeGreaterThan(diff);
    expect(s.reveal).toContain('差の幅は −55円〜211円');
    expect(s.reveal).toContain('60代以上（4,017人）も、134円〜346円');
    expect(JSON.stringify(W('078').quiz)).toContain('−55円〜211円と広く、20代〜50代の差（144円〜195円）');
  });
});

describe('079 広告費と粗利', () => {
  const s = load('079');
  const row = (m: number) => { const es = diff * 20000, ep = es * m; return { es, ep, bal: ep - 2000000 }; };
  it('正解は margin の1か所だけ', () => {
    expect(diffLines(W('079').code, edit('079').solution)).toEqual([['margin <- 0.3     # 粗利率（教材用の仮定）', 'margin <- 0.4     # 粗利率（教材用の仮定）']]);
    expect(W('079').code).toContain('cost <- 2000000');
  });
  it('粗利率30%：3465816円・1039745円・−960255.2円', () => {
    const r = row(0.3);
    expect(p7(r.es)).toBe('3465816');
    expect(p7(r.ep)).toBe('1039745');
    expect(p7(r.bal)).toBe('-960255.2');
    expect(s.result).toContain('173.2908円、2万人分の増えた売上（extra_sales）は 3465816円（約347万円）');
    expect(s.result).toContain('1039745円（約104万円）で、balance は −960255.2円、約96万円足りません');
  });
  it('粗利率40%：1386326円・−613673.6円', () => {
    const r = row(0.4);
    expect(p7(r.ep)).toBe('1386326');
    expect(p7(r.bal)).toBe('-613673.6');
    expect(s.result).toContain('extra_profit は 1386326円、balance は −613673.6円で、まだ約61万円');
  });
  it('元が取れる粗利率は約58%、幅の上の端でも約123万円', () => {
    expect(Math.round(2000000 / (diff * 20000) * 100)).toBe(58);
    expect(s.reveal).toContain('約58% 必要');
    expect(Math.round(ci.hi * 20000 * 0.3 / 10000)).toBe(123);
    expect(s.reveal).toContain('205.2864円 × 2万人 × 0.3 ＝ 約123万円');
  });
  it('広告費と粗利率は架空・仮定だと書く', () => {
    expect(s.request.text).toContain('教材用に作った架空の見積もり');
    expect(s.request.text).toContain('教材用の仮定として、粗利は売上の30%');
    // 広告を出す人数は今回と同じ2万人（コードの extra * 20000 と合わせる）
    expect(s.request.text).toContain('今回と同じ広告ありの群の2万人に、次の2週間も広告を出すなら、広告費は200万円');
    expect(W('079').code).toContain('extra * 20000');
  });
});

describe('080 まとめと分析カード', () => {
  const s = load('080');
  it('本文の数は前のステップと同じ', () => {
    expect(s.result).toContain(`約${yen(S.ad)}円`);
    expect(s.result).toContain(`約${yen(S.no)}円`);
    expect(Math.round(diff / S.no * 100)).toBeLessThan(10);
    for (const t of ['約173円（約8.8%）', '約141円〜205円', '約45%', '約347万円', '約104万円']) expect(s.reveal).toContain(t);
  });
  it('効果は「あったと考えられる」と書き、言い切らない', () => {
    expect(allText(s)).not.toContain('効果はありました');
    expect(s.reveal).toContain('広告の効果があったと考えられます');
  });
  it('分析カード', () => {
    expect(s.card).toBe('広告の効果は、見せた群と見せない群を無作為に分けて比べると、因果として言える。');
    expect(W('080').saveFigure).toBe(true);
  });
});
