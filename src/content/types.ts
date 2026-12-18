import type { Pipeline, PipelineStage } from '../explore/pipeline';

export type Option = { text: string; correct?: boolean; why: string };

/** 予想。number は数値で、choice は選択肢で答える。答え合わせは「結果」の段で行う */
export type Predict =
  | { id: string; type: 'number'; prompt: string; unit?: string; min: number; max: number }
  | { id: string; type: 'choice'; prompt: string; options: string[] };

/** 画面の操作（第1〜7回）。locked の段は学生が変えられない。answerFrom は結果の段で予想と比べる値の場所 */
export type ExploreWork = {
  type: 'explore';
  data: string;                 // public/data のファイル名
  pipeline: Pipeline;           // 最初に表示する状態
  editable: PipelineStage[];    // 学生が変えられる段
  goal?: Pipeline;              // この状態にすれば「できた」とする（省くと操作は自由）
  answerFrom?: { row: number; col: string };
  saveFigure?: boolean;
};

/** R のステップ（第8回から）。quiz があれば、そこで1か所の書き換えか選択を求める */
export type RWork = {
  type: 'r';
  data: string[];
  setup?: string;               // 学生に見せずに先に実行するコード
  code: string;                 // 学生が実行するコード（最初の状態）
  quiz?: RQuizChoice | RQuizEdit;
  answerFrom?: string;          // 予想と比べる値を返す R の式
  saveFigure?: boolean;
};
export type RQuizChoice = { kind: 'choice'; question: string; options: Option[] };
export type RQuizEdit = { kind: 'edit'; question: string; solution: string; check: string; hints: string[] };

export type Step = {
  id: string; week: number; title: string;
  request: { from: string; text: string };      // 依頼。from は「店舗運営部の課長」など
  predict: Predict[];
  work: ExploreWork | RWork | { type: 'none' };
  result: string;                                // {{answer}} を結果の値で置き換える
  reveal: string;
  name: { term: string; en: string; definition: string; job: string } | null;   // job = 現場でどの職種がどう使うか
  check: { question: string; options: Option[] }[];
  card: string | null;                           // 各回の最後のステップだけ
};

export type CatalogStep = { id: string; title: string };
export type Week = { id: number; dept: string; partner?: string; issue: string; mode: 'explore' | 'r'; card: string; steps: CatalogStep[] };
export type Catalog = { weeks: Week[] };
