import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import type { RWork, Step } from '../../src/content/types';

// 第12回（089〜096）：立地の種類と区市町村の人口（daily_sales.csv・visitors.csv・stores.csv・population.csv）。
// 本文の数値を CSV から計算して確かめる。R の表示（tibble は有効数字3桁で、小数を切った数には「.」が付く。data.frame は7桁）に合わせた文字列で照合する
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const W = (id: string) => load(id).work as RWork;
const csv = (f: string) => parseCsv(readFileSync(`public/data/${f}`, 'utf8'));
const stores = csv('stores.csv');
const ds = csv('daily_sales.csv');
const vis = csv('visitors.csv');
const pop = csv('population.csv');
const truth = JSON.parse(readFileSync('data-raw/truth.json', 'utf8'));

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const p7 = (x: number) => String(Number(x.toPrecision(7)));
const p3 = (x: number) => String(Number(x.toPrecision(3)));
/** tibble の表示：有効数字3桁（整数の部分は桁を落とさない）。小数のある数を整数に丸めたときは末尾に「.」 */
const t3 = (x: number) => {
  const s = Math.abs(x) >= 1000 ? String(Math.round(x)) : p3(x);
  return Number.isInteger(x) || s.includes('.') ? s : `${s}.`;
};
/** data.frame の表示：同じ列の値は小数点以下の桁をそろえる（score の列は小数5桁） */
const f5 = (x: number) => x.toFixed(5);
/** 約○万円（小数1桁） */
const man1 = (x: number) => (x / 10000).toFixed(1);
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

const AREAS = ['駅前', 'オフィス', '住宅地', '郊外'];
const area = new Map(stores.map((r) => [String(r.store_id), String(r.area_type)]));
const city = new Map(stores.map((r) => [String(r.store_id), String(r.city)]));
const popOf = new Map(pop.map((r) => [String(r.city), r]));

// 1店1日の売上（分類ごとの行を足す）
const storeDay = new Map<string, number>();
for (const r of ds) {
  const k = `${r.store_id}|${r.date}`;
  storeDay.set(k, (storeDay.get(k) ?? 0) + Number(r.sales_yen));
}
const visOf = new Map(vis.map((r) => [`${r.store_id}|${r.date}`, Number(r.visitors)]));
const days = [...storeDay.entries()].map(([k, sales]) => { const [id, date] = k.split('|'); return { id, date, sales, visitors: visOf.get(k)! }; });
// 店ごとの平均
const storeMean = new Map(stores.map((r) => { const id = String(r.store_id); return [id, mean(days.filter((d) => d.id === id).map((d) => d.sales))]; }));
const byArea = (a: string) => {
  const ds_ = days.filter((d) => area.get(d.id) === a);
  const ids = stores.map((r) => String(r.store_id)).filter((id) => area.get(id) === a);
  const ms = ids.map((id) => storeMean.get(id)!);
  const sales = mean(ds_.map((d) => d.sales)), visitors = mean(ds_.map((d) => d.visitors));
  return { n: ids.length, ids, sales, visitors, per: sales / visitors, expect: mean(ms), low: Math.min(...ms), high: Math.max(...ms),
    pop: mean(ids.map((id) => Number(popOf.get(city.get(id)!)!.population))) };
};
const A = Object.fromEntries(AREAS.map((a) => [a, byArea(a)]));
const cor = (x: number[], y: number[]) => {
  const mx = mean(x), my = mean(y);
  const sxy = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0);
  const sxx = x.reduce((s, v) => s + (v - mx) ** 2, 0), syy = y.reduce((s, v) => s + (v - my) ** 2, 0);
  return sxy / Math.sqrt(sxx * syy);
};
const IDS = stores.map((r) => String(r.store_id));
const POP = IDS.map((id) => Number(popOf.get(city.get(id)!)!.population));
const SALES = IDS.map((id) => storeMean.get(id)!);

const CAND: [string, string][] = [['東京都中野区', '駅前'], ['東京都立川市', '駅前'], ['東京都江東区', 'オフィス'], ['千葉県市川市', '住宅地'], ['埼玉県春日部市', '郊外']];
const score = (w: number) => CAND.map(([c, a]) => {
  const p = popOf.get(c)!;
  return { city: c, area: a, expect: A[a].expect, pop: Number(p.population), chg: Number(p.pop_change_2025), score: A[a].expect / 10000 + Number(p.population) / w };
}).sort((x, y) => y.score - x.score);

