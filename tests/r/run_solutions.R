# R のステップ（work.type が "r"）のコードと、書き換えクイズの正解を、通常の R で実行して確かめる。
#   Rscript tests/r/run_solutions.R          （ida108 のフォルダで実行。全部の回）
#   Rscript tests/r/run_solutions.R 8        （第8回だけ）
# webR と同じく r/ida108check.R を読み込み、作業フォルダの data/ に public/data を置いて動かす。
# 確かめること
#   1. 最初のコード（code）がエラーなく動き、answerFrom があれば値が出る
#   2. edit のクイズ：正解（solution）を学生のコードとして実行すると check が通る
#   3. edit のクイズ：最初のコードのままでは check が通らない（書き換えないと正解にならない）
#   4. choice のクイズ：正解がちょうど1つ
#   5. わざと止まるコードから始めるステップ（下の start_error。例：063 はエラーの文を読んで直す）は、
#      最初のコードが止まり、エラーの文にまちがえた名前が入っていることを確かめる
#   6. edit のクイズ：学生がしそうなまちがい（下の must_fail）は check で落ち、
#      正しい別の書き方（下の must_pass）は check を通ることを確かめる
suppressPackageStartupMessages({ library(dplyr); library(ggplot2); library(jsonlite) })

args <- commandArgs(trailingOnly = TRUE)
only_week <- if (length(args) >= 1) as.integer(args[1]) else NA_integer_
root <- normalizePath(getwd())
if (!file.exists(file.path(root, "r/ida108check.R"))) stop("ida108 のフォルダで実行してください")
source(file.path(root, "r/ida108check.R"))

files <- sort(list.files(file.path(root, "content/steps"), pattern = "^[0-9]{3}\\.json$", full.names = TRUE))
steps <- lapply(files, function(f) fromJSON(f, simplifyVector = FALSE))
steps <- Filter(function(s) identical(s$work$type, "r") && (is.na(only_week) || s$week == only_week), steps)

# read.csv("data/…") が public/data を読むように、作業フォルダに data/ のリンクを置く
work_dir <- file.path(tempdir(), "ida108-run")
dir.create(work_dir, showWarnings = FALSE)
if (!file.exists(file.path(work_dir, "data"))) invisible(file.symlink(file.path(root, "public/data"), file.path(work_dir, "data")))
setwd(work_dir)

# 最初のコードがわざとエラーになるステップと、エラーの文に入るはずの文字
start_error <- list("063" = "night_hour")

# edit のクイズで確かめる書き換え。最初のコード（code）の from を to に1か所置き換えて、学生のコードとして実行する
#   must_fail：check で落ちる（"fail" になる）はずの書き換え。must_pass：正解として通るはずの別の書き方
must_fail <- list(
  "060" = list(c('"S01"', 'S17'), c('"S01"', '"s17"')),
  "062" = list(c("y = total)", "y = total, color = shift)"), c("y = total)", 'y = total, fill = "shift")'),
               c("y = total)", "y = total, fill = shif)")),
  "066" = list(c("delay_min > 0", "delay_min > 30"), c("delay_min > 0", "delay_min >= 3"), c("delay_min > 0", "delay_min <= 30")),
  "067" = list(c("group_by(carrier)", 'group_by("slot")'), c("group_by(carrier)", "group_by(slot, carrier)")),
  "068" = list(c("group_by(carrier)", "group_by(slot)"), c("group_by(carrier)", "group_by(store_id, carrier)")),
  "071" = list(c("group_by(rain)", "group_by(slot, carrier)"), c("group_by(rain)", "group_by(rain, carrier)"), c("group_by(rain)", "group_by(rain, slot)")),
  "072" = list(c('slot == "朝便"', 'slot == "昼"'), c('slot == "朝便"', 'slot != "朝便"'), c('slot == "朝便"', 'slot == "夜便"')),
  "077" = list(c("t.test(sales_yen ~ group", "t.test(clicked ~ group"), c("t.test(sales_yen ~ group", "t.test(visits ~ age_group"),
               c("t.test(sales_yen ~ group", "t.test(visit ~ group")),
  "079" = list(c("margin <- 0.3", "margin <- 40"), c("margin <- 0.3", "margin <- 0.04"), c("margin <- 0.3", "margin <- 0.34")),
  "086" = list(c('"2025-04-01"', '"2025-05-01"'), c('"2025-04-01"', '"2025-06-02"'), c('"2025-04-01"', '"2024-06-01"')),
  "087" = list(c("drop <- 0.092", "drop <- 0.88"), c("drop <- 0.092", "drop <- 8.8"), c("drop <- 0.092", "drop <- -0.088"),
               c("drop <- 0.092", "drop <- 0.08")),
  "090" = list(c("arrange(desc(sales))", "arrange(per_customer)"), c("arrange(desc(sales))", "arrange(desc(visitors))"),
               c("arrange(desc(sales))", "arrange(sales)")),
  "095" = list(c("w <- 100000", "w <- 1000"), c("w <- 100000", "w <- 1000000"), c("w <- 100000", "w <- 100")),
  "099" = list(c('y = "sales"', 'y = "sales（円）"'), c('y = "sales"', 'y = "1人あたりの購入金額"'), c('y = "sales"', 'y = "円"'),
               c('y = "sales")', 'y = "1人あたりの購入金額（円）", title = "購入金額")'), c('y = sales)', 'y = sales_yen)')),
  "101" = list(c("cost <- 2000000", "cost <- 100000"), c("cost <- 2000000", "cost <- 10000000"), c("cost <- 2000000", "cost <- 100"),
               c("margin <- 0.3", "margin <- 0.15"))
)
must_pass <- list(
  "062" = list(c("geom_col()", "geom_col(aes(fill = shift))")),
  "066" = list(c("delay_min > 0", "delay_min > 29"), c("delay_min > 0", "30 <= delay_min")),
  "068" = list(c("group_by(carrier)", "group_by(carrier, slot)")),
  "071" = list(c("group_by(rain)", "group_by(rain, carrier, slot)")),
  "072" = list(c('slot == "朝便"', "slot == '昼便'"), c('slot == "朝便"', '"昼便" == slot')),
  "077" = list(c("t.test(sales_yen ~ group", "t.test(visits~group")),
  "079" = list(c("margin <- 0.3", "margin <- 0.40"), c("margin <- 0.3", "margin <- 4 / 10")),
  "086" = list(c('"2025-04-01"', '"2025-6-1"'), c('"2025-04-01"', '"2025/06/01"')),
  "087" = list(c("drop <- 0.092", "drop <- 0.0880"), c("drop <- 0.092", "drop <- 88 / 1000")),
  "090" = list(c("arrange(desc(sales))", "arrange(-per_customer)")),
  "095" = list(c("w <- 100000", "w <- 1e4"), c("w <- 100000", "w <- 10^4")),
  "099" = list(c('y = "sales"', 'y = "購入金額の平均（円）"'), c('y = "sales"', "y = '1人あたりの売上（円、2週間）'")),
  "101" = list(c("cost <- 2000000", "cost <- 1e6"), c("cost <- 2000000", "cost <- 100 * 10000"))
)

