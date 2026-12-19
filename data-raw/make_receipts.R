# 第4・6回：レシート（receipts.csv）と、2品ずつの組の数（receipt_pairs.csv）を作る。
# 4店（駅前・オフィス・住宅地・郊外から1店ずつ）の1週間のすべての会計。会計の数は visitors.csv の来店客数と同じ。
# 1行＝1回の会計。12品それぞれ、買ったら1、買わなければ0。仮定は params.R の P$receipts。
# make_all.R から呼ぶ。乱数の種は P$seed + 1。

suppressPackageStartupMessages(library(dplyr))

make_receipts <- function(P, st, cm) {
  set.seed(P$seed + 1)
  R <- P$receipts
  it <- R$items
  sd <- cm |> filter(store_id %in% R$stores, date %in% R$dates) |>
    select(date, store_id, area_type, visitors) |> arrange(date, match(store_id, R$stores))
  rows <- sd[rep(seq_len(nrow(sd)), sd$visitors), c("date", "store_id", "area_type")]
  n <- nrow(rows)
  # 時刻・客層
  rows$hour <- unlist(lapply(seq_len(nrow(sd)), function(i)
    sample(0:23, sd$visitors[i], replace = TRUE, prob = P$hours_by_area[[sd$area_type[i]]])))
  rows$age_group <- vapply(rows$area_type, function(a) sample(P$ages, 1, prob = P$age_by_area[[a]]), character(1))
  rows$gender <- ifelse(runif(n) < P$male_by_area[rows$area_type], "男性", "女性")

  # 品目ごとの買う確率：基準 × 時間帯 × 客層 × 立地 × 客ごとの買う量（仮定）
  h <- rows$hour
  slot <- ifelse(h >= 5 & h <= 9, "朝", ifelse(h >= 11 & h <= 13, "昼", ifelse(h >= 14 & h <= 16, "午後",
          ifelse(h >= 17 & h <= 21, "夕", ifelse(h >= 22 | h <= 4, "深夜", "その他")))))
  mult <- function(col) {
    m <- rep(1, n)
    tm <- list(
      朝   = c(onigiri = 1.6, bread = 2.0, coffee = 2.2, bento = 0.5, beer = 0.1, otsumami = 0.3, dessert = 0.5),
      昼   = c(bento = 2.2, onigiri = 1.4, karaage = 1.6, coffee = 0.8),
      午後 = c(sweets = 1.4, ice = 1.6, coffee = 1.2, dessert = 1.2),
      夕   = c(bento = 1.4, beer = 2.8, otsumami = 2.2, dessert = 1.4, karaage = 1.3),
      深夜 = c(beer = 2.0, otsumami = 1.6, sweets = 1.2, bento = 0.9))
    for (s in names(tm)) if (!is.na(tm[[s]][col])) m[slot == s] <- m[slot == s] * tm[[s]][col]
    am <- list(`10代` = c(beer = 0, otsumami = 0.3, soda = 1.8, sweets = 1.5, coffee = 0.4),   # 20歳未満には酒を売らない
               `20代` = c(soda = 1.3), `60代以上` = c(coffee = 1.2, soda = 0.5, bread = 1.2))
    for (a in names(am)) if (!is.na(am[[a]][col])) m[rows$age_group == a] <- m[rows$age_group == a] * am[[a]][col]
    gm <- list(男性 = c(beer = 1.4, otsumami = 1.3, bento = 1.2), 女性 = c(dessert = 1.6, sweets = 1.2, tea = 1.1))
    for (g in names(gm)) if (!is.na(gm[[g]][col])) m[rows$gender == g] <- m[rows$gender == g] * gm[[g]][col]
    xm <- list(オフィス = c(bento = 1.3, beer = 0.5), 郊外 = c(bento = 1.2, coffee = 1.3), 住宅地 = c(dessert = 1.2))
    for (x in names(xm)) if (!is.na(xm[[x]][col])) m[rows$area_type == x] <- m[rows$area_type == x] * xm[[x]][col]
    m
  }
  size <- exp(rnorm(n, -R$size_sdlog^2 / 2, R$size_sdlog))   # 客ごとの買う量（平均1）
  prob <- sapply(seq_len(nrow(it)), function(k) pmin(0.95, it$p[k] * mult(it$col[k]) * size))
  colnames(prob) <- it$col
  buy <- matrix(as.integer(runif(n * nrow(it)) < prob), n, nrow(it), dimnames = list(NULL, it$col))
  # 仕込む併売：1つ目を買った客は、2つ目も一定の確率で買う
  for (i in seq_len(nrow(R$pairs))) {
    a <- it$col[it$name == R$pairs$item_a[i]]; b <- it$col[it$name == R$pairs$item_b[i]]
    add <- buy[, a] == 1 & runif(n) < R$pairs$prob[i]
    buy[add, b] <- 1L
  }
  # 何も買っていない会計には、買う確率に比例して1品を入れる
  none <- which(rowSums(buy) == 0)
  for (r in none) buy[r, sample(ncol(buy), 1, prob = prob[r, ])] <- 1L

  out <- data.frame(receipt_id = sprintf("R%06d", seq_len(n)), date = rows$date, store_id = rows$store_id,
                    hour = rows$hour, age_group = rows$age_group, gender = rows$gender, stringsAsFactors = FALSE)
  out <- cbind(out, as.data.frame(buy))
  out$n_items <- as.integer(rowSums(buy))
  out$total_yen <- as.integer(buy %*% it$price)
  # 同じ日・店の中では時刻の順に並べ、番号を振り直す
  out <- out[order(out$date, match(out$store_id, R$stores), out$hour), ]
  out$receipt_id <- sprintf("R%06d", seq_len(n))
  rownames(out) <- NULL
  out
}

# 2品ずつのすべての組（12品なら66組）について、両方を買った会計の数などを数える
make_receipt_pairs <- function(P, rc) {
  it <- P$receipts$items
  cmb <- combn(nrow(it), 2)
  data.frame(
    item_a = it$name[cmb[1, ]], item_b = it$name[cmb[2, ]],
    both = vapply(seq_len(ncol(cmb)), function(j) sum(rc[[it$col[cmb[1, j]]]] == 1 & rc[[it$col[cmb[2, j]]]] == 1), integer(1)),
    n_a = vapply(cmb[1, ], function(k) sum(rc[[it$col[k]]]), integer(1)),
    n_b = vapply(cmb[2, ], function(k) sum(rc[[it$col[k]]]), integer(1)),
    receipts = nrow(rc), stringsAsFactors = FALSE)
}
