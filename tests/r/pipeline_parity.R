# JS の pipelineToR が作った R のコードを実際に動かし、結果を JSON に書き出す。
#   Rscript tests/r/pipeline_parity.R      （ida108 のフォルダで実行。通常は npm test が呼ぶ）
# 入力  tests/r/parity_cases.json   [{name, code, cwd, hasChart, expected}]
# 出力  tests/r/parity_results.json [{name, rows}]   JS との突き合わせは pipeline-parity.test.ts が行う
suppressPackageStartupMessages({ library(dplyr); library(ggplot2); library(jsonlite) })

cases <- fromJSON("tests/r/parity_cases.json", simplifyVector = FALSE)
root <- getwd()   # コードは read.csv("data/…") と書くので、各ケースの cwd（data/ の親）で動かす

to_rows <- function(df) {
  df <- as.data.frame(ungroup(df))
  lapply(seq_len(nrow(df)), function(i) {
    row <- lapply(df[i, , drop = FALSE], function(v) {
      v <- v[[1]]
      if (length(v) == 0 || is.na(v) && !is.nan(v)) NULL
      else if (is.nan(v)) list(`__nonfinite` = "NaN")
      else if (is.numeric(v) && is.infinite(v)) list(`__nonfinite` = if (v > 0) "Infinity" else "-Infinity")
      else v
    })
    row
  })
}

results <- lapply(cases, function(cs) {
  setwd(file.path(root, cs$cwd))
  env <- new.env(parent = globalenv())
  last <- NULL
  for (e in parse(text = cs$code)) last <- withVisible(eval(e, env))$value
  df <- if (exists("result", envir = env, inherits = FALSE)) env$result else last
  if (isTRUE(cs$hasChart)) invisible(ggplot_build(last))   # グラフのコードが最後まで通ることも確かめる
  list(name = cs$name, rows = to_rows(df))
})
setwd(root)
write(toJSON(results, auto_unbox = TRUE, null = "null", na = "null", digits = NA), file.path(root, "tests/r/parity_results.json"))
cat("R:", length(results), "件を実行しました\n")
