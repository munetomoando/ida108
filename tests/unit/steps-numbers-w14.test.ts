import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import type { Step } from '../../src/content/types';

// 第14回（105〜108）：グループの発表。例のグループは第12回の出店先（daily_sales.csv・stores.csv・population.csv）を課題に選ぶ。
// 本文に出す数値を CSV から計算して確かめ、第12回のステップに書いた値と同じであることも確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const csv = (f: string) => parseCsv(readFileSync(`public/data/${f}`, 'utf8'));
const stores = csv('stores.csv');
const ds = csv('daily_sales.csv');
const pop = csv('population.csv');
const catalog = JSON.parse(readFileSync('content/weeks.json', 'utf8')) as { weeks: { id: number; card: string; steps: { id: string; title: string }[] }[] };
const all = (s: Step) => JSON.stringify(s);
const IDS = ['105', '106', '107', '108'];

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** 約○万（小数1桁） */
const man1 = (x: number) => (x / 10000).toFixed(1);
const area = new Map(stores.map((r) => [String(r.store_id), String(r.area_type)]));
const city = new Map(stores.map((r) => [String(r.store_id), String(r.city)]));
const popOf = new Map(pop.map((r) => [String(r.city), r]));
const storeDay = new Map<string, number>();
for (const r of ds) {
  const k = `${r.store_id}|${r.date}`;
  storeDay.set(k, (storeDay.get(k) ?? 0) + Number(r.sales_yen));
}
const days = [...storeDay.entries()].map(([k, sales]) => ({ id: k.split('|')[0], date: k.split('|')[1], sales }));
const storeMean = new Map(stores.map((r) => { const id = String(r.store_id); return [id, mean(days.filter((d) => d.id === id).map((d) => d.sales))]; }));
const byArea = (a: string) => {
  const ids = stores.map((r) => String(r.store_id)).filter((id) => area.get(id) === a);
  const ms = ids.map((id) => storeMean.get(id)!);
  return { n: ids.length, sales: mean(days.filter((d) => area.get(d.id) === a).map((d) => d.sales)), low: Math.min(...ms), high: Math.max(...ms),
    pop: mean(ids.map((id) => Number(popOf.get(city.get(id)!)!.population))) };
};
const A = Object.fromEntries(['駅前', 'オフィス', '住宅地', '郊外'].map((a) => [a, byArea(a)]));
const score = (c: string, a: string) => A[a].sales / 10000 + Number(popOf.get(c)!.population) / 100000;

describe('回の作り', () => {
  it('4ステップとも第14回で操作はない。依頼は 105〜107 が経営企画部の部長、108 が社長。分析カードは 108 だけで weeks.json と同じ文', () => {
    const w = catalog.weeks.find((x) => x.id === 14)!;
    expect(w.steps.map((s) => s.id)).toEqual(IDS);
    for (const id of IDS) {
      const s = load(id);
      expect(s.week).toBe(14);
      expect(s.work.type).toBe('none');
      expect(s.request.from).toBe(id === '108' ? 'Open24H の社長' : '経営企画部の部長');
      expect(s.card).toBe(id === '108' ? w.card : null);
    }
  });
  it('105・106 は提案1枚の画面へリンクする。108 は続きを学ぶ先として da108 を案内する', () => {
    for (const id of ['105', '106']) expect(all(load(id))).toContain('[「提案1枚」の画面](#/proposal)');
    expect(load('108').reveal).toContain('(https://munetomoando.github.io/da108/)');
    expect(load('108').reveal).toContain('Rデータ分析 108ステップ（da108）');
  });
  it('メンバーは役割（メンバーA〜D）で書き、氏名は出さない。氏名は印刷した紙に書くと案内する', () => {
    for (const id of IDS) expect(all(load(id))).not.toMatch(/さん/);
    expect(load('106').reveal).toContain('氏名は画面に入力せず、印刷した紙に手で書きます');
  });
  it('107 の6分の流れは、合わせてちょうど6分', () => {
    const r = load('107').reveal;
    const spans = [...r.matchAll(/(\d):(\d\d)〜(\d):(\d\d)/g)].map((m) => [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])]);
    expect(spans).toHaveLength(6);
    expect(spans[0][0]).toBe(0);
    for (let i = 1; i < spans.length; i++) expect(spans[i][0]).toBe(spans[i - 1][1]);
    expect(spans[spans.length - 1][1]).toBe(360);
  });
});

