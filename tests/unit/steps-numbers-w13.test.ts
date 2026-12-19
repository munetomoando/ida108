import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import type { Row } from '../../src/explore/pipeline';
import type { RWork, Step } from '../../src/content/types';

// 第13回（097〜104）：第10回のネット広告（ad_test.csv）を練習の題材にして、提案1枚の5つの欄を作る。
// 本文の数値を CSV から計算して確かめ、第10回のステップで確かめた値（約173円・約8.8%・幅 約141円〜205円・約104万円など）と同じであることも確かめる。
// R の表示（data.frame は有効数字7桁）に合わせた文字列で照合する
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const W = (id: string) => load(id).work as RWork;
const ad = parseCsv(readFileSync('public/data/ad_test.csv', 'utf8'));
const catalog = JSON.parse(readFileSync('content/weeks.json', 'utf8')) as { weeks: { id: number; issue: string; card: string }[] };
const all = (s: Step) => JSON.stringify(s);

const AD = '広告あり', NO = '広告なし';
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const col = (rs: Row[], c: string) => rs.map((r) => Number(r[c]));
const grp = (g: string) => ad.filter((r) => r.group === g);
// 7桁を超える整数の部分は、R でも桁を落とさずに表示される
const p7 = (x: number) => (Math.abs(x) >= 1e7 ? String(Math.round(x)) : String(Number(x.toPrecision(7))));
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

// R の t.test()（Welch）の95%の幅（第10回のテストと同じ計算）
function welch(c: string) {
  const a = col(grp(AD), c), b = col(grp(NO), c);
  const v = (xs: number[]) => { const m = mean(xs); return xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1); };
  const sa = v(a) / a.length, sb = v(b) / b.length;
  const df = (sa + sb) ** 2 / (sa ** 2 / (a.length - 1) + sb ** 2 / (b.length - 1));
  const z = 1.959963984540054;
  const t = z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2);
  const d = mean(a) - mean(b), se = Math.sqrt(sa + sb);
  return { lo: d - t * se, hi: d + t * se };
}

const S = { ad: mean(col(grp(AD), 'sales_yen')), no: mean(col(grp(NO), 'sales_yen')) };
const diff = S.ad - S.no, lift = S.ad / S.no - 1;
const ci = welch('sales_yen');
const profit = (d: number) => d * 20000 * 0.3;
const bal = (cost: number) => ({ b2: profit(diff) - cost, year: (profit(diff) - cost) * 26 });
const man = (x: number) => Math.round(x / 10000);
const IDS = ['097', '098', '099', '100', '101', '102', '103', '104'];

describe('回の作り', () => {
  it('8ステップとも第13回で、依頼する人は経営企画部の部長。分析カードは 104 だけ', () => {
    for (const id of IDS) {
      const s = load(id);
      expect(s.week).toBe(13);
      expect(s.request.from).toBe('経営企画部の部長');
      expect(s.card === null).toBe(id !== '104');
    }
  });
  it('クイズは2つ以上で、書き換えが1つ以上（099・101 が書き換え、100・102 が選択）', () => {
    const kinds = IDS.map((id) => (load(id).work as RWork).quiz?.kind ?? null);
    expect(kinds).toEqual([null, null, 'edit', 'choice', 'edit', 'choice', null, null]);
  });
  it('R のステップは dplyr と ggplot2 と base だけを使い、setup で scipen を置く', () => {
    for (const id of ['099', '100', '101', '102']) {
      const w = W(id);
      expect(w.setup).toContain('options(scipen = 100)');
      const libs = [...(w.setup! + w.code).matchAll(/library\((\w+)\)/g)].map((m) => m[1]);
      for (const l of libs) expect(['dplyr', 'ggplot2']).toContain(l);
      expect(w.data).toEqual(['ad_test.csv']);
    }
  });
});

