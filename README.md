# データ分析入門 108ステップ（ida108）

R もプログラミングも初めての学部ゼミの学生が、90分の演習14回（1回8ステップ、1ステップ約10分）で、ビジネスの課題をデータで解く体験をするための Web 教材です。
学生は架空のコンビニチェーン「Open24H」の新入社員として、回ごとに店舗運営・販売促進・人事・経営企画などの部署に配属され、最後の回で経営会議に出す提案を1枚にまとめて発表します。

- 第1〜7回は、画面の部品で表の並べ替え・絞り込み・集計・グラフを操作します
- 第8回からは、用意された R のコードを実行して分析を進め、ときどきコードの1か所を書き換えるクイズで書き方を学びます
- R はブラウザの中で動きます（[webR](https://docs.r-wasm.org/webr/)）。webR 本体とパッケージ（dplyr・ggplot2）はサイトに同梱し、webR は外部へ通信しません（書体は Google Fonts から読み込みます。読み込めなくても端末の書体で表示します）。パッケージの版と MD5 は `content/packages.lock.json` に固定しています
- 進捗はブラウザの localStorage（キー `ida108.v1`）にだけ保存します。学生番号・氏名は保存しません
- 公開先（予定）：GitHub Pages の `/ida108/`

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

### 本番と同じ base（`/ida108/`）で E2E を通す

`npm run test:e2e` は開発サーバー（base `/`）で確かめます。GitHub Pages と同じ base でビルドしたものを確かめるときは、見本ページ（`#/dev/...`）を入れたビルドを `dist-e2e/` に作り（公開用の `dist/` とは分けます）、`vite preview` で配信してから E2E を流します。

```
npm run vendor
VITE_IDA108_DEV_PAGES=1 npx vite build --outDir dist-e2e
npx vite preview --outDir dist-e2e --port 4173 --strictPort      # 別の端末で動かしたままにする
E2E_BASE_URL=http://localhost:4173/ida108/ npm run test:e2e
```

### webR のパッケージの版を上げる

`npm run vendor` は、`content/packages.lock.json` の版・MD5 と合わないパッケージがあると止まります。版を上げるときは `node scripts/vendor-webr.mjs --refresh --write-lock` で取り直して一覧を書き直し、R のテストと E2E を通してからコミットします。

GitHub Actions（`.github/workflows/ci.yml`）は、main への push でテスト・ビルドを行い GitHub Pages へ公開します。R のテストと E2E（開発サーバーと、本番と同じ base の両方）は、Actions の画面の「Run workflow」で full にチェックを入れたときだけ実行します。

## 公開の手順

1. GitHub に private のリポジトリ `ida108` を作り、push する（先生の指示を受けてから行う）
2. 先生の手作業：GitHub のリポジトリの Settings → Pages を開き、Build and deployment の Source を「GitHub Actions」にする
3. main に push すると、Actions の ci がテスト・ビルドをして GitHub Pages に公開する。Actions の画面で ci が緑になったことを確かめる
4. 公開先 `https://<ユーザー名>.github.io/ida108/` を開き、目次と R のステップ（第8回以降）が動くことを確かめる（例：`curl -I https://<ユーザー名>.github.io/ida108/webr/R.wasm` が 200 を返す）

private のリポジトリで GitHub Pages を使うには、GitHub の有料プラン（Pro・Team など）か、教育機関向けの特典が必要です。

## 構成

```
content/weeks.json         14回の目次（配属先・課題・分析カード・各ステップの題名）
content/steps/NNN.json     ステップ本体（依頼→予想→操作・実行→結果→種明かしと命名→確認）
schema/step.schema.json    ステップのスキーマ
scripts/                   教材の検証（validate-content.mjs・content-rules.mjs）、webR の同梱（vendor-webr.mjs）
data-raw/                  合成データの生成（R）と、仕込んだ効果の値（truth.json、教員用）
public/data/*.csv          学生が使うデータ
r/ida108check.R            R のクイズの判定
src/explore/               画面の操作（パイプライン）の計算と、同じ処理の R のコード
src/runtime/               webR の実行・判定・エラーの日本語化
src/components/, src/pages/  画面
tests/unit/, tests/r/, tests/e2e/   テスト
docs/                      設計書・実装計画・データの根拠
```

## データの出典

社内のデータ（売上・来店客数など）は合成データです。合成の仮定と、現場の傾向として使った公的統計・研究の出典（ページと取得日）は `docs/20261218ida108データの根拠.html` にまとめています。

次のファイルは、公的なデータを加工したものです（取得日は各ファイルの `retrieved` の列か、データの根拠に書いています）。

- `public/data/weather.csv`：気象庁「過去の気象データ」（東京）を加工
- `public/data/holidays.csv`：内閣府「国民の祝日」を加工
- `public/data/min_wage.csv`：厚生労働省「地域別最低賃金の全国一覧」（https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/）の「地域別最低賃金改定状況」を、都道府県×年度に並べ替えて加工（`data-raw/fetch_minwage.R`）
- `public/data/population.csv`：総務省「住民基本台帳に基づく人口、人口動態及び世帯数」（https://www.soumu.go.jp/main_sosiki/jichi_gyousei/daityo/jinkou_jinkoudoutai-setaisuu.html）の市区町村別の人口・世帯数から、1都3県の区市町村の行を取り出して加工（`data-raw/fetch_population.R`）

## ライセンス

- プログラムは MIT ライセンスです（[LICENSE](LICENSE)）
- 本文・課題・確認問題・週の構成（`content/`）と、設計書などの文書（`docs/`）は CC BY 4.0 です（[LICENSE-CONTENT](LICENSE-CONTENT)）
- 合成データ（`public/data/` のうち、上の公的なデータを加工したもの以外）と、それを作るコード（`data-raw/`）は、リポジトリの [LICENSE](LICENSE)（MIT ライセンス）に従います。公的なデータ を加工したファイルを使うときは、上の出典を表示してください