describe('106 図の題と軸の名前の直し方', () => {
  it('096 の図には題も labs() もなく、最後の行は geom_col()。106 は labs() を足す例を示す', () => {
    const code = (load('096').work as { code: string }).code;
    expect(code).not.toContain('labs(');
    expect(code.trimEnd().endsWith('geom_col()')).toBe(true);
    expect(code).toContain('aes(x = score, y = city');
    expect(load('106').reveal).toContain('`geom_col()` のあとに、ステップ99と同じように `labs()` を足して');
    expect(load('106').reveal).toContain('+ labs(title = "駅前の中野区と立川市の点数が高い", x = "点数", y = "候補地")');
  });
  it('市川市はすでに 095・096 の候補', () => {
    expect((load('096').work as { code: string }).code).toContain('千葉県市川市');
    expect(JSON.stringify(load('106').check)).toContain('人口の多い千葉県市川市も、調べ始める候補に加える');
  });
});

describe('第12回の数字（例のグループの課題）', () => {
  it('20店・2年分（731日）。駅前は6店、住宅地は6店', () => {
    expect(stores).toHaveLength(20);
    expect(new Set(days.map((d) => d.date)).size).toBe(731);
    expect([A['駅前'].n, A['住宅地'].n]).toEqual([6, 6]);
    expect(load('107').request.text).toContain('20店の2年分');
    expect(load('106').reveal).toContain('既存の駅前の6店');
    expect(load('108').reveal).toContain('住宅地の6店');
  });
  it('107：1店1日の売上の平均は 525466・406225・370092・362646 円（089 と同じ）', () => {
    const v = ['駅前', 'オフィス', '郊外', '住宅地'].map((a) => Math.round(A[a].sales));
    expect(v).toEqual([525466, 406225, 370092, 362646]);
    expect(load('107').request.text).toContain('駅前が525466円、オフィスが406225円、郊外が370092円、住宅地が362646円');
    expect(load('089').result).toContain('525466.（約52.5万円）');
  });
  it('約52.5万円（約52万5千円）、既存店の幅 約44.5万〜66.3万円（094 と同じ）', () => {
    expect([man1(A['駅前'].sales), man1(A['駅前'].low), man1(A['駅前'].high)]).toEqual(['52.5', '44.5', '66.3']);
    expect(load('106').reveal).toContain('平均約52.5万円。いちばん少ない店でも約44.5万円');
    expect(all(load('107'))).toContain('約52万5千円');
    expect(all(load('108'))).toContain('約52.5万円');
    expect(all(load('108'))).toContain('約44.5万〜66.3万円');
    expect(load('094').reveal).toContain('約44.5万〜66.3万円');
  });
  it('107：駅前は、ほかの立地より1日に約12万〜16万円多い（089 と同じ）', () => {
    const d = ['オフィス', '郊外', '住宅地'].map((a) => A['駅前'].sales - A[a].sales);
    expect(Math.round(Math.min(...d) / 10000)).toBe(12);
    expect(Math.round(Math.max(...d) / 10000)).toBe(16);
    expect(all(load('107'))).toContain('約12万〜16万円多');
    expect(load('089').reveal).toContain('約12万〜16万円多く');
  });
  it('108：住宅地は人口の平均が約62.1万人でいちばん多く、売上は約36.3万円でいちばん少ない（093 と同じ）', () => {
    const areas = Object.keys(A);
    expect(areas.reduce((m, a) => (A[a].pop > A[m].pop ? a : m))).toBe('住宅地');
    expect(areas.reduce((m, a) => (A[a].sales < A[m].sales ? a : m))).toBe('住宅地');
    expect([man1(A['住宅地'].pop), man1(A['住宅地'].sales)]).toEqual(['62.1', '36.3']);
    const s = load('108');
    expect(s.reveal).toContain('人口の平均が約62.1万人で、4つの立地の中でいちばん多いのに、1店1日の売上は約36.3万円でいちばん少ない');
    expect(all(s)).toContain('約36.3万円');
    expect(load('093').result).toContain('621183.人（約62.1万人）');
  });
  it('108：点数は中野区が約56点、立川市が約54点、差は約1.6点（095・096 と同じ）', () => {
    const n = score('東京都中野区', '駅前'), t = score('東京都立川市', '駅前');
    expect([Math.round(n), Math.round(t), (n - t).toFixed(1)]).toEqual([56, 54, '1.6']);
    expect(load('108').reveal).toContain('中野区が約56点、立川市が約54点で、差は約1.6点');
    expect(load('096').result).toContain('駅前の中野区（約56点）と立川市（約54点）');
    expect(load('095').reveal).toContain('約1.6点');
  });
});
