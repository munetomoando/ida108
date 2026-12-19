# 日別・店別・分類別の売上（daily_sales.csv）と、日別・店別の品目の個数（items_daily.csv）を作る。
# make_all.R から呼ぶ。仮定の値は params.R、根拠は docs/20261218ida108データの根拠.html。

suppressPackageStartupMessages(library(dplyr))

# 日ごとの天気と暦（全店で東京の天気を使う）
make_days <- function(P, w, h) {
  w |>
    mutate(date = as.Date(date)) |>
    arrange(date) |>
    left_join(h |> mutate(date = as.Date(date)), by = "date") |>
    mutate(
      wday = as.POSIXlt(date)$wday,                       # 0 = 日曜
      md = format(date, "%m-%d"),
      month = as.integer(format(date, "%m")),
      holiday = !is.na(holiday_name),
      newyear = md >= "12-29" | md <= "01-03",
      obon = md >= "08-13" & md <= "08-16",
      storm = gust_max >= 20 & precip >= 30,
      prev6 = coalesce((lag(temp_mean, 1) + lag(temp_mean, 2) + lag(temp_mean, 3) +
                        lag(temp_mean, 4) + lag(temp_mean, 5) + lag(temp_mean, 6)) / 6, temp_mean),
      prev3 = coalesce((lag(temp_mean, 1) + lag(temp_mean, 2) + lag(temp_mean, 3)) / 3, temp_mean),
      feel = 0.5 * temp_mean + 0.5 * prev6,               # 体感気温（DA101 と同じ）
      drop = pmax(0, prev3 - temp_mean)
    ) |>
    filter(date >= P$start, date <= P$end)
}

# 値引きの週を選ぶ：6〜9月の月曜始まりの週のうち、前の週より最高気温の平均が大きく上がった週。
# 値引きの週どうしは2週以上あける（前の週が値引きの週にならないように）。
pick_promo_weeks <- function(P, d) {
  wk <- d |>
    mutate(week = date - ((wday + 6) %% 7)) |>
    group_by(week) |>
    summarise(tmax = mean(temp_max), n = n(), .groups = "drop") |>
    arrange(week) |>
    mutate(rise = tmax - lag(tmax), year = as.integer(format(week, "%Y")),
           m_first = as.integer(format(week, "%m")), m_last = as.integer(format(week + 6, "%m"))) |>
    filter(n == 7, m_first %in% P$promo_months, m_last %in% P$promo_months, !is.na(rise))
  out <- as.Date(character())
  for (y in sort(unique(wk$year))) {
    cand <- wk |> filter(year == y) |> arrange(desc(rise))
    chosen <- as.Date(character())
    for (i in seq_len(nrow(cand))) {
      if (length(chosen) >= P$promo_weeks_per_year) break
      if (all(abs(as.numeric(cand$week[i] - chosen)) >= 14)) chosen <- c(chosen, cand$week[i])
    }
    out <- c(out, sort(chosen))
  }
  out
}

# 店×日の来店客数の期待値
make_customer_mu <- function(P, st, d) {
  g <- expand.grid(di = seq_len(nrow(d)), si = seq_len(nrow(st)))
  dd <- d[g$di, ]
  ss <- st[g$si, ]
  ap <- function(field) vapply(ss$area_type, function(a) P$area[[a]][[field]], numeric(1))
  weekend <- dd$wday %in% c(0, 6)
  dow <- ifelse(dd$wday == 6, ap("sat"), ifelse(dd$wday == 0, ap("sun"), 1))
  hol <- ifelse(dd$holiday & !weekend, ap("holiday"), 1)
  years <- as.numeric(dd$date - P$start) / 365.25
  comp <- P$competitor
  comp_open <- comp$open_date[match(ss$store_id, comp$store_id)]
  affected <- !is.na(comp_open) & dd$date >= comp_open
  mu <- ap("base") * ss$store_mult * dow * hol *
    ifelse(dd$newyear, ap("newyear"), 1) *
    ifelse(dd$obon & !weekend, ap("obon"), 1) *
    P$month_mult[dd$month] *
    pmax(P$rain_floor, 1 - P$rain_per_mm * dd$precip) *
    ifelse(dd$snowfall >= 1, P$snow_mult, 1) *
    ifelse(dd$storm, P$storm_mult, 1) *
    (1 + P$trend_per_year * years) *
    ifelse(affected, 1 - P$competitor_drop, 1)
  data.frame(date = dd$date, store_id = ss$store_id, area_type = ss$area_type,
             mu = unname(mu), mu_nocomp = unname(mu / ifelse(affected, 1 - P$competitor_drop, 1)),
             affected = affected, stringsAsFactors = FALSE) |>
    left_join(d |> select(date, wday, holiday, month, temp_mean, temp_max, temp_min, precip, feel, drop),
              by = "date")
}

# 分類ごとの「買う人の割合」（天気・立地・値引きによる）
category_rate <- function(P, cat, x, promo_week_dates) {
  cr <- P$categories
  base <- cr$rate[cr$category == cat]
  r <- if (cat == "アイス") {
    P$ice_floor + P$ice_slope * pmax(0, x$temp_max - P$ice_knee) + P$ice_hot_day * pmax(0, x$temp_max - 30)
  } else if (cat == "飲料") {
    base * (1 + P$drink_hot * pmax(0, x$temp_max - P$drink_knee))
  } else if (cat == "日用品") {
    base * ifelse(x$precip >= P$goods_rain_mm, P$goods_rain, 1)
  } else if (cat == "酒") {
    base * ifelse(x$wday %in% c(0, 6) | x$holiday, P$weekend_sake, 1)
  } else base
  am <- vapply(x$area_type, function(a) { v <- P$area_cat[[a]][cat]; if (is.null(v) || is.na(v)) 1 else v }, numeric(1))
  r * unname(am)
}

