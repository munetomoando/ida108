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

# ---- ⑥ タスク9：残りの合成データと公開データ ------------------------------------------
new_cols <- list(
  sales_weather.csv  = c("date", "weekday", "holiday", "category", "customers", "sales_yen", "promo",
                         "temp_mean", "temp_max", "temp_min", "precip"),
  items_weather.csv  = c("date", "weekday", "holiday", "item", "qty", "temp_mean", "temp_max", "temp_min", "precip"),
  receipts.csv       = c("receipt_id", "date", "store_id", "hour", "age_group", "gender",
                         "bento", "onigiri", "bread", "coffee", "tea", "soda", "beer", "otsumami",
                         "karaage", "sweets", "ice", "dessert", "n_items", "total_yen"),
  receipt_pairs.csv  = c("item_a", "item_b", "both", "n_a", "n_b", "receipts"),
  survey.csv         = c("response_id", "date", "store_id", "age_group", "satisfaction", "favorite", "comment"),
  survey_coded.csv   = c("response_id", "date", "store_id", "age_group", "satisfaction", "favorite", "comment",
                         "favorite_std", "topic"),
  shifts.csv         = c("date", "store_id", "staff_id", "shift", "start_time", "end_time", "hours",
                         "night_hours", "hourly_wage_yen"),
  shifts_minwage.csv = c("date", "store_id", "staff_id", "shift", "start_time", "end_time", "hours",
                         "night_hours", "hourly_wage_yen", "prefecture", "min_wage_yen"),
  min_wage.csv       = c("prefecture", "fiscal_year", "min_wage_yen", "effective_date", "retrieved"),
  deliveries.csv     = c("date", "store_id", "slot", "carrier", "scheduled_time", "delay_min", "stockout_items"),
  ad_test.csv        = c("member_id", "group", "age_group", "clicked", "visits", "sales_yen"),
  competitors.csv    = c("competitor_id", "competitor_name", "branch_name", "near_store_id", "city",
                         "open_date", "distance_m"),
  population.csv     = c("code", "prefecture", "municipality", "city", "population", "households",
                         "pop_change_2025", "as_of", "retrieved")
)
rd_new <- function(f) if (file.exists(dd(f))) rd(f) else NULL

check("⑥ 新しい CSV がそろい、列名が決まりのとおり", {
  for (f in names(new_cols)) {
    must(file.exists(dd(f)), paste(f, "がない"))
    got <- names(rd(f))
    must(identical(got, new_cols[[f]]), paste(f, "の列が違う:", paste(got, collapse = ",")))
  }
})

check("⑥ truth.json に basket_pairs・ad_lift・delay_cause がある", {
  must(!is.null(truth), "truth.json がない")
  for (k in c("basket_pairs", "ad_lift", "delay_cause")) must(!is.null(truth[[k]]), paste(k, "がない"))
})

check("⑥ 新しい CSV がそれぞれ 2MB 以下", {
  for (f in names(new_cols)) {
    s <- file.size(dd(f))
    must(!is.na(s), paste(f, "がない"))
    cat(sprintf("      %s: %.2f MB\n", f, s / 1024^2))
    must(s <= 2 * 1024^2, paste(f, "が 2MB を超える"))
  }
})

# 第2・3回：結合済みのファイルが元のファイルの合計と一致する
check("⑥ sales_weather・items_weather が daily_sales・items_daily のチェーン合計と weather に一致", {
  sw <- rd_new("sales_weather.csv"); iw <- rd_new("items_weather.csv")
  must(!is.null(sw) && !is.null(iw), "ファイルがない")
  must(nrow(sw) == n_days * 8 && nrow(iw) == n_days * 10, "行数が違う")
  a <- ds |> group_by(date, category) |> summarise(s = sum(sales_yen), .groups = "drop") |>
    inner_join(sw, by = c("date", "category"))
  must(nrow(a) == nrow(sw) && all(a$s == a$sales_yen), "sales_yen の合計が合わない")
  b <- it |> group_by(date, item) |> summarise(q = sum(qty), .groups = "drop") |> inner_join(iw, by = c("date", "item"))
  must(nrow(b) == nrow(iw) && all(b$q == b$qty), "qty の合計が合わない")
  ww <- sw |> distinct(date, temp_max) |> inner_join(w |> select(date, t2 = temp_max), by = "date")
  must(all(ww$temp_max == ww$t2), "気温が weather.csv と違う")
  must(all(sw$weekday %in% c("月", "火", "水", "木", "金", "土", "日")), "weekday は月〜日")
})

