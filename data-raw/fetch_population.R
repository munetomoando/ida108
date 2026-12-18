# 1都3県の市区町村別の人口と世帯数（本物の公開データ）を総務省のページから取って、public/data/population.csv に書く。
#   Rscript data-raw/fetch_population.R      （ids108 のフォルダで実行する。ネットにつながっていること）
# 出典：総務省「住民基本台帳に基づく人口、人口動態及び世帯数」
#   https://www.soumu.go.jp/main_sosiki/jichi_gyousei/daityo/jinkou_jinkoudoutai-setaisuu.html
# そのページにある Excel「【総計】令和n年住民基本台帳人口・世帯数、令和n-1年人口動態（市区町村別）」を読む。
# 政令市（横浜市・川崎市・相模原市・さいたま市・千葉市）は区ごとの行を使い、市の合計の行は除く。
# 郡と島しょの小計の行（「北足立郡」「島しょ」など）も除く（どちらも区市町村の行と二重に数えないため）。
# city の列は stores.csv と同じ「都県名＋市区町村名」（例：神奈川県横浜市西区）。取得日は retrieved の列に入れる。
# make_all.R はこのファイルを読まない（第12回の R のステップで stores.csv とつなぐ）。
suppressPackageStartupMessages({
  library(readxl)
  library(readr)
  library(stringi)
})

page <- "https://www.soumu.go.jp/main_sosiki/jichi_gyousei/daityo/jinkou_jinkoudoutai-setaisuu.html"
ua <- "Mozilla/5.0 (ids108 data script)"
tmp_html <- tempfile(fileext = ".html")
download.file(page, tmp_html, quiet = TRUE, headers = c(`User-Agent` = ua))
raw <- readBin(tmp_html, "raw", file.size(tmp_html))
html <- stri_encode(raw, from = "CP932", to = "UTF-8")   # このページは Shift_JIS

links <- stri_match_all_regex(html, '<a[^>]*href="([^"]+\\.xlsx)"[^>]*>(.*?)</a>')[[1]]
label <- stri_replace_all_regex(links[, 3], "<[^>]+>|\\s", "")
hit <- links[grepl("^【総計】", label) & grepl("人口・世帯数", label) & grepl("市区町村別", label), , drop = FALSE]
if (nrow(hit) != 1) stop("市区町村別の人口・世帯数（総計）の Excel のリンクが1つに決まらない")
xlsx_url <- paste0("https://www.soumu.go.jp", hit[1, 2])
cat("Excel:", stri_replace_all_regex(hit[1, 3], "<[^>]+>", ""), "\n      ", xlsx_url, "\n")
tmp_x <- tempfile(fileext = ".xlsx")
download.file(xlsx_url, tmp_x, mode = "wb", quiet = TRUE, headers = c(`User-Agent` = ua))

x <- as.data.frame(suppressMessages(read_excel(tmp_x, col_names = FALSE, col_types = "text")), stringsAsFactors = FALSE)
# 見出しの確かめ（6行目が「団体コード・都道府県名・市区町村名」、4〜5行目に「人口 計」「世帯数」「増減数」）
title <- x[1, 1]
if (!identical(unname(unlist(x[6, 1:3])), c("団体コード", "都道府県名", "市区町村名"))) stop("Excel の見出しが想定と違う")
col_pop <- which(x[4, ] == "人口" & x[5, ] == "計")
col_hh <- which(x[4, ] == "世帯数")
col_chg <- which(grepl("^増減数", x[4, ]))
if (length(col_pop) != 1 || length(col_hh) != 1 || length(col_chg) != 1) stop("人口・世帯数・増減数の列が見つからない")
# 基準日（「令和8年1月1日住民基本台帳人口…」）
nfkc <- stri_trans_nfkc(title)
r <- as.integer(stri_match_first_regex(nfkc, "令和(\\d+)年(\\d+)月(\\d+)日")[, 2:4])
as_of <- as.Date(sprintf("%04d-%02d-%02d", 2018 + r[1], r[2], r[3]))
change_year <- as.integer(stri_match_first_regex(nfkc, "令和(\\d+)年\\(")[, 2]) + 2018

d <- x[-(1:7), ]
d <- d[d[, 2] %in% c("東京都", "神奈川県", "埼玉県", "千葉県"), ]
pref_row <- d[d[, 3] == "-", ]           # 都県の合計の行（あとで足し算を確かめる）
d <- d[d[, 3] != "-", ]
muni <- d[, 3]
# 小計の行を除く（区市町村の行と二重に数えないため）
#  ・郡と島しょの小計（「北足立郡」「島しょ」など。名前が市・区・町・村で終わらない）
#  ・政令市の合計（その名前で始まり「区」で終わる行がほかにある市）
is_gun <- !grepl("(市|区|町|村)$", muni)
is_city_total <- vapply(muni, function(m) grepl("市$", m) && any(startsWith(muni, m) & muni != m & grepl("区$", muni)), logical(1))
is_total <- is_gun | is_city_total
d <- d[!is_total, ]
out <- data.frame(
  code = d[, 1],
  prefecture = d[, 2],
  municipality = d[, 3],
  city = paste0(d[, 2], d[, 3]),
  population = as.integer(d[, col_pop]),
  households = as.integer(d[, col_hh]),
  pop_change_2025 = as.integer(d[, col_chg]),
  as_of = as.character(as_of),
  retrieved = as.character(Sys.Date()),
  stringsAsFactors = FALSE
)
if (change_year != 2025) warning("人口動態の年が2025年ではない：列名 pop_change_2025 を見直すこと（", change_year, "年）")
stopifnot(!anyNA(out$population), !anyNA(out$households), !any(duplicated(out$city)))
# 確かめ：区市町村の足し算が、Excel の都県の合計の行と一致する
sums <- tapply(out$population, out$prefecture, sum)
stopifnot(all(sums[pref_row[, 2]] == as.integer(pref_row[, col_pop])))
write_csv(out, "public/data/population.csv")
cat(sprintf("population.csv: %d 行（基準日 %s、取得日 %s）。除いた小計の行：%d（郡・島しょ %d、政令市 %d）\n",
            nrow(out), as_of, out$retrieved[1], sum(is_total), sum(is_gun), sum(is_city_total)))
print(tapply(out$population, out$prefecture, sum))
