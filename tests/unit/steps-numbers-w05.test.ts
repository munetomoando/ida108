import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../src/explore/csv';
import { runPipeline } from '../../src/explore/pipeline';
import type { Agg, Filter, Pipeline, Row } from '../../src/explore/pipeline';
import type { ExploreWork, Step } from '../../src/content/types';

// 第5回（033〜040）の本文に書いた数値を、survey.csv・survey_coded.csv から runPipeline で計算して確かめる
const load = (id: string): Step => JSON.parse(readFileSync(`content/steps/${id}.json`, 'utf8'));
const raw = parseCsv(readFileSync('public/data/survey.csv', 'utf8'));
const coded = parseCsv(readFileSync('public/data/survey_coded.csv', 'utf8'));
const truth = JSON.parse(readFileSync('data-raw/truth.json', 'utf8')).survey;
const N: Agg = { col: 'response_id', fn: 'count', as: 'n' };
const DESC = [{ col: 'n', desc: true }];
const work = (s: Step) => s.work as ExploreWork;
const data = (s: Step) => (work(s).data === 'survey.csv' ? raw : coded);
const goal = (s: Step) => runPipeline(data(s), work(s).goal!);
const first = (s: Step) => runPipeline(data(s), work(s).pipeline);
const count = (rows: Row[], filter: Filter[] = []) => Number(runPipeline(rows, { filter, summarize: [N] })[0].n);
const nOf = (rs: Row[], col: string, v: unknown) => Number(rs.find((r) => r[col] === v)!.n);
const pct = (a: number, b: number) => `約${Math.round((a / b) * 100)}%`;
const r1 = (v: unknown) => `約${Number(v).toFixed(1)}`;
const IDS = ['033', '034', '035', '036', '037', '038', '039', '040'];
const byFav = (rows: Row[], col: string) => runPipeline(rows, { group: [col], summarize: [N], arrange: DESC });
const byTopic = (filter: Filter[] = []) => runPipeline(coded, { filter, group: ['topic'], summarize: [N], arrange: DESC });

describe('第5回の共通', () => {
  it('8ステップとも survey か survey_coded を使い、依頼は商品企画部の課長。色分けは使わない', () => {
    for (const id of IDS) {
      const s = load(id);
      expect(['survey.csv', 'survey_coded.csv']).toContain(work(s).data);
      expect(s.request.from).toBe('商品企画部の課長');
      expect(work(s).goal?.chart?.color).toBeUndefined();
      expect(work(s).pipeline.chart?.color).toBeUndefined();
    }
  });
  it('回答は800件で、Q0001〜Q0800、全20店、2025年11月。survey_coded は survey に2列を足しただけ', () => {
    expect(raw).toHaveLength(800);
    expect(raw[0].response_id).toBe('Q0001');
    expect(raw[799].response_id).toBe('Q0800');
    expect(runPipeline(raw, { group: ['store_id'], summarize: [N] })).toHaveLength(20);
    expect(raw.every((r) => String(r.date).startsWith('2025-11-'))).toBe(true);
    coded.forEach((r, i) => {
      const { favorite_std: _f, topic: _t, ...rest } = r;
      expect(rest).toEqual(raw[i]);
    });
    const t = load('033').request.text;
    expect(t).toContain('全20店で800件');
    expect(t).toContain('Q0001〜Q0800');
    expect(t).toContain('2025年11月');
  });
  it('満足度は1〜5の整数で、本文では「5が最も満足」と向きを示す', () => {
    expect(new Set(raw.map((r) => r.satisfaction))).toEqual(new Set([1, 2, 3, 4, 5]));
    for (const id of ['033', '037', '039']) expect(load(id).request.text).toMatch(/5が最も満足、1が最も不満/);
  });
});

describe('033 回答を読む', () => {
  const s = load('033');
  const g = goal(s);
  it('最初の表は800行。満足度1は59件で、そのうちレジ・会計の待ち時間についての意見は30件', () => {
    expect(first(s)).toHaveLength(800);
    expect(g).toHaveLength(59);
    expect(s.result).toContain('満足度が1の回答は59件');
    expect(s.reveal).toContain('満足度1の59件のうち、30件はレジや会計の待ち時間');
    const c = runPipeline(coded, { filter: [{ col: 'satisfaction', op: '==', value: 1 }, { col: 'topic', op: '==', value: 'レジの待ち時間' }], summarize: [N] });
    expect(c[0].n).toBe(30);
  });
  it('引用した回答は CSV のとおりで、満足度1の表の最初の50行に入る', () => {
    const quotes: [string, string][] = [['Q0006', 'レジ待ちが長い！'], ['Q0014', 'お昼の会計に時間がかかりすぎる。'], ['Q0019', '朝のレジがいつも混んでいて待たされる。']];
    for (const [id, c] of quotes) {
      const i = g.findIndex((r) => r.response_id === id);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(50);
      expect(g[i].comment).toBe(c);
      expect(s.result).toContain(`${id} の「${c}」`);
    }
  });
});