failures <- character()
fail <- function(id, msg) failures <<- c(failures, paste0(id, ": ", msg))

# 学生のコードとして実行する。print の出力はテストでは捨てる
student <- function(code) {
  out <- utils::capture.output(ok <- run_student(code))
  list(ok = isTRUE(ok), status = run_status(), output = paste(out, collapse = "\n"))
}

for (s in steps) {
  w <- s$work
  id <- s$id
  session_start(if (is.null(w$setup)) "" else w$setup)
  q <- w$quiz
  if (!is.null(q) && identical(q$kind, "edit")) {
    err <- tryCatch({ run_solution("quiz", q$solution); NULL }, error = function(e) conditionMessage(e))
    if (!is.null(err)) { fail(id, paste("正解のコードがエラーになりました:", err)); next }
  }

  r <- student(w$code)
  if (!is.null(start_error[[id]])) {
    if (r$ok) fail(id, "最初のコードがエラーになるはずですが、止まらずに動きました")
    else if (!grepl(start_error[[id]], r$status, fixed = TRUE)) fail(id, paste("エラーの文に", start_error[[id]], "が入っていません:", r$status))
  } else if (!r$ok) { fail(id, paste("最初のコードがエラーになりました:", r$status)); next }
  if (!is.null(w$answerFrom) && answer_value(w$answerFrom) == "null") fail(id, "answerFrom の値が出ません")

  if (!is.null(q) && identical(q$kind, "edit")) {
    before <- check_exercise("quiz", q$check, w$code, r$output)
    if (!startsWith(before, "fail")) fail(id, paste("最初のコードのままで check が通ってしまいます:", before))
    r2 <- student(q$solution)
    if (!r2$ok) { fail(id, paste("正解のコードがエラーになりました:", r2$status)); next }
    res <- check_exercise("quiz", q$check, q$solution, r2$output)
    if (res != "ok") fail(id, paste("正解のコードで check が通りません:", res))
    try_edit <- function(ft) {
      code2 <- sub(ft[1], ft[2], w$code, fixed = TRUE)
      if (identical(code2, w$code)) { fail(id, paste("書き換えの元が最初のコードにありません:", ft[1])); return(NULL) }
      r3 <- student(code2)
      check_exercise("quiz", q$check, code2, r3$output)
    }
    for (ft in must_fail[[id]]) {
      res <- try_edit(ft)
      if (!is.null(res) && !startsWith(res, "fail")) fail(id, sprintf("「%s」への書き換えが check で落ちません: %s", ft[2], res))
    }
    for (ft in must_pass[[id]]) {
      res <- try_edit(ft)
      if (!is.null(res) && res != "ok") fail(id, sprintf("「%s」への書き換えが check を通りません: %s", ft[2], res))
    }
  }
  if (!is.null(q) && identical(q$kind, "choice")) {
    n <- sum(vapply(q$options, function(o) isTRUE(o$correct), logical(1)))
    if (n != 1) fail(id, sprintf("選択のクイズの正解が %d 個です", n))
  }
  cat(sprintf("%s %s … %s\n", id, s$title, if (any(startsWith(failures, paste0(id, ":")))) "NG" else "OK"))
}

setwd(root)
if (length(steps) == 0) cat("R のステップはありません（対象：", if (is.na(only_week)) "全部の回" else paste0("第", only_week, "回"), "）\n")
if (length(failures)) {
  cat("\n失敗:\n", paste0("  ", failures, collapse = "\n"), "\n", sep = "")
  quit(status = 1)
}
cat(sprintf("R のステップ %d 件の正解コードを確かめました。問題はありません。\n", length(steps)))
