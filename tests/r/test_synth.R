# Open24H の合成データに仕込んだ「答え」が、教材の比べ方で取り出せるかを確かめる。
#   Rscript tests/r/test_synth.R      （ids108 のフォルダで実行）
# 先に Rscript data-raw/make_all.R でデータを作っておくこと。失敗があれば終了コード1で終わる。
suppressPackageStartupMessages({
  library(dplyr)
  library(readr)
  library(jsonlite)
})

args <- commandArgs(trailingOnly = FALSE)
script_dir <- dirname(normalizePath(sub("^--file=", "", args[grep("^--file=", args)])))
root <- normalizePath(file.path(script_dir, "..", ".."))
dd <- function(f) file.path(root, "public", "data", f)
rd <- function(f) read_csv(dd(f), show_col_types = FALSE, progress = FALSE)

results <- character()
check <- function(desc, code) {
  res <- tryCatch({ force(code); "ok" }, error = function(e) conditionMessage(e))
  results[desc] <<- res
  cat(if (res == "ok") "[ok]  " else "[NG]  ", desc,
      if (res != "ok") paste0("\n      ", res) else "", "\n", sep = "")
}
must <- function(cond, msg) if (!isTRUE(cond)) stop(msg, call. = FALSE)
show <- function(label, est, truth) cat(sprintf("      %s: 推定 %.4f（仕込んだ値 %.4f）\n", label, est, truth))

truth_path <- file.path(root, "data-raw", "truth.json")
truth <- if (file.exists(truth_path)) fromJSON(truth_path) else NULL

n_days <- as.integer(as.Date("2025-12-31") - as.Date("2024-01-01")) + 1   # 731
n_stores <- 20

# ---- ① 行数と列名 ------------------------------------------------------------
cols <- list(
  stores.csv      = c("store_id", "store_name", "city", "area_type", "open_date", "floor_m2"),
  daily_sales.csv = c("date", "store_id", "category", "customers", "sales_yen", "promo"),
  items_daily.csv = c("date", "store_id", "item", "qty"),
  visitors.csv    = c("date", "store_id", "visitors"),
  weather.csv     = c("date", "temp_mean", "temp_max", "temp_min", "precip"),
  holidays.csv    = c("date", "holiday_name")
)
check("① 各 CSV の列名", {
  for (f in names(cols)) {
    must(file.exists(dd(f)), paste(f, "がない"))
    got <- names(rd(f))
    if (f %in% c("weather.csv")) must(all(cols[[f]] %in% got), paste(f, "の列が足りない:", paste(got, collapse = ",")))
    else must(identical(got, cols[[f]]), paste(f, "の列が違う:", paste(got, collapse = ",")))
  }
})

st <- if (file.exists(dd("stores.csv"))) rd("stores.csv") else NULL
ds <- if (file.exists(dd("daily_sales.csv"))) rd("daily_sales.csv") else NULL
it <- if (file.exists(dd("items_daily.csv"))) rd("items_daily.csv") else NULL
w  <- if (file.exists(dd("weather.csv"))) rd("weather.csv") else NULL

check("① 各 CSV の行数と値の範囲", {
  must(!is.null(st) && nrow(st) == n_stores, "stores.csv は20行")
  must(setequal(st$area_type, c("駅前", "住宅地", "オフィス", "郊外")), "area_type は4種類")
  must(all(grepl("^(東京都|神奈川県|埼玉県|千葉県)", st$city)), "city は1都3県")
  must(!any(duplicated(st$store_id)), "store_id が重複")
  must(!is.null(ds) && nrow(ds) == n_days * n_stores * 8, paste("daily_sales.csv の行数", nrow(ds)))
  must(length(unique(ds$category)) == 8, "category は8つ")
  must(min(ds$date) == as.Date("2024-01-01") && max(ds$date) == as.Date("2025-12-31"), "期間")
  must(all(ds$promo %in% c(0, 1)), "promo は0か1")
  must(all(ds$customers >= 0) && all(ds$sales_yen >= 0), "負の値がある")
  must(!anyNA(ds), "daily_sales に欠けた値")
  must(!is.null(it) && nrow(it) == n_days * n_stores * 10, paste("items_daily.csv の行数", nrow(it)))
  must(length(unique(it$item)) == 10, "item は10品")
  must(!anyNA(it) && all(it$qty >= 0), "items_daily の値")
  must(all(seq(as.Date("2024-01-01"), as.Date("2025-12-31"), by = "day") %in% w$date), "weather が期間を覆わない")
})

vi <- if (file.exists(dd("visitors.csv"))) rd("visitors.csv") else NULL
check("visitors.csv の行数と、各分類の購入客数が来店客数を超えないこと", {
  must(!is.null(vi) && nrow(vi) == n_days * n_stores, paste("visitors.csv の行数", nrow(vi)))
  must(!anyNA(vi) && !any(duplicated(vi[c("date", "store_id")])), "visitors の欠けた値か重複")
  j <- ds |> left_join(vi, by = c("date", "store_id"))
  must(!anyNA(j$visitors), "daily_sales に対応する来店客数がない")
  must(all(j$customers <= j$visitors), paste("購入客数が来店客数を超える行:", sum(j$customers > j$visitors)))
})

check("truth.json の項目", {
  must(!is.null(truth), "data-raw/truth.json がない")
  for (k in c("promo_lift", "promo_confound", "competitor_drop", "area_effect"))
    must(!is.null(truth[[k]]), paste(k, "がない"))
})

