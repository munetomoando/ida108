# 第10回：ネット広告の A/B テスト（ad_test.csv）を作る。
# アプリの会員4万人を、くじ（無作為）で「広告あり」「広告なし」に半分ずつ分け、2週間の来店回数と購入金額を記録した。
# 広告を見せると来店の傾向が ad_lift だけ増える（本当の効果）。
# クリックするかどうかは、もともとよく来る会員ほど高い。だから「クリックした人」と比べると効果を大きく見誤る。
# 仮定は params.R の P$ad。make_all.R から呼ぶ。乱数の種は P$seed + 5。

make_ad_test <- function(P) {
  set.seed(P$seed + 5)
  A <- P$ad
  n <- A$n
  group <- sample(rep(c("広告あり", "広告なし"), each = n / 2))
  age <- sample(P$ages, n, replace = TRUE, prob = A$ages)
  # 来店の傾向（2週間の来店回数の期待値）。平均を visits_mean にそろえた対数正規
  lam <- A$visits_mean * exp(rnorm(n, -A$visits_sdlog^2 / 2, A$visits_sdlog))
  treat <- group == "広告あり"
  visits <- rpois(n, lam * ifelse(treat, 1 + A$ad_lift, 1))
  spend <- vapply(visits, function(v) sum(A$spend_mean * exp(rnorm(v, -A$spend_sdlog^2 / 2, A$spend_sdlog))), numeric(1))
  p_click <- plogis(A$click_base + A$click_slope * log(lam / A$visits_mean))
  clicked <- as.integer(treat & runif(n) < p_click)
  data.frame(member_id = sprintf("M%05d", seq_len(n)), group = group, age_group = age, clicked = clicked,
             visits = as.integer(visits), sales_yen = as.integer(round(spend)), stringsAsFactors = FALSE)
}