describe('データ', () => {
  it('20店は2年（731日）すべてそろい、立地の種類は4つ（色は4色まで）', () => {
    expect(days).toHaveLength(20 * 731);
    expect(days.every((d) => Number.isFinite(d.visitors))).toBe(true);
    expect(new Set(area.values())).toEqual(new Set(AREAS));
    expect(AREAS.map((a) => A[a].n)).toEqual([6, 4, 6, 4]);
  });
  it('全20店の city が population.csv の行と1つずつ合う（つながらない店はない）', () => {
    expect(pop).toHaveLength(251);
    for (const c of city.values()) expect(pop.filter((r) => r.city === c)).toHaveLength(1);
    expect(new Set(city.values()).size).toBe(19);
  });
  it('仕込んだ立地の効果（truth.json）と同じ向き。人口の効果は仕込んでいない', () => {
    const r = truth.area_effect.sales_ratio;
    expect(A['駅前'].sales).toBeGreaterThan(A['オフィス'].sales);
    expect(r['駅前']).toBeGreaterThan(r['オフィス']);
    expect(JSON.stringify(truth)).not.toMatch(/population/);
  });
});

describe('089 立地の種類ごとの1店1日の売上', () => {
  const s = load('089');
  it('駅前 525466.・オフィス 406225.・郊外 370092.・住宅地 362646.', () => {
    expect(AREAS.map((a) => t3(A[a].sales))).toEqual(['525466.', '406225.', '362646.', '370092.']);
    for (const t of ['駅前（stores が 6）の 525466.（約52.5万円）', 'オフィス（4店）が 406225.（約40.6万円）', '郊外（4店）が 370092.（約37.0万円）', '住宅地（6店）が 362646.（約36.3万円）'])
      expect(s.result).toContain(t);
  });
  it('差は約12万〜16万円、郊外と住宅地の差は約0.7万円。731日', () => {
    expect(man1(A['駅前'].sales - A['オフィス'].sales)).toBe('11.9');
    expect(man1(A['駅前'].sales - A['住宅地'].sales)).toBe('16.3');
    expect(man1(A['郊外'].sales - A['住宅地'].sales)).toBe('0.7');
    for (const t of ['約12万〜16万円', '約0.7万円', '731日']) expect(s.reveal).toContain(t);
  });
  it('分類ごとの行をそのまま平均すると、駅前で約6.6万円（作り手の計算）', () => {
    const rows = ds.filter((r) => area.get(String(r.store_id)) === '駅前');
    expect(man1(mean(rows.map((r) => Number(r.sales_yen))))).toBe('6.6');
    expect(rows.length / (6 * 731)).toBe(8);
    expect(new Set(ds.map((r) => r.category)).size).toBe(8);
    expect(JSON.stringify(W('089').quiz)).toContain('8つの分類');
    expect(s.reveal).toContain('駅前で約6.6万円');
  });
});

describe('090 売上の分解', () => {
  const s = load('090');
  it('来店客数と1人あたりの金額', () => {
    expect(AREAS.map((a) => t3(A[a].visitors))).toEqual(['1070.', '832.', '722.', '654.']);
    expect(AREAS.map((a) => t3(A[a].per))).toEqual(['491.', '488.', '502.', '566.']);
    for (const t of ['駅前が 1070.人', 'オフィスが 832.人', '住宅地が 722.人', '郊外が 654.人', '駅前が 491.円', 'オフィスが 488.円', '住宅地が 502.円', '郊外が 566.円'])
      expect(s.result).toContain(t);
  });
  it('一覧の「郊外は客数が少なくても1人あたりの金額が多い」がデータで成り立つ', () => {
    const v = AREAS.map((a) => A[a].visitors), per = AREAS.map((a) => A[a].per);
    expect(A['郊外'].visitors).toBe(Math.min(...v));
    expect(A['郊外'].per).toBe(Math.max(...per));
    expect(Math.round((1 - A['郊外'].visitors / A['住宅地'].visitors) * 100)).toBe(9);
    expect(Math.round((A['郊外'].per / A['住宅地'].per - 1) * 100)).toBe(13);
    for (const t of ['約9%少ない（654人と722人）', '約13%多い（566円と502円）', '1人あたりの金額（491円）', '来店客数（1070人）']) expect(s.reveal).toContain(t);
    expect(man1(A['駅前'].sales - A['郊外'].sales)).toBe('15.5');
  });
  it('売場の広さ：郊外は165〜185㎡、ほかは80〜135㎡', () => {
    const f = (pred: (a: string) => boolean) => { const xs = stores.filter((r) => pred(String(r.area_type))).map((r) => Number(r.floor_m2)); return `${Math.min(...xs)}〜${Math.max(...xs)}`; };
    expect(f((a) => a === '郊外')).toBe('165〜185');
    expect(f((a) => a !== '郊外')).toBe('80〜135');
    expect(s.reveal).toContain('165〜185㎡で、ほかの店（80〜135㎡）');
  });
  it('書き換えは並べ替えの1行だけ。並べ替えると郊外が1行目', () => {
    expect(diffLines(W('090').code, edit('090').solution)).toEqual([['  arrange(desc(sales))', '  arrange(desc(per_customer))']]);
    const order = [...AREAS].sort((a, b) => A[b].per - A[a].per);
    expect(order.slice(0, 2)).toEqual(['郊外', '住宅地']);
    expect(s.result).toContain('1行目は郊外（566.円）、次が住宅地（502.円）');
  });
});

