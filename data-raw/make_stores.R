# 店舗の一覧（stores.csv）と、データに出さない店ごとの客数の倍率を作る。
# make_all.R から呼ぶ（乱数の種は make_all.R で固定する）。

make_stores <- function(P) {
  st <- P$stores
  # 店ごとの客数の倍率：対数正規。立地の中で平均1にそろえ、立地の差（area_effect）を崩さない
  z <- exp(rnorm(nrow(st), 0, P$store_sd))
  st$store_mult <- ave(z, st$area_type, FUN = function(v) v / mean(v))
  st
}
