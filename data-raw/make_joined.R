# 第2・3回で使う、結合済みのファイルを作る（画面の操作には表をつなぐ段がないため）。
#   sales_weather.csv：日×分類のチェーン全体（20店の合計）の購入客数・売上と、その日の東京の天気
#   items_weather.csv：日×品目のチェーン全体の販売個数と、その日の東京の天気
# どちらも daily_sales.csv・items_daily.csv・weather.csv・holidays.csv から作るだけで、乱数は使わない。

suppressPackageStartupMessages(library(dplyr))

weekday_ja <- function(d) c("日", "月", "火", "水", "木", "金", "土")[as.POSIXlt(d)$wday + 1]

day_info <- function(w, h, dates) {
  data.frame(date = dates) |>
    left_join(w |> mutate(date = as.Date(date)) |> select(date, temp_mean, temp_max, temp_min, precip), by = "date") |>
    mutate(weekday = weekday_ja(date), holiday = as.integer(date %in% as.Date(h$date)))
}

make_sales_weather <- function(P, ds, w, h) {
  di <- day_info(w, h, sort(unique(ds$date)))
  ds |> group_by(date, category) |>
    summarise(customers = sum(customers), sales_yen = sum(sales_yen), promo = max(promo), .groups = "drop") |>
    left_join(di, by = "date") |>
    arrange(date, match(category, P$categories$category)) |>
    select(date, weekday, holiday, category, customers, sales_yen, promo, temp_mean, temp_max, temp_min, precip)
}

make_items_weather <- function(P, it, w, h) {
  di <- day_info(w, h, sort(unique(it$date)))
  ord <- unique(it$item)
  it |> group_by(date, item) |> summarise(qty = sum(qty), .groups = "drop") |>
    left_join(di, by = "date") |>
    arrange(date, match(item, ord)) |>
    select(date, weekday, holiday, item, qty, temp_mean, temp_max, temp_min, precip)
}