describe('097 分析カードを見直す', () => {
  const s = load('097');
  it('引用したカードと課題は weeks.json と同じ文', () => {
    for (const n of [9, 10, 11, 12]) {
      const w = catalog.weeks.find((x) => x.id === n)!;
      expect(s.request.text).toContain(`- 第${n}回（${w.issue}）：${w.card}`);
    }
    expect(s.reveal).toContain(`第4回のカード「${catalog.weeks.find((x) => x.id === 4)!.card}」`);
  });
  it('カードや保存した図がなくても進められると書く', () => {
    expect(s.request.text).toContain('まだ手に入れていないカードがあっても、保存した図が1枚もなくても、このステップは進められます');
  });
  it('約45%（第10回 074 と同じ）', () => {
    const clickers = grp(AD).filter((r) => Number(r.clicked) === 1);
    expect(Math.round((mean(col(clickers, 'sales_yen')) / S.no - 1) * 100)).toBe(45);
    expect(all(s)).toContain('約45%');
    expect(all(load('074'))).toContain('約45%');
  });
});

describe('098 結論の1文（第10回の数字）', () => {
  const s = load('098');
  it('約173円（約8.8%）、幅 約141円〜205円、約104万円', () => {
    expect(Math.round(diff)).toBe(173);
    expect((lift * 100).toFixed(1)).toBe('8.8');
    expect([Math.round(ci.lo), Math.round(ci.hi)]).toEqual([141, 205]);
    expect(man(profit(diff))).toBe(104);
    for (const t of ['約173円（約8.8%）', '約141円〜205円', '約104万円']) expect(s.request.text).toContain(t);
    // 第10回で確かめた値と同じ
    expect(load('077').result).toContain('141.2952 と 205.2864');
    expect(load('079').result).toContain('1039745円（約104万円）');
  });
});

describe('099 図の題と軸の名前', () => {
  const s = load('099');
  it('書き換えは y の1か所だけ', () => {
    expect(diffLines(W('099').code, edit('099').solution)).toEqual([['       y = "sales")', '       y = "1人あたりの購入金額（円）")']]);
  });
  it('題の約173円は差の値。図は保存できる', () => {
    expect(W('099').code).toContain('約173円多い');
    expect(W('099').saveFigure).toBe(true);
    expect(s.request.text).toContain('保存していなくても、ここで同じ図を作り直せます');
  });
  it('173円の差は棒の1割弱（080 と同じ言い方）', () => {
    expect(diff / S.no).toBeLessThan(0.1);
    expect(s.reveal).toContain('棒の高さの1割弱');
  });
});

describe('100 数字を計算し直す', () => {
  const s = load('100');
  it('members 40000・ad 2132.25・no_ad 1958.959・diff 173.2908・lift 0.08846064', () => {
    expect(ad).toHaveLength(40000);
    expect([p7(S.ad), p7(S.no), p7(diff), p7(lift)]).toEqual(['2132.25', '1958.959', '173.2908', '0.08846064']);
    for (const t of ['members が 40000', 'ad が 2132.25', 'no_ad が 1958.959', 'diff が 173.2908', 'lift が 0.08846064']) expect(s.result).toContain(t);
    expect(load('075').result).toContain('173.2908円、lift は 0.08846064');
  });
  it('2万人分で約347万円（079 と同じ）', () => {
    expect(man(diff * 20000)).toBe(347);
    expect(JSON.stringify(W('100').quiz)).toContain('約347万円');
    expect(load('079').result).toContain('約347万円');
  });
  it('予想の範囲に答えが入る', () => {
    const p = s.predict[0];
    if (p.type !== 'number') throw new Error('数の予想のはず');
    expect(diff).toBeGreaterThan(p.min);
    expect(diff).toBeLessThan(p.max);
  });
});