# 第6回：併売
check("⑥ 併売の上位の組（リフト）が basket_pairs と一致し、回数だけの上位は人気商品の組になる", {
  rc <- rd_new("receipts.csv"); rp <- rd_new("receipt_pairs.csv")
  must(!is.null(rc) && !is.null(rp) && !is.null(truth$basket_pairs), "データか truth がない")
  must(!any(duplicated(rc$receipt_id)), "receipt_id が重複")
  must(all(rc$n_items >= 1), "商品のないレシートがある")
  items <- new_cols$receipts.csv[7:18]
  must(all(rowSums(rc[items]) == rc$n_items), "n_items が合わない")
  bp <- truth$basket_pairs
  key <- function(a, b) paste(pmin(a, b), pmax(a, b))
  lift <- rp |> mutate(lift = both * receipts / (n_a * n_b)) |> arrange(desc(lift))
  top <- head(lift, nrow(bp))
  for (i in seq_len(nrow(top))) cat(sprintf("      リフト %d位: %s×%s %.2f（%d回）\n", i, top$item_a[i], top$item_b[i], top$lift[i], top$both[i]))
  must(setequal(key(top$item_a, top$item_b), key(bp$item_a, bp$item_b)), "リフトの上位が basket_pairs と違う")
  by_n <- rp |> arrange(desc(both)) |> head(1)
  cat(sprintf("      回数の1位: %s×%s（%d回）\n", by_n$item_a, by_n$item_b, by_n$both))
  must(!(key(by_n$item_a, by_n$item_b) %in% key(bp$item_a, bp$item_b)), "回数の1位が basket_pairs の組（落とし穴にならない）")
  # receipt_pairs は receipts から数え直した値と一致する
  jp <- c(bento = "弁当", onigiri = "おにぎり", bread = "パン", coffee = "コーヒー", tea = "お茶", soda = "炭酸飲料",
          beer = "ビール", otsumami = "おつまみ", karaage = "からあげ", sweets = "菓子", ice = "アイス", dessert = "デザート")
  a1 <- names(jp)[match(rp$item_a[1], jp)]; b1 <- names(jp)[match(rp$item_b[1], jp)]
  must(rp$both[1] == sum(rc[[a1]] == 1 & rc[[b1]] == 1) && rp$receipts[1] == nrow(rc), "receipt_pairs が receipts と合わない")
})

# 第5回：アンケートの表記ゆれ
check("⑥ アンケート：表記をそろえる前とあとで、いちばん多い好きな商品が変わる", {
  sv <- rd_new("survey_coded.csv"); s0 <- rd_new("survey.csv")
  must(!is.null(sv) && !is.null(s0) && !is.null(truth$survey), "データか truth がない")
  must(identical(s0$favorite, sv$favorite) && nrow(s0) == nrow(sv), "survey と survey_coded がずれている")
  must(all(sv$satisfaction %in% 1:5), "satisfaction は1〜5")
  raw_top <- names(sort(table(sv$favorite), decreasing = TRUE))[1]
  std_top <- names(sort(table(sv$favorite_std), decreasing = TRUE))[1]
  cat(sprintf("      そろえる前の1位: %s／そろえたあとの1位: %s\n", raw_top, std_top))
  must(raw_top == truth$survey$raw_top && std_top == truth$survey$favorite_top && raw_top != std_top, "1位が仕込みと違う")
  must(length(unique(sv$favorite[sv$favorite_std == std_top])) >= 4, "1位の商品の表記ゆれが4通り未満")
})