# ---- ②③ 第3回：値引きの効果 ---------------------------------------------------
# 値引きした品目のチェーン全体の日別売上
chain <- tryCatch(
  ds |> filter(category == truth$promo$category) |>
    group_by(date) |> summarise(sales = sum(sales_yen), promo = max(promo), .groups = "drop") |>
    left_join(w |> select(date, temp_max), by = "date"),
  error = function(e) NULL)
promo_days <- chain$date[chain$promo == 1]
week_start <- if (length(promo_days)) sort(unique(promo_days - (as.integer(format(promo_days, "%u")) - 1))) else NULL  # 月曜

check("② 単純な前後比較（値引きの週と前の週）では、値引きの効果が promo_lift より大きく出る", {
  must(length(week_start) > 0, "値引きの週がない")
  this_w <- sum(chain$sales[chain$date %in% unlist(lapply(week_start, function(d) d + 0:6))])
  prev_w <- sum(chain$sales[chain$date %in% unlist(lapply(week_start, function(d) d - 7:1))])
  naive <- this_w / prev_w - 1
  show("前後比較", naive, truth$promo_lift)
  must(naive > truth$promo_lift * 1.2, "前後比較が promo_lift の1.2倍を超えていない（交絡が効いていない）")
})

check("③ 同じ月で最高気温（1℃刻み）をそろえて比べると promo_lift の ±20% に入る", {
  must(length(week_start) > 0, "値引きの週がない")
  # 区切りは「月×最高気温1℃」。1℃だけで区切ると、7・8月の客数の倍率などが残って 0.22 前後に偏る
  summer <- chain |> mutate(month = as.integer(format(date, "%m"))) |> filter(month %in% 6:9) |>
    mutate(bin = floor(temp_max))
  by_bin <- summer |> group_by(month, bin) |>
    summarise(n_p = sum(promo == 1), m_p = mean(sales[promo == 1]), m_n = mean(sales[promo == 0]),
              .groups = "drop") |>
    filter(n_p > 0, is.finite(m_n))
  adj <- sum(by_bin$n_p * by_bin$m_p / by_bin$m_n) / sum(by_bin$n_p) - 1
  show("同じ月・同じ気温での比較", adj, truth$promo_lift)
  must(abs(adj - truth$promo_lift) <= 0.2 * truth$promo_lift, "±20% に入らない")
})

# ---- ④ 第11回：競合の出店 ------------------------------------------------------
check("④ 競合の出店の前後で、出店した店と近くにない店を比べた差が competitor_drop の ±20% に入る", {
  must(!is.null(ds) && !is.null(truth$competitor$openings), "データか truth.json がない")
  comp <- truth$competitor$openings
  treated <- comp$store_id
  store_day <- ds |> group_by(date, store_id) |> summarise(sales = sum(sales_yen), .groups = "drop")
  ests <- c()
  for (d in unique(comp$open_date)) {
    d <- as.Date(d)
    tr <- comp$store_id[as.Date(comp$open_date) == d]
    x <- store_day |>
      filter(date >= d - 90, date < d + 90, !(store_id %in% setdiff(treated, tr))) |>
      mutate(post = date >= d, grp = ifelse(store_id %in% tr, "近くに出店", "近くにない")) |>
      group_by(grp, post) |> summarise(m = mean(sales), .groups = "drop")
    g <- function(gr, p) x$m[x$grp == gr & x$post == p]
    ests <- c(ests, (g("近くに出店", TRUE) / g("近くに出店", FALSE)) / (g("近くにない", TRUE) / g("近くにない", FALSE)) - 1)
  }
  est <- -mean(ests)
  show("差の差（減少率）", est, truth$competitor_drop)
  must(abs(est - truth$competitor_drop) <= 0.2 * truth$competitor_drop, "±20% に入らない")
})

# ---- 第12回：立地の種類ごとの客数 -------------------------------------------------
check("立地の種類ごとの客数の比（住宅地＝1）が area_effect の ±10% に入る", {
  must(!is.null(ds) && !is.null(st) && !is.null(truth), "データか truth.json がない")
  ae <- truth$area_effect$customers_ratio
  m <- ds |> group_by(date, store_id) |> summarise(cust = sum(customers), .groups = "drop") |>
    left_join(st |> select(store_id, area_type), by = "store_id") |>
    group_by(area_type) |> summarise(m = mean(cust), .groups = "drop")
  base <- m$m[m$area_type == "住宅地"]
  for (a in names(ae)) {
    r <- m$m[m$area_type == a] / base
    show(paste0("客数の比 ", a), r, ae[[a]])
    must(abs(r - ae[[a]]) <= 0.1 * ae[[a]], paste(a, "が ±10% に入らない"))
  }
})

# ---- ⑤ 大きさ --------------------------------------------------------------------
# 上限は 6MB（判断：計画の 2MB は計画側の数値で設計書の決まりではない。GitHub Pages は gzip で送るので転送は約1MB）
check("⑤ 各 CSV が 6MB 以下", {
  for (f in names(cols)) {
    s <- file.size(dd(f))
    cat(sprintf("      %s: %.2f MB\n", f, s / 1024^2))
  }
  sz <- file.size(dd(names(cols)))
  big <- names(cols)[is.na(sz) | sz > 6 * 1024^2]
  must(length(big) == 0, paste(paste(big, collapse = "・"), "が 6MB を超える"))
})

ng <- sum(results != "ok")
cat(sprintf("\n%d 件中 %d 件が通りました。\n", length(results), length(results) - ng))
if (ng > 0) quit(status = 1)
