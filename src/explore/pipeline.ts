// パイプライン（画面の操作を表すデータ構造）の型。計算（runPipeline など）はタスク4で実装する
export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export type Filter = { col: string; op: '==' | '!=' | '>' | '>=' | '<' | '<=' | 'in'; value: Cell | Cell[] };
export type Agg = { col: string; fn: 'sum' | 'mean' | 'median' | 'count' | 'max' | 'min'; as: string };
export type Pipeline = {
  filter?: Filter[];
  mutate?: { as: string; expr: string }[];     // 例 "sales / customers"。四則演算と列名だけ
  group?: string[];
  summarize?: Agg[];
  arrange?: { col: string; desc?: boolean }[];
  head?: number;
  chart?: { kind: 'bar' | 'line' | 'scatter' | 'hist'; x: string; y?: string; color?: string };
};
export type PipelineStage = 'filter' | 'mutate' | 'group' | 'summarize' | 'arrange' | 'head' | 'chart';