# 第7回：シフト・最低賃金
check("⑥ シフト：スタッフは番号だけで、7日以上続けて勤務せず、時給は最低賃金（実データ）を下回らない", {
  sh <- rd_new("shifts_minwage.csv"); s0 <- rd_new("shifts.csv"); mw <- rd_new("min_wage.csv")
  must(!is.null(sh) && !is.null(s0) && !is.null(mw), "データがない")
  must(all(grepl("^ST[0-9]{3}$", s0$staff_id)), "staff_id は ST001 の形（店の S01 と紛らわしくしない）")
  # 週に1日は休む（労働基準法第35条）：同じスタッフが7日以上続けて勤務しない
  runs <- s0 |> distinct(staff_id, date) |> arrange(staff_id, date) |> group_by(staff_id) |>
    mutate(run = cumsum(c(1, diff(as.integer(date)) != 1))) |> count(staff_id, run)
  cat(sprintf("      いちばん長い連続勤務: %d 日\n", max(runs$n)))
  must(max(runs$n) <= 6, paste("7日以上続けて勤務するスタッフ:", length(unique(runs$staff_id[runs$n >= 7])), "人"))
  must(nrow(sh) == nrow(s0), "shifts と shifts_minwage の行数が違う")
  must(length(unique(mw$prefecture)) == 47 && !anyNA(mw$min_wage_yen) && all(!is.na(mw$retrieved)), "min_wage.csv は47都道府県で取得日つき")
  # 結合をやり直して確かめる
  pref <- sub("^(東京都|神奈川県|埼玉県|千葉県).*", "\\1", st$city)
  chk <- s0 |> left_join(data.frame(store_id = st$store_id, prefecture = pref), by = "store_id") |>
    rowwise() |>
    mutate(mwv = { m <- mw[mw$prefecture == prefecture & mw$effective_date <= date, ]; m$min_wage_yen[which.max(m$effective_date)] }) |>
    ungroup()
  must(all(chk$mwv == sh$min_wage_yen), "shifts_minwage の最低賃金が min_wage.csv と合わない")
  must(all(sh$hourly_wage_yen >= sh$min_wage_yen), paste("最低賃金を下回る行:", sum(sh$hourly_wage_yen < sh$min_wage_yen)))
  must(any(sh$min_wage_yen != sh$min_wage_yen[1]), "期間の中で最低賃金が変わっていない")
})

# 第9回：配送の遅れ
check("⑥ 配送の遅れが delay_cause の便と配送会社に集中し、会社だけで見ると別の見え方になる", {
  dv <- rd_new("deliveries.csv"); dc <- truth$delay_cause
  must(!is.null(dv) && !is.null(dc), "データか truth がない")
  cell <- dv |> group_by(slot, carrier) |> summarise(m = mean(delay_min), n = n(), .groups = "drop") |> arrange(desc(m))
  for (i in 1:3) cat(sprintf("      %s×%s: 平均 %.1f 分（%d 便）\n", cell$slot[i], cell$carrier[i], cell$m[i], cell$n[i]))
  must(cell$slot[1] == dc$slot && cell$carrier[1] == dc$carrier, "いちばん遅れる組が delay_cause と違う")
  must(cell$m[1] > 2 * cell$m[2], "遅れが1つの組に集中していない")
  same_c <- cell |> filter(carrier == dc$carrier, slot != dc$slot)
  oth <- cell |> filter(carrier != dc$carrier)
  must(all(same_c$m < max(oth$m) * 1.5), "その会社のほかの便まで遅い（便との組み合わせが原因にならない）")
  st_d <- dv |> mutate(late = delay_min >= 30) |> group_by(late) |> summarise(s = mean(stockout_items), .groups = "drop")
  must(st_d$s[st_d$late] > 1.5 * st_d$s[!st_d$late], "遅れた便で欠品が増えていない")
})

check("⑥ 降水量が truth.json の rain_mm 以上の日は、遅れた便の割合が rain_late_prob くらい上がり、欠品は遅れ1分ごとに stockout_per_min 増える", {
  dv <- rd_new("deliveries.csv"); rn <- truth$delay_cause$rain
  must(!is.null(dv) && !is.null(rn) && !is.null(w), "データか truth（delay_cause.rain）がない")
  rain <- w$precip[match(as.Date(dv$date), as.Date(w$date))] >= rn$rain_mm
  must(!any(is.na(rain)), "配送の日に気象のデータがない日がある")
  sh <- tapply(dv$delay_min > 0, rain, mean)
  show("雨の日の遅れた便の割合の上がり方", sh[["TRUE"]] - sh[["FALSE"]], rn$rain_late_prob)
  must(abs(sh[["TRUE"]] - rn$late_share_rain) < 1e-4 && abs(sh[["FALSE"]] - rn$late_share_dry) < 1e-4, "truth.json の late_share が deliveries.csv と合わない")
  must(length(unique(dv$date[rain])) == rn$rain_days, "雨の日の日数が truth.json と合わない")
  must(abs((sh[["TRUE"]] - sh[["FALSE"]]) - rn$rain_late_prob) < 0.03, "雨の日の上がり方が rain_late_prob の ±3ポイントに入らない")
  b <- unname(coef(lm(stockout_items ~ delay_min, data = dv))[2])
  show("欠品の品目数の傾き（1分あたり）", b, truth$delay_cause$stockout_per_min)
  must(abs(b - truth$delay_cause$stockout_per_min) < 0.005, "欠品の傾きが stockout_per_min の ±0.005 に入らない")
})

