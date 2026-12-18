# データ分析入門 108ステップ（ids108）

R もプログラミングも初めての学部ゼミの学生が、90分の演習14回（1回8ステップ、1ステップ約10分）で、ビジネスの課題をデータで解く体験をするための Web 教材です。
学生は架空のコンビニチェーン「Open24H」の新入社員として、回ごとに店舗運営・販売促進・人事・経営企画などの部署に配属され、最後の回で経営会議に出す提案を1枚にまとめて発表します。

- 第1〜7回は、画面の部品で表の並べ替え・絞り込み・集計・グラフを操作します
- 第8回からは、用意された R のコードを実行して分析を進め、ときどきコードの1か所を書き換えるクイズで書き方を学びます
- R はブラウザの中で動きます（[webR](https://docs.r-wasm.org/webr/)）。webR 本体とパッケージ（dplyr・ggplot2）はサイトに同梱し、実行時に外部へ通信しません
- 進捗はブラウザの localStorage（キー `ids108.v1`）にだけ保存します。学生番号・氏名は保存しません
- 公開先（予定）：GitHub Pages の `/ids108/`

Open24H と取引先・競合は架空の会社で、売上などの社内のデータは教材用に作ったものです。

著者：安藤至大（日本大学経済学部）

## 開発

Node.js 22 と、テスト用に R（dplyr・ggplot2・readr・jsonlite）を使います。

```
npm install
npm run dev          # 開発サーバー（先に webR 本体とパッケージを public/webr*/ に置く）
npm run validate     # 教材（content/）をスキーマと内容の決まりで検証する
npm test             # 単体テスト（Vitest）。R があれば、画面の操作と R のコードの結果の一致も確かめる
npm run build        # 検証 → webR の同梱 → 型検査 → dist/ にビルド
npm run test:e2e     # 画面のテスト（Playwright）
Rscript tests/r/run_solutions.R      # R のステップの正解コードを実行して判定を確かめる（回を指定するときは 8 などを付ける）
Rscript tests/r/test_synth.R         # 合成データに仕込んだ効果を、教材の比べ方で取り出せるか確かめる
```

合成データは `Rscript data-raw/make_all.R` で作り直せます（乱数の種は固定）。

GitHub Actions（`.github/workflows/ci.yml`）は、main への push でテスト・ビルドを行い GitHub Pages へ公開します。R のテストと E2E は、Actions の画面の「Run workflow」で full にチェックを入れたときだけ実行します。

## 構成

```
content/weeks.json         14回の目次（配属先・課題・分析カード・各ステップの題名）
content/steps/NNN.json     ステップ本体（依頼→予想→操作・実行→結果→種明かしと命名→確認）
schema/step.schema.json    ステップのスキーマ
scripts/                   教材の検証（validate-content.mjs・content-rules.mjs）、webR の同梱（vendor-webr.mjs）
data-raw/                  合成データの生成（R）と、仕込んだ効果の値（truth.json、教員用）
public/data/*.csv          学生が使うデータ
r/ids108check.R            R のクイズの判定
src/explore/               画面の操作（パイプライン）の計算と、同じ処理の R のコード
src/runtime/               webR の実行・判定・エラーの日本語化
src/components/, src/pages/  画面
tests/unit/, tests/r/, tests/e2e/   テスト
docs/                      設計書・実装計画・データの根拠
```

## データの出典

社内のデータ（売上・来店客数など）は合成データです。合成の仮定と、現場の傾向として使った公的統計・研究の出典（ページと取得日）は `docs/20261218ids108データの根拠.html` にまとめています。気温などの気象データは、気象庁「過去の気象データ」を加工したものです。

## ライセンス

- プログラムは MIT ライセンスです（[LICENSE](LICENSE)）
- 本文・課題・確認問題・週の構成（`content/`）と、設計書などの文書（`docs/`）は CC BY 4.0 です（[LICENSE-CONTENT](LICENSE-CONTENT)）