describe('091 人口のデータをつなぐ', () => {
  const s = load('091');
  const sorted = IDS.map((id) => ({ id, c: city.get(id)!, p: Number(popOf.get(city.get(id)!)!.population) })).sort((a, b) => b.p - a.p);
  it('つながらない店は 0。人口の多い順・少ない店・横浜市西区の2店', () => {
    expect(IDS.filter((id) => !popOf.has(city.get(id)!))).toHaveLength(0);
    expect(sorted.slice(0, 2).map((x) => `${x.c}（${x.id}）の ${x.p}人`)).toEqual(['東京都世田谷区（S06）の 928666人', '東京都練馬区（S03）の 750559人']);
    expect(`${sorted[19].c}（${sorted[19].id}）の ${sorted[19].p}人`).toBe('東京都千代田区（S04）の 69139人');
    for (const x of [...sorted.slice(0, 2), sorted[19]]) expect(s.result).toContain(`${x.c}（${x.id}）の ${x.p}人`);
    expect(IDS.filter((id) => city.get(id) === '神奈川県横浜市西区')).toEqual(['S08', 'S09']);
    expect(Number(popOf.get('神奈川県横浜市西区')!.population)).toBe(107346);
    expect(s.result).toContain('S08 と S09 の2店があるので、同じ人口 107346人');
  });
  it('基準日・取得日・251の区市町村', () => {
    expect(new Set(pop.map((r) => r.as_of))).toEqual(new Set(['2026-01-01']));
    expect(new Set(pop.map((r) => r.retrieved))).toEqual(new Set(['2026-12-18']));
    for (const t of ['令和8年1月1日現在、2026年12月18日に取得', '251の区市町村']) expect(s.request.text).toContain(t);
  });
});

describe('092 人口と売上の相関', () => {
  const s = load('092');
  it('cor は −0.4247401（一覧の −0.42）', () => {
    const r = cor(POP, SALES);
    expect(p7(r)).toBe('-0.4247401');
    expect(r.toFixed(2)).toBe('-0.42');
    expect(s.result).toContain('−0.4247401');
    expect(JSON.stringify(W('092').quiz)).toContain('−0.42');
  });
  it('人口の少ない左のほうに、売上の多い店：売上の上位3店はどれも人口が下半分', () => {
    const top3 = [...IDS].sort((a, b) => storeMean.get(b)! - storeMean.get(a)!).slice(0, 3);
    const median = [...POP].sort((a, b) => a - b)[10];
    for (const id of top3) expect(Number(popOf.get(city.get(id)!)!.population)).toBeLessThan(median);
  });
  it('種明かしの区と店', () => {
    const name = new Map(stores.map((r) => [String(r.store_id), String(r.store_name)]));
    expect([name.get('S04'), area.get('S04')]).toEqual(['Open24H 大手町一丁目店', 'オフィス']);
    expect([area.get('S08'), area.get('S09'), area.get('S06'), area.get('S03')]).toEqual(['駅前', 'オフィス', '住宅地', '住宅地']);
    for (const t of ['千代田区（69139人）', '横浜市西区（107346人）', '世田谷区（928666人）', '練馬区（750559人）']) expect(s.reveal).toContain(t);
  });
});