describe('034 書き方をそろえずに数える', () => {
  const s = load('034');
  const g = goal(s);
  it('1位はおにぎり107件、2位スイーツ69件、3位コーヒー68件。26行', () => {
    expect(g).toHaveLength(26);
    expect([g[0].favorite, g[0].n, g[1].favorite, g[1].n, g[2].favorite, g[2].n]).toEqual(['おにぎり', 107, 'スイーツ', 69, 'コーヒー', 68]);
    expect(g[0].favorite).toBe(truth.raw_top);
    expect(s.result).toContain('{{answer}}** で107件');
    expect(s.result).toContain('スイーツの69件');
    expect(s.result).toContain('コーヒーの68件');
    expect(s.reveal).toContain('26行');
    expect(work(s).answerFrom).toEqual({ row: 0, col: 'favorite' });
    expect(first(s)).toEqual([{ n: 800 }]);
  });
});

describe('035 からあげの書き方', () => {
  const s = load('035');
  const g = goal(s);
  const names = g.map((r) => r.favorite as string);
  const kara = truth.variants['からあげ'] as string[];
  it('からあげは6通りで、件数は本文のとおり。合わせて160件で、おにぎり（そのままの書き方）の107件より多い', () => {
    expect(kara).toHaveLength(6);
    let sum = 0;
    for (const v of kara) {
      const n = nOf(g, 'favorite', v);
      sum += n;
      expect(s.result).toContain(`${v}${n}件`);
    }
    expect(sum).toBe(160);
    expect(s.reveal).toContain('からあげは160件で、おにぎりの107件より多く');
    expect(Math.max(...kara.map((v) => nOf(g, 'favorite', v)))).toBe(nOf(g, 'favorite', '唐揚げ'));
    expect(s.reveal).toContain(`「唐揚げ」でも${nOf(g, 'favorite', '唐揚げ')}件`);
  });
  it('名前の順では、ひらがな・カタカナ・漢字で書き始める行が離れて並ぶ', () => {
    expect(names[names.indexOf('から揚げ') - 1]).toBe('からあげ');
    expect(names.indexOf('カラアゲ')).toBeGreaterThan(names.indexOf('アイス'));
    expect(names.slice(names.indexOf('唐あげ'), names.indexOf('唐あげ') + 3)).toEqual(['唐あげ', '唐揚', '唐揚げ']);
    expect(names.indexOf('カラアゲ') - names.indexOf('から揚げ')).toBeGreaterThan(5);
  });
  it('ほかの商品の書き方の件数（オニギリ20・お握り11・珈琲17・こーひー11）', () => {
    for (const [v, n] of [['オニギリ', 20], ['お握り', 11], ['珈琲', 17], ['こーひー', 11]] as const) {
      expect(nOf(g, 'favorite', v)).toBe(n);
      expect(s.reveal).toContain(`${v}${n}件`);
    }
  });
});

describe('036 そろえた列で数え直す', () => {
  const s = load('036');
  const g = goal(s);
  it('1位からあげ160件、おにぎり138件（107件から）、コーヒー110件、弁当106件。9行', () => {
    expect(g).toHaveLength(9);
    expect(g.slice(0, 4).map((r) => [r.favorite_std, r.n])).toEqual([['からあげ', 160], ['おにぎり', 138], ['コーヒー', 110], ['弁当', 106]]);
    expect(g[0].favorite_std).toBe(truth.favorite_top);
    expect(s.result).toContain('{{answer}}** の160件');
    expect(s.result).toContain('107件から138件');
    expect(s.result).toContain('コーヒーの110件');
    expect(s.result).toContain('弁当の106件');
    expect(s.result).toContain('26行から9行');
    expect(first(s)[0]).toEqual({ favorite: 'おにぎり', n: 107 });
  });
  it('種明かしの対応表は CSV の favorite → favorite_std と一致する', () => {
    const map = new Map<string, Set<string>>();
    for (const r of coded) {
      const k = r.favorite_std as string;
      if (!map.has(k)) map.set(k, new Set());
      map.get(k)!.add(r.favorite as string);
    }
    const lines = s.reveal.split('\n').filter((l) => l.startsWith('- '));
    expect(lines).toHaveLength(map.size);
    for (const l of lines) {
      const [k, vs] = l.slice(2).split('：');
      expect(new Set(vs.split('・')), k).toEqual(map.get(k));
    }
  });
});

