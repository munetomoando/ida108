# 第7回：シフト（shifts.csv）と、店の都県の最低賃金を並べた版（shifts_minwage.csv）を作る。
# 1行＝1人の1回の勤務。スタッフは ST001 のような番号だけ（名前は出さない。店の番号 S01 と紛らわしくしないため ST）。
# 同じ人が7日以上続けて勤務しないようにする（労働基準法第35条の「毎週少くとも1回の休日」を満たす）。
# 1日を4つの時間帯（朝5〜11時・昼11〜17時・夕17〜23時・深夜23〜5時。どれも6時間）に分け、
# その時間帯の来店客数の見込みから入る人数を決める。時給は「その日の最低賃金（本物の公開データ）＋30円＋経験の上乗せ」。
# 仮定は params.R の P$shifts。make_all.R から呼ぶ。乱数の種は P$seed + 3。

suppressPackageStartupMessages(library(dplyr))

# 都県と日付から、その日に効いている最低賃金（min_wage.csv の発効日で決まる）
min_wage_on <- function(mw, pref, date) {
  vapply(seq_along(pref), function(i) {
    m <- mw[mw$prefecture == pref[i] & mw$effective_date <= date[i], ]
    as.integer(m$min_wage_yen[which.max(m$effective_date)])
  }, integer(1))
}

make_shifts <- function(P, st, cm, mw) {
  set.seed(P$seed + 3)
  S <- P$shifts
  B <- S$blocks
  mw$effective_date <- as.Date(mw$effective_date)
  pref <- sub("^(東京都|神奈川県|埼玉県|千葉県).*", "\\1", st$city)
  # スタッフ：店ごと・時間帯ごとに決まった人（ST001〜）。経験の上乗せは人ごとに固定
  staff <- do.call(rbind, lapply(seq_len(nrow(st)), function(k)
    data.frame(store_id = st$store_id[k], shift = rep(B$shift, B$pool), stringsAsFactors = FALSE)))
  staff$staff_id <- sprintf("ST%03d", seq_len(nrow(staff)))
  staff$premium <- sample(S$premium, nrow(staff), replace = TRUE)

  days <- cm |> filter(date %in% S$dates) |> select(date, store_id, area_type, visitors) |> arrange(store_id, date)
  streak <- setNames(integer(nrow(staff)), staff$staff_id)        # その人の連続勤務の日数
  last_day <- setNames(rep(as.Date(NA), nrow(staff)), staff$staff_id)
  last_day[] <- as.Date("1900-01-01")
  out <- vector("list", nrow(days) * nrow(B))
  k <- 0
  for (i in seq_len(nrow(days))) {
    hw <- P$hours_by_area[[days$area_type[i]]]
    for (b in seq_len(nrow(B))) {
      hrs <- (B$start[b] + 0:5) %% 24
      per_hour <- days$visitors[i] * sum(hw[hrs + 1]) / 6
      need <- max(1, min(B$pool[b] - 1, round(per_hour / S$per_staff_hour)))   # 1人以上、控えを1人残す
      pool <- staff$staff_id[staff$store_id == days$store_id[i] & staff$shift == B$shift[b]]
      # 週に1日は休む（労働基準法第35条）：前の日まで6日続けて勤務した人は入れない
      ok <- pool[!(last_day[pool] == days$date[i] - 1 & streak[pool] >= S$max_consecutive)]
      if (length(ok) < need) stop("入れる人が足りない: ", days$store_id[i], " ", days$date[i], " ", B$shift[b])
      chosen <- if (length(ok) == 1) ok else sample(ok, need)
      streak[chosen] <- ifelse(last_day[chosen] == days$date[i] - 1, streak[chosen] + 1, 1)
      last_day[chosen] <- days$date[i]
      k <- k + 1
      out[[k]] <- data.frame(date = days$date[i], store_id = days$store_id[i], staff_id = sort(chosen),
                             shift = B$shift[b], start_time = B$start_time[b], end_time = B$end_time[b],
                             hours = B$hours[b], night_hours = B$night_hours[b], stringsAsFactors = FALSE)
    }
  }
  sh <- bind_rows(out)
  sh$prefecture <- pref[match(sh$store_id, st$store_id)]
  sh$min_wage_yen <- min_wage_on(mw, sh$prefecture, sh$date)
  prem <- staff$premium[match(sh$staff_id, staff$staff_id)]
  sh$hourly_wage_yen <- as.integer(ceiling((sh$min_wage_yen + S$wage_over_min + prem) / 10) * 10)
  sh <- sh |> arrange(date, store_id, match(shift, B$shift), staff_id)
  list(
    shifts = sh |> select(date, store_id, staff_id, shift, start_time, end_time, hours, night_hours, hourly_wage_yen),
    shifts_minwage = sh |> select(date, store_id, staff_id, shift, start_time, end_time, hours, night_hours,
                                  hourly_wage_yen, prefecture, min_wage_yen)
  )
}