describe('093 立地の種類で色分け', () => {
  const s = load('093');
  it('立地の種類ごとの人口と売上の平均', () => {
    expect(man1(A['駅前'].pop)).toBe('19.9');
    expect([t3(A['オフィス'].pop), t3(A['郊外'].pop), t3(A['住宅地'].pop)]).toEqual(['150525.', '390528.', '621183.']);
    expect(man1(A['オフィス'].pop)).toBe('15.1');
    expect(man1(A['住宅地'].pop)).toBe('62.1');
    expect(A['オフィス'].pop).toBeLessThan(A['駅前'].pop);
    for (const t of ['約19.9万人とオフィスに次いで少ない', '150525.人（約15.1万人）でいちばん少なく', '人口 390528.人・売上 370092.', '621183.人（約62.1万人）でいちばん多い'])
      expect(s.result).toContain(t);
  });
  it('駅前でいちばん少ない店（約44.5万円）は、ほかの14店のうち13店より多い', () => {
    const low = A['駅前'].low;
    const others = IDS.filter((id) => area.get(id) !== '駅前');
    expect(others).toHaveLength(14);
    expect(others.filter((id) => storeMean.get(id)! < low)).toHaveLength(13);
    expect(man1(low)).toBe('44.5');
    expect(s.result).toContain('約44.5万円で、ほかの立地の14店のうち13店より多く');
  });
  it('立地をそろえると人口の関係ははっきりしない（作り手の計算：住宅地だけの相関は6店で正、ほかは負）', () => {
    const within = (a: string) => { const ids = IDS.filter((id) => area.get(id) === a); return cor(ids.map((id) => POP[IDS.indexOf(id)]), ids.map((id) => storeMean.get(id)!)); };
    expect(within('住宅地')).toBeGreaterThan(0);
    for (const a of ['駅前', 'オフィス', '郊外']) expect(within(a)).toBeLessThan(0);
    expect(s.reveal).toContain('住宅地の6点はやや右上がりにも見えますが');
    expect(s.reveal).toContain('関係が見えないことも、分析の結果です');
    expect(W('093').saveFigure).toBe(true);
  });
});

describe('094 立地の種類ごとの見込み', () => {
  const s = load('094');
  it('expect・low・high と差', () => {
    const row = (a: string) => [A[a].expect, A[a].low, A[a].high].map(t3);
    expect(row('駅前')).toEqual(['525466.', '444579.', '663175.']);
    expect(row('オフィス')).toEqual(['406225.', '367827.', '466580.']);
    expect(row('郊外')).toEqual(['370092.', '358293.', '391878.']);
    expect(row('住宅地')).toEqual(['362646.', '297744.', '427408.']);
    for (const t of ['expect が 525466.（約52.5万円）', 'low が 444579.（約44.5万円）', 'high が 663175.（約66.3万円）', '406225.（367827.〜466580.）', '370092.（358293.〜391878.）', '362646.（297744.〜427408.）'])
      expect(s.result).toContain(t);
    const gap = (a: string) => man1(A[a].high - A[a].low);
    expect(AREAS.map(gap)).toEqual(['21.9', '9.9', '13.0', '3.4']);
    expect(s.result).toContain('差は約21.9万円');
    for (const t of ['約21.9万円違う', '住宅地は約13.0万円、オフィスは約9.9万円', '郊外は約3.4万円', '約29.8万〜42.7万円']) expect(s.reveal).toContain(t);
    expect([man1(A['オフィス'].high), man1(A['郊外'].low), man1(A['郊外'].high)]).toEqual(['46.7', '35.8', '39.2']);
    expect(JSON.stringify(s.check)).toContain('約35.8万〜39.2万円');
    expect(JSON.stringify(s.check)).toContain('約46.7万円');
  });
  it('予想の範囲に答え（約21.9万円）が入る', () => {
    const p = s.predict[0];
    if (p.type !== 'number') throw new Error('数の予想のはず');
    expect((A['駅前'].high - A['駅前'].low) / 10000).toBeGreaterThan(p.min);
    expect((A['駅前'].high - A['駅前'].low) / 10000).toBeLessThan(p.max);
  });
});