# 分類ごとの購入客数の期待値（教員用の答えを計算するため。乱数を使わない）
expected_buyers <- function(P, cm, promo_weeks, with_promo = TRUE) {
  promo_dates <- as.Date(unlist(lapply(promo_weeks, function(s) as.character(s + 0:6))))
  ticket <- vapply(cm$area_type, function(a) P$area[[a]]$ticket, numeric(1))
  bind_rows(lapply(seq_len(nrow(P$categories)), function(k) {
    cat <- P$categories$category[k]
    promo <- as.integer(cat == P$promo_category & cm$date %in% promo_dates)
    b <- cm$mu * category_rate(P, cat, cm, promo_dates) * (1 + P$promo_lift * promo * with_promo)
    data.frame(date = cm$date, store_id = cm$store_id, area_type = cm$area_type, category = cat,
               buyers = b, sales = b * P$categories$spend[k] * unname(ticket), stringsAsFactors = FALSE)
  }))
}

make_daily_sales <- function(P, st, cm, promo_weeks) {
  promo_dates <- as.Date(unlist(lapply(promo_weeks, function(s) as.character(s + 0:6))))
  ticket <- vapply(cm$area_type, function(a) P$area[[a]]$ticket, numeric(1))
  cust <- cm$cust
  out <- vector("list", nrow(P$categories))
  for (k in seq_len(nrow(P$categories))) {
    cat <- P$categories$category[k]
    promo <- as.integer(cat == P$promo_category & cm$date %in% promo_dates)
    rate <- category_rate(P, cat, cm, promo_dates)
    buyers_mu <- cust * rate * (1 + P$promo_lift * promo)
    buyers <- pmin(rnbinom(nrow(cm), size = P$cat_nb_size, mu = buyers_mu), cm$visitors)  # 来店客数を超えない
    spend <- P$categories$spend[k] * unname(ticket) * exp(rnorm(nrow(cm), 0, P$spend_sd))
    out[[k]] <- data.frame(date = cm$date, store_id = cm$store_id, category = cat,
                           customers = as.integer(buyers), sales_yen = as.integer(round(buyers * spend)),
                           promo = promo, stringsAsFactors = FALSE)
  }
  bind_rows(out) |> arrange(date, store_id, match(category, P$categories$category))
}

make_items_daily <- function(P, cm, promo_weeks) {
  promo_dates <- as.Date(unlist(lapply(promo_weeks, function(s) as.character(s + 0:6))))
  x <- cm
  cust <- x$cust
  price <- ifelse(x$date >= P$price_change, P$price_mult, 1)
  hot <- (P$hot_floor + P$hot_slope * pmax(0, P$hot_knee - x$feel)) * (1 + P$hot_drop * x$drop) *
    ifelse(x$precip >= 1 & x$temp_mean < 18, P$hot_rain_cold, 1) * price
  icecof <- P$icecof_floor + P$icecof_slope * pmax(0, x$feel - P$icecof_knee) +
    P$icecof_hot_day * pmax(0, x$temp_max - 30)
  oden <- ifelse(x$month %in% P$oden_season,
                 (P$oden_floor + P$oden_slope * pmax(0, 18 - x$temp_min)) * (1 + P$oden_drop * x$drop), 0)
  bun <- ifelse(x$month %in% P$bun_season,
                (P$bun_floor + P$bun_slope * pmax(0, P$bun_knee - x$temp_min)) * (1 + P$oden_drop * x$drop), 0)
  karaage <- rep(P$karaage, nrow(x))
  promo <- x$date %in% promo_dates
  icecream <- category_rate(P, "アイス", x, promo_dates) * (1 + P$promo_lift * promo) *
    P$icecream_per_buyer * ifelse(promo, P$icecream_promo, 1)
  tea <- P$tea_floor + P$tea_slope * pmax(0, x$temp_max - P$tea_knee)
  sports <- P$sports_floor + P$sports_slope * pmax(0, x$temp_max - P$sports_knee)
  hiyashi <- ifelse(x$month %in% P$hiyashi_season,
                    P$hiyashi_floor + P$hiyashi_slope * pmax(0, x$temp_max - P$hiyashi_knee), 0)
  umbrella <- pmin(P$umbrella_cap, P$umbrella_floor + P$umbrella_per_mm * x$precip)
  rates <- list(ホットコーヒー = hot, アイスコーヒー = icecof, おでん = oden, 中華まん = bun,
                からあげ = karaage, アイスクリーム = icecream, 麦茶 = tea, スポーツドリンク = sports,
                冷やし中華 = hiyashi, ビニール傘 = umbrella)
  out <- lapply(names(rates), function(nm) {
    data.frame(date = x$date, store_id = x$store_id, item = nm,
               qty = as.integer(rnbinom(nrow(x), size = P$item_nb_size, mu = cust * rates[[nm]])),
               stringsAsFactors = FALSE)
  })
  bind_rows(out) |> arrange(date, store_id, match(item, names(rates)))
}
