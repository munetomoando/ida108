# 第5回：お客さまアンケート（survey.csv）と、表記をそろえて話題を分類した版（survey_coded.csv）を作る。
# 好きな商品（favorite）は自由に書いてもらった欄なので、同じ商品でも書き方がゆれる（からあげ・唐揚げ・から揚げ…）。
# 意見（comment）も自由記述。架空の回答で、実在の人・会社・商品名は出さない。仮定は params.R の P$survey。
# make_all.R から呼ぶ。乱数の種は P$seed + 2。

make_survey <- function(P, st) {
  set.seed(P$seed + 2)
  S <- P$survey
  n <- S$n
  fav_std <- sample(names(S$favorite), n, replace = TRUE, prob = vapply(S$favorite, function(f) f$p, numeric(1)))
  fav_raw <- vapply(fav_std, function(f) { v <- S$favorite[[f]]$v; sample(names(v), 1, prob = v) }, character(1))
  topic <- sample(names(S$topics), n, replace = TRUE, prob = S$topics)
  sat <- vapply(topic, function(t) sample(1:5, 1, prob = S$sat[[t]]), integer(1))

  # 意見の文例（話題×よい・わるい）。言い方のゆれ（レジ／会計、店員さん／スタッフ）も入れる
  ex <- list(
    品ぞろえ = list(good = c("品ぞろえが多くて助かります。", "新しい商品がよく入っていて楽しいです。", "欲しいものがだいたいそろっています。"),
                    bad = c("夕方になるとお弁当が売り切れていることが多い。", "品ぞろえがもう少しほしい。", "パンの種類が少ない気がします。")),
    接客 = list(good = c("店員さんがいつも笑顔で気持ちいいです。", "スタッフの方が親切でした。", "あいさつが元気でよかった。"),
                bad = c("店員の対応がそっけなかった。", "スタッフさんの説明が分かりにくかった。", "声をかけても気づいてもらえなかった。")),
    レジの待ち時間 = list(good = c("レジが早くて助かります。", "会計がスムーズでした。"),
                          bad = c("朝のレジがいつも混んでいて待たされる。", "お昼の会計に時間がかかりすぎる。", "れじが1台しか開いていなくて並んだ。", "レジ待ちが長い！")),
    価格 = list(good = c("値段が手ごろでうれしい。", "セールのときにまとめて買えて助かる。"),
                bad = c("最近、値段が上がった気がする。", "スーパーより高いのでたまにしか来ない。", "お弁当の値段がもう少し安いといい。")),
    清潔さ = list(good = c("店内がいつもきれいです。", "トイレが清潔でありがたい。"),
                  bad = c("床が少し汚れていた。", "ゴミ箱があふれていた。")),
    特になし = list(good = c("特にありません。", "いつもありがとうございます。", "とくになし", ""),
                    bad = c("特にない。", ""))
  )
  comment <- vapply(seq_len(n), function(i) {
    e <- ex[[topic[i]]]
    pool <- if (sat[i] >= 4) e$good else if (sat[i] <= 2) e$bad else c(e$good, e$bad)
    sample(pool, 1)
  }, character(1))

  out <- data.frame(
    response_id = sprintf("Q%04d", seq_len(n)),
    date = sort(sample(S$dates, n, replace = TRUE)),
    store_id = sample(st$store_id, n, replace = TRUE),
    age_group = sample(P$ages, n, replace = TRUE, prob = c(0.05, 0.20, 0.20, 0.20, 0.18, 0.17)),
    satisfaction = sat, favorite = unname(fav_raw), comment = comment,
    favorite_std = unname(fav_std), topic = unname(topic), stringsAsFactors = FALSE)
  out
}