describe('037 満足度の分かれ方', () => {
  const s = load('037');
  const g = goal(s);
  it('平均3.4。1:59・2:126・3:208・4:250・5:157。いちばん多いのは4', () => {
    const avg = runPipeline(raw, { summarize: [{ col: 'satisfaction', fn: 'mean', as: 'a' }] })[0].a;
    expect(Number(avg).toFixed(1)).toBe('3.4');
    expect(s.request.text).toContain('3.4');
    expect(g.map((r) => [r.satisfaction, r.n])).toEqual([[1, 59], [2, 126], [3, 208], [4, 250], [5, 157]]);
    expect(s.result).toContain('4で250件');
    expect(s.result).toContain('1は59件、2は126件、3は208件、5は157件');
    expect(s.check[0].options[2].why).toContain('平均は3.4');
  });
  it('満足度2以下は185件（約23%）', () => {
    const n = count(raw, [{ col: 'satisfaction', op: '<=', value: 2 }]);
    expect(n).toBe(185);
    expect(s.reveal).toContain(`185件（${pct(n, 800)}）`);
    expect(load('040').check[1].options[1].why).toContain(pct(n, 800));
  });
});

describe('038 意見を話題に分ける', () => {
  const s = load('038');
  const g = goal(s);
  it('意見は32通り（空欄を含む）。話題は品ぞろえ209・接客156・レジの待ち時間144・価格110・特になし92・清潔さ89', () => {
    expect(first(s)).toHaveLength(32);
    expect(first(s).some((r) => r.comment === '')).toBe(true);
    expect(s.request.text).toContain('32行');
    expect(g.map((r) => [r.topic, r.n])).toEqual([['品ぞろえ', 209], ['接客', 156], ['レジの待ち時間', 144], ['価格', 110], ['特になし', 92], ['清潔さ', 89]]);
    expect(s.result).toContain('{{answer}}** で209件');
    expect(s.result).toContain('接客の156件、レジの待ち時間の144件、価格の110件、特になしの92件、清潔さの89件');
  });
  it('例に出した意見は CSV にあり、本文の話題に分けられている', () => {
    const topicOf = (c: string) => new Set(coded.filter((r) => r.comment === c).map((r) => r.topic));
    expect(topicOf('レジが早くて助かります。')).toEqual(new Set(['レジの待ち時間']));
    expect(topicOf('レジ待ちが長い！')).toEqual(new Set(['レジの待ち時間']));
    expect(topicOf('特にない。')).toEqual(new Set(['特になし']));
    expect(topicOf('')).toEqual(new Set(['特になし']));
    expect(topicOf('新しい商品がよく入っていて楽しいです。')).toEqual(new Set(['品ぞろえ']));
    expect(topicOf('品ぞろえがもう少しほしい。')).toEqual(new Set(['品ぞろえ']));
    expect(topicOf('欲しいものがだいたいそろっています。')).toEqual(new Set(['品ぞろえ']));
  });
});

describe('039 満足度2以下の話題', () => {
  const s = load('039');
  const g = goal(s);
  it('185件のうちレジの待ち時間が85件（約46%）で1位。次は価格29・接客24・品ぞろえ22・清潔さ17・特になし8', () => {
    expect(g.map((r) => [r.topic, r.n])).toEqual([['レジの待ち時間', 85], ['価格', 29], ['接客', 24], ['品ぞろえ', 22], ['清潔さ', 17], ['特になし', 8]]);
    expect(g[0].topic).toBe(truth.low_satisfaction_topic);
    expect(s.result).toContain('185件で、いちばん多い話題は **{{answer}}** の85件');
    expect(s.result).toContain('価格の29件、接客の24件、品ぞろえの22件、清潔さの17件、特になしの8件');
    expect(s.reveal).toContain(`${pct(85, 185)}を占めます`);
    expect(s.reveal).toContain('全体では3位（144件）');
  });
  it('満足度4以上では品ぞろえ138件、レジの待ち時間24件', () => {
    const h = byTopic([{ col: 'satisfaction', op: '>=', value: 4 }]);
    expect(nOf(h, 'topic', '品ぞろえ')).toBe(138);
    expect(nOf(h, 'topic', 'レジの待ち時間')).toBe(24);
    expect(h[0].topic).toBe('品ぞろえ');
    expect(s.reveal).toContain('満足度が4以上の回答で138件');
    expect(s.reveal).toContain('満足度4以上のレジの待ち時間は24件');
  });
});