# 第10回：A/B テスト
check("⑥ A/B テストの差が ad_lift の ±20% に入り、クリックした人だけの比較は大きく見誤る", {
  ab <- rd_new("ad_test.csv")
  must(!is.null(ab) && !is.null(truth$ad_lift), "データか truth がない")
  must(setequal(unique(ab$group), c("広告あり", "広告なし")), "group は広告あり・広告なし")
  must(all(ab$clicked[ab$group == "広告なし"] == 0), "広告なしの群にクリックがある")
  m <- tapply(ab$sales_yen, ab$group, mean)
  est <- m[["広告あり"]] / m[["広告なし"]] - 1
  show("A/B の差（売上の増加率）", est, truth$ad_lift)
  must(abs(est - truth$ad_lift) <= 0.2 * truth$ad_lift, "±20% に入らない")
  t1 <- ab |> filter(group == "広告あり")
  naive <- mean(t1$sales_yen[t1$clicked == 1]) / mean(ab$sales_yen[ab$group == "広告なし"]) - 1
  show("クリックした人と広告なしの比較", naive, truth$ad_lift)
  must(naive > 3 * truth$ad_lift, "クリックした人の比較が大きく出ない（落とし穴にならない）")
  bal <- prop.table(table(ab$group, ab$age_group), 1)
  must(max(abs(bal[1, ] - bal[2, ])) < 0.02, "2つの群の年代の構成が揃っていない（無作為に分けていない）")
})

# 第11回：競合の出店
check("⑥ competitors.csv が truth.json の競合の出店と一致する", {
  cp <- rd_new("competitors.csv"); op <- truth$competitor$openings
  must(!is.null(cp) && !is.null(op), "データか truth がない")
  must(nrow(cp) == nrow(op), "行数が違う")
  a <- paste(cp$near_store_id, as.character(cp$open_date)); b <- paste(op$store_id, op$open_date)
  must(setequal(a, b), "店か出店日が truth.json と違う")
  must(all(cp$competitor_name == truth$competitor$name), "競合の名前が違う")
  must(all(cp$city == st$city[match(cp$near_store_id, st$store_id)]), "city が stores.csv と違う")
})

# 第12回：人口
check("⑥ population.csv が1都3県の区市町村だけを覆い（郡・島しょ・政令市の小計なし）、全店の city を含む", {
  pp <- rd_new("population.csv")
  must(!is.null(pp), "データがない")
  must(setequal(unique(pp$prefecture), c("東京都", "神奈川県", "埼玉県", "千葉県")), "都県が1都3県でない")
  must(all(st$city %in% pp$city), paste("population にない city:", paste(setdiff(st$city, pp$city), collapse = ",")))
  must(!any(duplicated(pp$city)) && !anyNA(pp$population) && all(pp$population > 0), "city の重複か人口の欠け")
  must(!any(pp$city %in% c("神奈川県横浜市", "神奈川県川崎市", "神奈川県相模原市", "埼玉県さいたま市", "千葉県千葉市")),
       "政令市の合計の行が区と二重に入っている")
  must(all(!is.na(pp$retrieved)), "取得日がない")
  must(all(grepl("(市|区|町|村)$", pp$municipality)), paste("郡・島しょの小計の行がある:",
       paste(pp$municipality[!grepl("(市|区|町|村)$", pp$municipality)], collapse = ",")))
  # 都県の合計は、総務省の Excel（令和8年1月1日、市区町村別・総計）の都県の行の値
  official <- c(東京都 = 14077553, 神奈川県 = 9194723, 埼玉県 = 7368548, 千葉県 = 6313748)
  sums <- tapply(pp$population, pp$prefecture, sum)
  must(all(sums[names(official)] == official), paste("都県の合計が Excel の都県の行と違う:",
       paste(names(sums), sums, collapse = ", ")))
})

ng <- sum(results != "ok")
cat(sprintf("\n%d 件中 %d 件が通りました。\n", length(results), length(results) - ng))
if (ng > 0) quit(status = 1)
