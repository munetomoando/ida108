# 都道府県別の地域別最低賃金（本物の公開データ）を厚生労働省のページから取って、public/data/min_wage.csv に書く。
#   Rscript data-raw/fetch_minwage.R      （ida108 のフォルダで実行する。ネットにつながっていること）
# 出典：厚生労働省「地域別最低賃金の全国一覧」
#   https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/
# そのページにある Excel「平成14年度から令和n年度までの地域別最低賃金改定状況」を読み、
# 都道府県×年度の「改定額（円）」と「発効年月日」を縦に並べる。取得日は retrieved の列に入れる。
# make_all.R はこのファイルを読むだけで、ここは実行しない（ネットにつながらなくても作り直せるように）。
suppressPackageStartupMessages({
  library(readxl)
  library(readr)
  library(stringi)
})

page <- "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/"
ua <- "Mozilla/5.0 (ida108 data script)"
tmp_html <- tempfile(fileext = ".html")
download.file(page, tmp_html, quiet = TRUE, headers = c(`User-Agent` = ua))
html <- paste(readLines(tmp_html, encoding = "UTF-8", warn = FALSE), collapse = "\n")

# 「地域別最低賃金改定状況」の Excel のリンクを探す
links <- stri_match_all_regex(html, '<a[^>]*href="([^"]+\\.xlsx)"[^>]*>([^<]*)')[[1]]
hit <- links[grepl("地域別最低賃金改定状況", links[, 3]), , drop = FALSE]
if (nrow(hit) != 1) stop("改定状況の Excel のリンクが1つに決まらない（ページの作りが変わったかもしれない）")
xlsx_url <- paste0("https://www.mhlw.go.jp", hit[1, 2])
cat("Excel:", hit[1, 3], "\n      ", xlsx_url, "\n")
tmp_x <- tempfile(fileext = ".xlsx")
download.file(xlsx_url, tmp_x, mode = "wb", quiet = TRUE, headers = c(`User-Agent` = ua))

x <- suppressMessages(read_excel(tmp_x, col_names = FALSE, col_types = "text"))
x <- as.data.frame(x, stringsAsFactors = FALSE)
if (!grepl("年度", x[1, 1]) || !grepl("都道府県", x[2, 1])) stop("Excel の見出しが想定と違う")

# 和暦の年度 → 西暦（「令和３年度」の全角数字と「令和元年度」にも対応）
wareki_to_year <- function(s) {
  s <- stri_replace_all_fixed(stri_trans_nfkc(s), "元年", "1年")   # 令和元年度・平成元年度
  n <- as.integer(stri_match_first_regex(s, "(\\d+)年度")[, 2])
  ifelse(grepl("平成", s), 1988 + n, ifelse(grepl("令和", s), 2018 + n, NA_integer_))
}
# 都道府県名（「東　京」→「東京都」）
pref_full <- function(s) {
  s <- stri_replace_all_regex(stri_trans_nfkc(s), "\\s", "")
  ifelse(s == "北海道", s, ifelse(s == "東京", "東京都", ifelse(s %in% c("大阪", "京都"), paste0(s, "府"), paste0(s, "県"))))
}

rows <- 3:nrow(x)
rows <- rows[!is.na(x[rows, 1]) & !grepl("全国", x[rows, 1])]
year_cols <- which(grepl("年度", x[1, ]) & !is.na(x[1, ]))
year_cols <- year_cols[year_cols > 1]
out <- do.call(rbind, lapply(year_cols, function(j) {
  if (!grepl("改定額", x[2, j]) || !grepl("発効", x[2, j + 1])) stop("列の見出しが想定と違う: ", j)
  data.frame(
    prefecture = pref_full(x[rows, 1]),
    fiscal_year = wareki_to_year(x[1, j]),
    min_wage_yen = as.integer(x[rows, j]),
    effective_date = as.Date(as.numeric(x[rows, j + 1]), origin = "1899-12-30"),   # Excel の日付の通し番号
    stringsAsFactors = FALSE
  )
}))
out$retrieved <- as.character(Sys.Date())

# 確かめ：47都道府県、欠けた値がない、年度が続いている
stopifnot(length(unique(out$prefecture)) == 47, !anyNA(out$min_wage_yen), !anyNA(out$effective_date),
          !anyNA(out$fiscal_year), all(diff(sort(unique(out$fiscal_year))) == 1))
out <- out[order(out$fiscal_year, match(out$prefecture, unique(out$prefecture))), ]
write_csv(out, "public/data/min_wage.csv")
cat(sprintf("min_wage.csv: %d 行（%d〜%d年度、47都道府県）。取得日 %s\n",
            nrow(out), min(out$fiscal_year), max(out$fiscal_year), out$retrieved[1]))
print(out[out$prefecture %in% c("東京都", "神奈川県", "埼玉県", "千葉県") & out$fiscal_year >= 2023, ], row.names = FALSE)