describe('095 候補地の点数', () => {
  const s = load('095');
  it('候補地は店のない区市町村で、人口のデータにある。立地の種類は stores.csv の4つの名前', () => {
    for (const [c, a] of CAND) {
      expect(popOf.has(c)).toBe(true);
      expect([...city.values()]).not.toContain(c);
      expect(AREAS).toContain(a);
      expect(W('095').code).toContain(`"${c}"`);
    }
    expect(W('095').code).toContain('area_type = c("駅前", "駅前", "オフィス", "住宅地", "郊外")');
    for (const t of ['東京都中野区：駅前', '東京都立川市：駅前', '東京都江東区：オフィス（オフィス街）', '千葉県市川市：住宅地', '埼玉県春日部市：郊外（幹線道路沿い）', 'area_type と同じ4つの名前'])
      expect(s.request.text).toContain(t);
  });
  it('w = 100000 の順位と点数', () => {
    const r = score(100000);
    expect(r.map((x) => x.city)).toEqual(['東京都中野区', '東京都立川市', '東京都江東区', '千葉県市川市', '埼玉県春日部市']);
    expect(r.map((x) => f5(x.score))).toEqual(['55.98451', '54.42097', '46.05440', '41.25014', '39.29532']);
    expect(p7(A['駅前'].expect)).toBe('525465.7');
    for (const t of ['東京都中野区（score が 55.98451）', '東京都立川市（54.42097）', 'expect は 525465.7', '東京都江東区（46.05440）', '千葉県市川市（41.25014）', '埼玉県春日部市（39.29532）', '市川市は 3830人増え、春日部市は 1046人減って'])
      expect(s.result).toContain(t);
    expect([r[3].chg, r[4].chg]).toEqual([3830, -1046]);
    expect((r[0].score - r[1].score).toFixed(1)).toBe('1.6');
    expect(s.reveal).toContain('データが示したことではありません。点数の差も約1.6点と小さく');
    expect(s.request.text).toContain('教材のために決めた候補地の設定です');
  });
  it('w = 10000 にすると江東区が1位', () => {
    const r = score(10000);
    expect(r.map((x) => `${x.city}:${f5(x.score)}`)).toEqual(['東京都江東区:94.94177', '東京都中野区:86.92597', '千葉県市川市:86.11964', '東京都立川市:71.29057', '埼玉県春日部市:59.87022']);
    for (const t of ['江東区（94.94177）', '中野区（86.92597）は2位', '市川市（86.11964）が3位', '立川市（71.29057）は4位']) expect(s.result).toContain(t);
  });
  it('人口の差は最大約3.6点、駅前とオフィスの見込みの差は約11.9点', () => {
    const ps = score(100000).map((x) => x.pop);
    expect(((Math.max(...ps) - Math.min(...ps)) / 100000).toFixed(1)).toBe('3.6');
    expect(((A['駅前'].expect - A['オフィス'].expect) / 10000).toFixed(1)).toBe('11.9');
    for (const t of ['江東区（543193人）', '立川市（187440人）でも約3.6点', '約11.9点']) expect(s.reveal).toContain(t);
  });
  it('書き換えは w の1行だけ', () => {
    expect(diffLines(W('095').code, edit('095').solution)).toEqual([[
      'w <- 100000   # 人口何人を1点に数えるか', 'w <- 10000    # 人口何人を1点に数えるか']]);
  });
});

describe('096 出店の候補を1つに絞る', () => {
  const s = load('096');
  it('コードは 095 の最初の点数の表を使う', () => {
    const c95 = W('095').code, c96 = W('096').code;
    expect(c96.startsWith(c95.slice(0, c95.indexOf('cand |>')))).toBe(true);
    expect(c96).toContain('w <- 100000');
    expect(W('096').saveFigure).toBe(true);
  });
  it('図と答えの数値', () => {
    const r = score(100000);
    expect(r.map((x) => Math.round(x.score))).toEqual([56, 54, 46, 41, 39]);
    for (const t of ['中野区（約56点）と立川市（約54点）', '江東区（約46点）', '市川市（約41点）', '春日部市（約39点）']) expect(s.result).toContain(t);
    for (const t of ['約52.5万円', '約40.6万円', '約37.0万円', '約36.3万円', '約566円', '−0.42', '約44.5万〜66.3万円', '約36万〜41万円', '約34万人と約19万人。総務省、2026年1月1日現在', '約9%'])
      expect(s.reveal).toContain(t);
    expect([Math.round(r[0].pop / 10000), Math.round(r[1].pop / 10000)]).toEqual([34, 19]);
    expect([Math.round(A['住宅地'].expect / 10000), Math.round(A['オフィス'].expect / 10000)]).toEqual([36, 41]);
    expect(JSON.stringify(s.check)).toContain('江東区（543193人）');
    expect(JSON.stringify(s.check)).toContain('市川市（3830人増）');
    expect(JSON.stringify(s.check)).toContain('中野区は2472人増');
  });
  it('分析カード', () => {
    expect(s.card).toBe('出店先は、既存店の実績から分かった立地の種類ごとの売上の見込みを軸にし、人口は補助の条件として比べて選ぶ。');
  });
});
