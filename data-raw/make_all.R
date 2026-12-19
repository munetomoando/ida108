# Open24H の合成データを一式作り直す。ida108 のフォルダで実行する。
#   Rscript data-raw/make_all.R
# 入力：public/data/weather.csv（気象庁・東京。DA101 の weather_tokyo.csv を写したもの）、public/data/holidays.csv（内閣府）
#       public/data/min_wage.csv（厚生労働省。data-raw/fetch_minwage.R で取得済みのもの。シフトの時給に使う）
# 出力：public/data/stores.csv・daily_sales.csv・items_daily.csv・visitors.csv、data-raw/truth.json（教員用。サイトには出さない）
#       第2〜11回：sales_weather.csv・items_weather.csv・receipts.csv・receipt_pairs.csv・survey.csv・survey_coded.csv・
#       shifts.csv・shifts_minwage.csv・deliveries.csv・ad_test.csv・competitors.csv
# 公開データ（min_wage.csv・population.csv）は作り直さない。取り直すときは fetch_minwage.R・fetch_population.R を実行する
suppressPackageStartupMessages({
  library(dplyr)
  library(readr)
  library(jsonlite)
})

source("data-raw/params.R")
source("data-raw/make_stores.R")
source("data-raw/make_sales.R")
for (f in c("make_joined.R", "make_receipts.R", "make_survey.R", "make_shifts.R", "make_delivery.R", "make_ads.R", "make_competitor.R"))
  source(file.path("data-raw", f))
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

# ---- タスク9：第2〜11回のデータ（どれも自分の乱数の種を使うので、上のファイルの値は変わらない） ----
write_csv(make_sales_weather(P, ds, w, h), "public/data/sales_weather.csv")
write_csv(make_items_weather(P, it, w, h), "public/data/items_weather.csv")

rc <- make_receipts(P, st, cm)
rp <- make_receipt_pairs(P, rc)
write_csv(rc, "public/data/receipts.csv")
write_csv(rp, "public/data/receipt_pairs.csv")

sv <- make_survey(P, st)
write_csv(sv |> select(-favorite_std, -topic), "public/data/survey.csv", na = "")
write_csv(sv, "public/data/survey_coded.csv", na = "")

mw <- read_csv("public/data/min_wage.csv", show_col_types = FALSE)
sh <- make_shifts(P, st, cm, mw)
write_csv(sh$shifts, "public/data/shifts.csv")
write_csv(sh$shifts_minwage, "public/data/shifts_minwage.csv")

dv <- make_deliveries(P, st, w)
write_csv(dv, "public/data/deliveries.csv")

ab <- make_ad_test(P)
write_csv(ab, "public/data/ad_test.csv")

write_csv(make_competitors(P, st), "public/data/competitors.csv")

top_count <- function(v) names(sort(table(v), decreasing = TRUE))[1]
low <- sv$topic[sv$satisfaction <= 2]
truth$basket_pairs <- P$receipts$pairs
truth$basket <- list(
  receipts = list(stores = P$receipts$stores, dates = as.character(range(P$receipts$dates))),
  explain = "basket_pairs の1つ目（item_a）を買った客は、2つ目（item_b）も prob の確率で買う（偶然の重なりに上乗せ）。お茶は買う客が多いので、どの商品とも一緒に買われる回数は多いが、偶然の重なりを除く（リフト＝両方の数×会計の数÷(1つ目の数×2つ目の数)）と basket_pairs の組が上位になる"
)
truth$survey <- list(
  favorite_top = names(which.max(sapply(P$survey$favorite, function(f) f$p))),
  raw_top = top_count(sv$favorite),
  favorite_share = lapply(P$survey$favorite, function(f) f$p),
  variants = lapply(P$survey$favorite, function(f) names(f$v)),
  low_satisfaction_topic = top_count(low),
  explain = "好きな商品は、表記をそろえる前は raw_top がいちばん多く見えるが、からあげの書き方が6通りに分かれているだけで、そろえると favorite_top がいちばん多い。満足度2以下の回答でいちばん多い話題は low_satisfaction_topic（満足度は1〜5で、5が最も満足）"
)
truth$shifts <- list(
  period = as.character(range(P$shifts$dates)),
  night_premium = P$shifts$night_premium,
  max_consecutive_days = P$shifts$max_consecutive,
  staff_id = "ST001〜。店ごと・時間帯ごとに決まったスタッフ。名前は持たない",
  wage_rule = "時給＝その日の都県の最低賃金＋30円＋経験の上乗せ（0〜100円）を10円単位に切り上げ。最低賃金の発効日（東京都・千葉県 2025-10-03、神奈川県 2025-10-04、埼玉県 2025-11-01）に上がる",
  explain = "人件費＝時給×勤務時間＋時給×深夜の時間×0.25。深夜（22〜5時）の割増を忘れると人件費を少なく見積もる"
)
truth$delay_cause <- list(
  slot = P$delivery$cause_slot, carrier = P$delivery$cause_carrier,
  late_prob = P$delivery$cause_late_prob, late_mean_min = P$delivery$cause_late_mean,
  usual_late_prob = P$delivery$late_prob, usual_late_mean_min = P$delivery$late_mean,
  expected_delay_by_cell = expected_delay(P, dv, w),
  rain = rain_delay(P, dv, w),
  explain = "朝便のそらいろ物流だけ、遅れる便の割合と遅れの長さが大きい。そらいろ物流は朝便を多く受け持つので、会社だけで集計するとそらいろ物流全体が遅いように見えるが、昼便・夜便はほかの会社と同じくらい。遅れが長いほど欠品の品目数が増える（stockout_per_min）。降水量が rain.rain_mm 以上の日（東京の気象庁の日別値）は、どの便・会社でも遅れる便の割合が rain.rain_late_prob だけ上がる。rain.late_share_* は deliveries.csv で測った値",
  stockout_base = P$delivery$stockout_base, stockout_per_min = P$delivery$stockout_per_min
)
truth$ad_lift <- P$ad$ad_lift
truth$ad <- list(
  n = P$ad$n, period = as.character(P$ad$period),
  explain = "会員を無作為に2群に分け、広告ありの群だけ来店の傾向を ad_lift だけ増やした（売上の期待値も ad_lift だけ増える）。クリックするかどうかは、もともとの来店の傾向が高い会員ほど高いので、クリックした人を広告なしの群と比べると効果を大きく見誤る"
)
write_json(truth, "data-raw/truth.json", auto_unbox = TRUE, pretty = TRUE, digits = NA)

cat("stores:", nrow(st), " daily_sales:", nrow(ds), " items_daily:", nrow(it), "\n")
cat("promo weeks:", as.character(promo_weeks), "\n")
cat(sprintf("promo_confound（期待値）: %.3f\n", confound))
for (f in c("stores.csv", "daily_sales.csv", "items_daily.csv", "visitors.csv", "weather.csv", "holidays.csv",
            "sales_weather.csv", "items_weather.csv", "receipts.csv", "receipt_pairs.csv", "survey.csv", "survey_coded.csv",
            "shifts.csv", "shifts_minwage.csv", "deliveries.csv", "ad_test.csv", "competitors.csv", "min_wage.csv", "population.csv"))
  cat(sprintf("%-20s %7d 行 %.2f MB\n", f, nrow(read.csv(file.path("public/data", f))), file.size(file.path("public/data", f)) / 1024^2))
