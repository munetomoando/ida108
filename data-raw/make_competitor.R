# 第11回：競合の出店（competitors.csv）を作る。
# 架空のドラッグストア「ドラッグみどり」の4店。近くの Open24H の店と出店日は params.R の P$competitor
# （売上の減り方を仕込んだ make_sales.R と同じ値。truth.json の competitor.openings と一致する）。
# make_all.R から呼ぶ。乱数の種は P$seed + 6（Open24H の店からの距離だけに使う）。

make_competitors <- function(P, st) {
  set.seed(P$seed + 6)
  cp <- P$competitor
  k <- match(cp$store_id, st$store_id)
  data.frame(
    competitor_id = sprintf("C%02d", seq_len(nrow(cp))),
    competitor_name = P$competitor_name,
    branch_name = paste0(P$competitor_name, " ", sub("^Open24H ", "", st$store_name[k])),
    near_store_id = cp$store_id,
    city = st$city[k],
    open_date = cp$open_date,
    distance_m = as.integer(sample(seq(150, 450, by = 10), nrow(cp), replace = TRUE)),   # Open24H の店からの道のり（仮定）
    stringsAsFactors = FALSE
  )
}
