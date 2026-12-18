# Open24H の合成データを一式作り直す。ids108 のフォルダで実行する。
#   Rscript data-raw/make_all.R
# 入力：public/data/weather.csv（気象庁・東京。DA101 の weather_tokyo.csv を写したもの）、public/data/holidays.csv（内閣府）
# 出力：public/data/stores.csv・daily_sales.csv・items_daily.csv・visitors.csv、data-raw/truth.json（教員用。サイトには出さない）
suppressPackageStartupMessages({
  library(dplyr)
  library(readr)
  library(jsonlite)
})

source("data-raw/params.R")
source("data-raw/make_stores.R")
source("data-raw/make_sales.R")
set.seed(P$seed)

w <- read_csv("public/data/weather.csv", show_col_types = FALSE)
h <- read_csv("public/data/holidays.csv", show_col_types = FALSE)

st <- make_stores(P)
d <- make_days(P, w, h)
promo_weeks <- pick_promo_weeks(P, d)
cm <- make_customer_mu(P, st, d)
cm$cust <- cm$mu * exp(rnorm(nrow(cm), 0, P$customer_sd))   # 店×日の来店客数（日々の揺れを乗せる）
cm$visitors <- as.integer(round(cm$cust))                      # visitors.csv に出す来店客数

ds <- make_daily_sales(P, st, cm, promo_weeks)
it <- make_items_daily(P, cm, promo_weeks)

write_csv(st |> select(store_id, store_name, city, area_type, open_date, floor_m2), "public/data/stores.csv")
write_csv(ds, "public/data/daily_sales.csv")
write_csv(it, "public/data/items_daily.csv")
write_csv(cm |> select(date, store_id, visitors) |> arrange(date, store_id), "public/data/visitors.csv")

# ---- 教員用の答え（乱数を使わない期待値から計算する） ----
eb <- expected_buyers(P, cm, promo_weeks, with_promo = FALSE)
ice <- eb |> filter(category == P$promo_category) |> group_by(date) |> summarise(s = sum(sales), .groups = "drop")
in_promo <- unlist(lapply(promo_weeks, function(s) as.character(s + 0:6)))
in_prev <- unlist(lapply(promo_weeks, function(s) as.character(s - 7:1)))
confound <- sum(ice$s[as.character(ice$date) %in% in_promo]) / sum(ice$s[as.character(ice$date) %in% in_prev]) - 1

eb_all <- expected_buyers(P, cm, promo_weeks, with_promo = TRUE)
by_area <- eb_all |> group_by(date, store_id, area_type) |>
  summarise(b = sum(buyers), s = sum(sales), .groups = "drop") |>
  group_by(area_type) |> summarise(b = mean(b), s = mean(s), .groups = "drop")
visitors <- cm |> group_by(area_type) |> summarise(v = mean(mu), .groups = "drop")
ratio <- function(v, a) setNames(as.list(round(v / v[a == "住宅地"], 4)), a)

truth <- list(
  note = "Open24H の合成データに仕込んだ本当の効果（教員用。サイトには出さない）。make_all.R が作る",
  seed = P$seed,
  period = c(as.character(P$start), as.character(P$end)),
  promo_lift = P$promo_lift,
  promo_confound = round(confound, 4),
  promo = list(
    category = P$promo_category,
    discount = P$promo_discount,
    weeks = as.character(promo_weeks),
    naive_expected = round((1 + P$promo_lift) * (1 + confound) - 1, 4),
    explain = "値引きの週は、前の週より最高気温が大きく上がった週から選んだ。前の週と比べると、気温による増加（promo_confound）が値引きの効果に上乗せされて見える"
  ),
  competitor_drop = P$competitor_drop,
  competitor = list(
    name = P$competitor_name,
    openings = data.frame(store_id = P$competitor$store_id, open_date = as.character(P$competitor$open_date)),
    explain = "出店日から、近くの店の客数が competitor_drop だけ減る（全分類で同じ割合）"
  ),
  area_effect = list(
    customers_ratio = ratio(by_area$b, by_area$area_type),
    sales_ratio = ratio(by_area$s, by_area$area_type),
    visitors_ratio = ratio(visitors$v, visitors$area_type),
    weekday_base_visitors = lapply(P$area, function(a) a$base),
    explain = "customers_ratio は daily_sales の customers（分類ごとの購入客数）を店×日で足した平均の比、sales_ratio は売上の比、visitors_ratio は来店客数（visitors.csv）の期待値の比。いずれも住宅地を1とする期待値"
  )
)
write_json(truth, "data-raw/truth.json", auto_unbox = TRUE, pretty = TRUE, digits = NA)

cat("stores:", nrow(st), " daily_sales:", nrow(ds), " items_daily:", nrow(it), "\n")
cat("promo weeks:", as.character(promo_weeks), "\n")
cat(sprintf("promo_confound（期待値）: %.3f\n", confound))
for (f in c("stores.csv", "daily_sales.csv", "items_daily.csv", "visitors.csv", "weather.csv", "holidays.csv"))
  cat(sprintf("%-16s %.2f MB\n", f, file.size(file.path("public/data", f)) / 1024^2))
