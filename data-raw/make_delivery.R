# 第9回：配送（deliveries.csv）を作る。2025年の1年間、全20店に1日3便（朝便・昼便・夜便）。
# 便ごとに、どの店をどの配送会社（架空の3社）が受け持つかは1年を通して同じ。
# 遅れ（delay_min）は、ふだんの遅れ＋雨の日の遅れ＋仕込んだ原因（delay_cause：1つの便×1つの会社だけ大きく遅れる）。
# 欠品の品目数（stockout_items）は遅れが長いほど増える。仮定は params.R の P$delivery。
# make_all.R から呼ぶ。乱数の種は P$seed + 4。

suppressPackageStartupMessages(library(dplyr))

make_deliveries <- function(P, st, w) {
  set.seed(P$seed + 4)
  D <- P$delivery
  # 受け持ち：便ごとに店の並びを変えて、会社と店が重ならないようにする
  asg <- do.call(rbind, lapply(D$slots$slot, function(s) {
    a <- D$assign[[s]]
    data.frame(slot = s, store_id = sample(st$store_id), carrier = rep(names(a), a), stringsAsFactors = FALSE)
  }))
  g <- expand.grid(si = seq_len(nrow(asg)), date = D$dates, KEEP.OUT.ATTRS = FALSE)
  x <- cbind(date = g$date, asg[g$si, ])
  x$scheduled_time <- D$slots$scheduled_time[match(x$slot, D$slots$slot)]
  precip <- w$precip[match(x$date, as.Date(w$date))]
  cause <- x$slot == D$cause_slot & x$carrier == D$cause_carrier
  p_late <- ifelse(cause, D$cause_late_prob, D$late_prob) + ifelse(precip >= D$rain_mm, D$rain_late_prob, 0)
  mean_late <- ifelse(cause, D$cause_late_mean, D$late_mean)
  late <- runif(nrow(x)) < p_late
  x$delay_min <- as.integer(ifelse(late, ceiling(rexp(nrow(x), 1 / mean_late)), 0L))
  x$stockout_items <- as.integer(rpois(nrow(x), D$stockout_base + D$stockout_per_min * x$delay_min))
  x |> arrange(date, store_id, match(slot, D$slots$slot)) |>
    select(date, store_id, slot, carrier, scheduled_time, delay_min, stockout_items)
}

# 教員用：便×会社ごとの遅れの期待値（乱数を使わない）
expected_delay <- function(P, dv, w) {
  D <- P$delivery
  precip <- w$precip[match(dv$date, as.Date(w$date))]
  cause <- dv$slot == D$cause_slot & dv$carrier == D$cause_carrier
  e <- (ifelse(cause, D$cause_late_prob, D$late_prob) + ifelse(precip >= D$rain_mm, D$rain_late_prob, 0)) *
    (ifelse(cause, D$cause_late_mean, D$late_mean) + 0.5)
  dv |> mutate(e = e) |> group_by(slot, carrier) |> summarise(expected_delay_min = round(mean(e), 2), .groups = "drop")
}

# 教員用：雨の日（降水量 rain_mm 以上）とそれ以外の日の、遅れた便の割合（deliveries.csv で測った値）
rain_delay <- function(P, dv, w) {
  D <- P$delivery
  rain <- w$precip[match(dv$date, as.Date(w$date))] >= D$rain_mm
  list(rain_mm = D$rain_mm, rain_late_prob = D$rain_late_prob,
       rain_days = length(unique(dv$date[rain])), dry_days = length(unique(dv$date[!rain])),
       late_share_rain = round(mean(dv$delay_min[rain] > 0), 4), late_share_dry = round(mean(dv$delay_min[!rain] > 0), 4))
}