describe('040 2つの案の順番', () => {
  const s = load('040');
  const g = goal(s);
  const a = (t: string) => r1(g.find((r) => r.topic === t)!.avg_sat);
  it('話題ごとの満足度の平均：品ぞろえ・接客 約3.8、特になし 約3.7、清潔さ 約3.5、価格 約3.0、レジの待ち時間 約2.4（いちばん低い）', () => {
    expect([a('品ぞろえ'), a('接客'), a('特になし'), a('清潔さ'), a('価格'), a('レジの待ち時間')]).toEqual(['約3.8', '約3.8', '約3.7', '約3.5', '約3.0', '約2.4']);
    expect(s.result).toContain('品ぞろえと接客が約3.8、特になしが約3.7、清潔さが約3.5、価格が約3.0で、レジの待ち時間だけが約2.4');
    const min = [...g].sort((x, y) => Number(x.avg_sat) - Number(y.avg_sat))[0];
    expect(min.topic).toBe('レジの待ち時間');
    expect(s.reveal).toContain('約2.4と6つの話題でいちばん低く');
  });
  it('からあげ160件（800件の20%）、レジの待ち時間144件、満足度2以下の約46%', () => {
    expect(nOf(byFav(coded, 'favorite_std'), 'favorite_std', 'からあげ')).toBe(160);
    expect(s.reveal).toContain('からあげで160件（800件の20%）');
    expect(nOf(byTopic(), 'topic', 'レジの待ち時間')).toBe(144);
    expect(s.reveal).toContain('レジの待ち時間の話題は144件');
    expect(s.reveal).toContain(`満足度2以下の回答の${pct(85, 185)}`);
  });
  it('確認2の数値（107件・160件）', () => {
    expect(s.check[1].options[0].why).toContain('おにぎりの107件');
    expect(s.check[1].options[0].why).toContain('からあげの160件');
  });
});

describe('レビュー後の修正の照合', () => {
  it('035：034 の多い順の表で、唐揚げ（46件）は26行の途中（7行目）にある', () => {
    const g = goal(load('034'));
    const i = g.findIndex((r) => r.favorite === '唐揚げ');
    expect(i).toBe(6);
    expect(g[i].n).toBe(46);
    expect(load('035').request.text).toContain('表の途中に『唐揚げ』');
  });
  it('036：最初の表はステップ34の goal と同じ（多い順）', () => {
    expect(first(load('036')).map((r) => [r.favorite, r.n])).toEqual(goal(load('034')).map((r) => [r.favorite, r.n]));
    expect(load('036').request.text).toContain('ステップ34と同じ');
  });
  it('038：「いつもありがとうございます。」は特になし', () => {
    expect(new Set(coded.filter((r) => r.comment === 'いつもありがとうございます。').map((r) => r.topic))).toEqual(new Set(['特になし']));
    expect(load('038').request.text).toContain('「いつもありがとうございます。」');
  });
  it('040：両方の案の根拠の数値（約46%・約2.4・20%）', () => {
    const s = load('040');
    const g = goal(s);
    const reji = r1(g.find((r) => r.topic === 'レジの待ち時間')!.avg_sat);
    const kara = nOf(byFav(coded, 'favorite_std'), 'favorite_std', 'からあげ');
    expect(s.reveal).toContain(`満足度2以下の回答の${pct(85, 185)}、満足度の平均は${reji}`);
    expect(s.reveal).toContain(`回答の${Math.round((kara / 800) * 100)}%が挙げている`);
    expect(s.reveal).toContain('どちらを選んでも、データの根拠と、このデータでは分からないことを添えて説明します');
    expect(s.reveal).not.toContain('次の会議で出せます');
    expect(s.request.text).toContain('店舗運営部に提案する');
    expect(s.check[0].options[0].why).toContain('来なくなった理由によって、ずれ方は変わります');
  });
});