describe('101 打ち手の金額', () => {
  const s = load('101');
  it('書き換えは cost の1か所だけ', () => {
    expect(diffLines(W('101').code, edit('101').solution)).toEqual([[
      'cost <- 2000000   # 2週間の広告費（円。架空の見積もり）', 'cost <- 1000000   # 2週間の広告費（円。架空の見積もり）']]);
  });
  it('200万円：1039745・−960255.2・−24966635。100万円：39744.8・1033365', () => {
    const a = bal(2000000), b = bal(1000000);
    expect([p7(profit(diff)), p7(a.b2), p7(a.year)]).toEqual(['1039745', '-960255.2', '-24966635']);
    expect([p7(b.b2), p7(b.year)]).toEqual(['39744.8', '1033365']);
    for (const t of ['profit_2w が 1039745円（約104万円）', 'balance_2w が −960255.2円', '−24966635円（約2,497万円の赤字）', '39744.8円（約4万円）', '1033365円（約103万円）'])
      expect(s.result).toContain(t);
    expect([man(-a.year), man(b.b2), man(b.year)]).toEqual([2497, 4, 103]);
    expect(load('079').result).toContain('−960255.2円');
  });
  it('幅の下の端の約141円では、2週間の粗利は約85万円で100万円を下回る（作り手の計算）', () => {
    expect(man(profit(ci.lo))).toBe(85);
    expect(profit(ci.lo)).toBeLessThan(1000000);
    expect(s.reveal).toContain('作り手が幅の下の端の約141円で計算すると、2週間の粗利は約85万円');
  });
  it('予想の範囲に答え（約103万円）が入る', () => {
    const p = s.predict[0];
    if (p.type !== 'number') throw new Error('数の予想のはず');
    expect(bal(1000000).year / 10000).toBeGreaterThan(p.min);
    expect(bal(1000000).year / 10000).toBeLessThan(p.max);
  });
});

describe('102 言えないこと（103・104 を省いても回が終わる）', () => {
  const s = load('102');
  it('データは6列。日付の列はない', () => {
    expect(Object.keys(ad[0])).toEqual(['member_id', 'group', 'age_group', 'clicked', 'visits', 'sales_yen']);
    expect(s.result).toContain('40000 obs. of  6 variables');
  });
  it('種明かしで5つの欄がそろい、098〜101 と同じ文を使う', () => {
    expect(s.reveal).toContain('これで、提案1枚の5つの欄がそろいました');
    const concl = load('098').predict[0];
    if (concl.type !== 'choice') throw new Error('選択の予想のはず');
    expect(s.reveal).toContain(`1. 結論：${concl.options[1]}`);
    for (const t of ['約173円（約8.8%）', '約141円〜205円', '約103万円']) expect(s.reveal).toContain(t);
    expect(s.reveal).not.toMatch(/省/);
  });
});

describe('103 質問への備え（第10回の数字）', () => {
  it('10代の幅 −55円〜211円、10代の lift 0.0384（078 と同じ）', () => {
    const s = load('103');
    expect(s.reveal).toContain('−55円〜211円');
    expect(load('078').reveal).toContain('−55円〜211円');
    expect(all(s)).toContain('0.0384');
    expect(load('078').result).toContain('10代が 0.0384');
  });
});

describe('104 読み直しと分析カード', () => {
  const s = load('104');
  it('下書きの結論と図の題は 098・099 と同じ文', () => {
    const concl = load('098').predict[0];
    if (concl.type !== 'choice') throw new Error('選択の予想のはず');
    expect(s.request.text).toContain(`1. 結論：${concl.options[1]}`);
    expect(W('099').code).toContain('2週間の1人あたりの購入金額は、広告ありの群が約173円多い');
    expect(s.request.text).toContain('題「2週間の1人あたりの購入金額は、広告ありの群が約173円多い」');
  });
  it('種明かしから「提案1枚」の画面（#/proposal）へ案内する', () => {
    expect(s.reveal).toContain('[「提案1枚」の画面](#/proposal)');
  });
  it('分析カード', () => {
    expect(s.card).toBe('提案は、結論・根拠の図・数字・打ち手・注意点の順に、1枚にまとめる。');
    expect(s.card).toBe(catalog.weeks.find((w) => w.id === 13)!.card);
  });
});
