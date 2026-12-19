# ida108 の判定用の R（webR が起動時に読む）。
# da108 の r/da108check/R/session.R と expect.R を1ファイルにまとめ、名前を ida108 に替えた（回帰の判定 expect_plot_model.R は除く）。
# R のステップ1つにつき、学生用と正解用の環境を1組作る。edit のクイズの正解は id "quiz" として記録する。

# ステップ内の実行環境を管理する。
# webR（ブラウザ）と tests/r/run_solutions.R（通常のR）の両方から同じ関数を呼ぶ。

.ida108 <- new.env(parent = emptyenv())

#' ステップを開いたときに呼ぶ。学生用と正解用の環境を作り、setup を実行する
#' @export
session_start <- function(setup = "") {
  .ida108$stu <- new.env(parent = globalenv())
  .ida108$sol <- new.env(parent = globalenv())
  .ida108$sol_values <- list()
  .ida108$sol_plots <- list()
  .ida108$stu_value <- NULL
  .ida108$stu_plot <- NULL
  .ida108$status <- "ok"
  .ida108$code <- ""
  .ida108$output <- ""
  if (nzchar(setup)) {
    exprs <- parse(text = setup, keep.source = FALSE)
    for (e in exprs) eval(e, .ida108$stu)
    for (e in exprs) eval(e, .ida108$sol)
  }
  reset_last_plot()
  invisible(TRUE)
}

#' 正解コードを正解用の環境で実行し、最後の値と図を記録する（表示はしない）
#' @export
run_solution <- function(id, code) {
  reset_last_plot()
  value <- NULL
  if (nzchar(code)) {
    exprs <- parse(text = code, keep.source = FALSE)
    for (e in exprs) {
      res <- withVisible(eval(e, .ida108$sol))
      if (res$visible) value <- res$value
    }
  }
  .ida108$sol_values[id] <- list(value)
  .ida108$sol_plots[id] <- list(current_last_plot())
  reset_last_plot()
  invisible(TRUE)
}

#' 学生のコードを学生用の環境で1式ずつ実行し、見える値は表示する
#'
#' 結果は .ida108$status に "ok" または "error\t<メッセージ>" として残す。
#' @export
run_student <- function(code) {
  reset_last_plot()
  .ida108$stu_value <- NULL
  .ida108$stu_plot <- NULL
  .ida108$status <- "ok"
  exprs <- tryCatch(parse(text = code, keep.source = FALSE), error = function(e) e)
  if (inherits(exprs, "error")) {
    .ida108$status <- paste0("parse\t", conditionMessage(exprs))
    return(invisible(FALSE))
  }
  ok <- tryCatch({
    for (e in exprs) {
      res <- withVisible(eval(e, .ida108$stu))
      if (res$visible) {
        .ida108$stu_value <- res$value
        print(res$value)
      }
    }
    TRUE
  }, error = function(err) {
    call <- conditionCall(err)
    .ida108$status <- paste0(
      "error\t", conditionMessage(err),
      "\t", if (is.null(call)) "" else paste(deparse(call, nlines = 1), collapse = "")
    )
    FALSE
  })
  .ida108$stu_plot <- current_last_plot()
  invisible(ok)
}

#' 直前の run_student の結果。webR側から読む
#' @export
run_status <- function() .ida108$status

#' 判定を実行する。戻り値は "ok"、"fail\t<メッセージ>"、"error\t<メッセージ>" のいずれか
#' @export
check_exercise <- function(id, check, code = "", output = "") {
  .ida108$code <- code
  .ida108$output <- output
  ce <- new.env(parent = .ida108$stu)
  ce$.sol <- .ida108$sol
  ce$.code <- code
  ce$.output <- output
  ce$.value <- .ida108$stu_value
  ce$.sol_value <- .ida108$sol_values[[id]]
  ce$.plot <- .ida108$stu_plot
  ce$.sol_plot <- .ida108$sol_plots[[id]]
  tryCatch({
    eval(parse(text = check, keep.source = FALSE), ce)
    "ok"
  },
  ida108_failure = function(e) paste0("fail\t", conditionMessage(e)),
  error = function(e) {
    msg <- conditionMessage(e)
    m <- regmatches(msg, regexec("object '([^']+)' not found", msg))[[1]]
    if (length(m) == 2) {
      return(paste0("fail\t", m[2], " がまだ作られていません。指示どおりの名前で代入したか確認しましょう。"))
    }
    paste0("error\t", msg)
  })
}

reset_last_plot <- function() {
  if (isNamespaceLoaded("ggplot2")) {
    ggplot2::set_last_plot(NULL)
  }
}

current_last_plot <- function() {
  if (isNamespaceLoaded("ggplot2")) ggplot2::last_plot() else NULL
}

#' 予想と比べる値（RWork の answerFrom）を学生用の環境で評価する。
#' 戻り値は "num\t<値>"、"str\t<値>"、"null" のいずれか
#' @export
answer_value <- function(expr) {
  v <- tryCatch(eval(parse(text = expr, keep.source = FALSE), .ida108$stu), error = function(e) NULL)
  if (is.null(v) || length(v) == 0) return("null")
  v <- v[[1]]
  if (is.factor(v)) v <- as.character(v)
  if (length(v) != 1 || is.na(v)) return("null")
  if (is.numeric(v) || is.logical(v)) return(paste0("num\t", sprintf("%.15g", as.numeric(v))))
  paste0("str\t", as.character(v))
}

# 判定関数。失敗時は ida108_fail() で日本語のメッセージを投げる。
# 正解の値をメッセージに出さない（自分で考える余地を残す）。

#' 判定の失敗を知らせる
#' @export
ida108_fail <- function(message) {
  cond <- structure(
    class = c("ida108_failure", "error", "condition"),
    list(message = message, call = NULL)
  )
  stop(cond)
}

#' 条件が TRUE でなければ失敗にする
#' @export
check_that <- function(condition, message) {
  if (!isTRUE(condition)) ida108_fail(message)
  invisible(TRUE)
}

fmt <- function(x, n = 6) {
  if (is.null(x)) return("NULL")
  if (is.data.frame(x)) return(sprintf("%d行×%d列のデータフレーム", nrow(x), ncol(x)))
  if (length(x) == 0) return("長さ0のベクトル")
  if (is.numeric(x)) x <- signif(x, 6)
  s <- paste(utils::head(format(x, trim = TRUE), n), collapse = ", ")
  if (length(x) > n) s <- paste0(s, ", …（全", length(x), "個）")
  s
}

type_ja <- function(x) {
  if (is.data.frame(x)) return("データフレーム")
  if (is.factor(x)) return("因子（factor）")
  if (inherits(x, "Date")) return("日付（Date）")
  switch(typeof(x),
    double = "数値", integer = "整数", character = "文字",
    logical = "論理値（TRUE/FALSE）", list = "リスト", closure = "関数",
    typeof(x)
  )
}

#' オブジェクトが存在し、指定したクラスかを確かめる
#' @export
expect_object <- function(name, class = NULL) {
  env <- .ida108$stu
  if (!exists(name, envir = env, inherits = FALSE)) {
    ida108_fail(paste0(name, " がまだ作られていません。", name, " <- … の形で代入しましょう。"))
  }
  obj <- get(name, envir = env, inherits = FALSE)
  if (!is.null(class) && !inherits(obj, class)) {
    ida108_fail(paste0(name, " の種類が違います。", type_ja(obj), "になっていますが、",
                     paste(class, collapse = "/"), " を作ってください。"))
  }
  invisible(TRUE)
}

#' 数値・文字・論理値が一致するかを確かめる
#' @export
expect_value <- function(x, expected, tol = 1e-6, label = "結果") {
  if (is.null(x)) {
    ida108_fail(paste0(label, "が表示されていません。最後の行で値を表示するか、指示どおり代入しましょう。"))
  }
  if (is.data.frame(expected) || is.data.frame(x)) {
    return(expect_df_equal(x, expected, tol = tol))
  }
  if (is.factor(x)) x <- as.character(x)
  if (is.factor(expected)) expected <- as.character(expected)
  if (length(x) != length(expected)) {
    ida108_fail(sprintf("%sの長さが違います（あなたの結果は%d個）。期待される個数は%d個です。",
                      label, length(x), length(expected)))
  }
  if (is.numeric(expected)) {
    if (!is.numeric(x) && !is.logical(x)) {
      ida108_fail(paste0(label, "が数値ではなく", type_ja(x), "になっています。"))
    }
    x <- as.numeric(x); expected <- as.numeric(expected)
    if (any(is.na(x) != is.na(expected))) {
      ida108_fail(paste0(label, "に NA が含まれています（または足りません）。na.rm = TRUE が必要かもしれません。"))
    }
    ok <- is.na(expected) | abs(x - expected) <= tol * pmax(1, abs(expected))
    if (!all(ok)) {
      ida108_fail(paste0(label, "の値が違います。あなたの結果は ", fmt(x), " でした。"))
    }
  } else {
    if (typeof(x) != typeof(expected)) {
      ida108_fail(paste0(label, "の型が違います。", type_ja(x), "ではなく", type_ja(expected), "になるはずです。"))
    }
    if (!identical(unname(as.vector(x)), unname(as.vector(expected)))) {
      ida108_fail(paste0(label, "が違います。あなたの結果は ", fmt(x), " でした。"))
    }
  }
  invisible(TRUE)
}

#' 列名を確かめる（順序は問わない）
#' @export
expect_cols <- function(df, cols) {
  if (!is.data.frame(df)) ida108_fail("データフレームになっていません。")
  missing <- setdiff(cols, names(df))
  if (length(missing) > 0) {
    ida108_fail(paste0("列 ", paste(missing, collapse = ", "), " がありません。"))
  }
  invisible(TRUE)
}

#' 行数を確かめる
#' @export
expect_nrow <- function(df, n) {
  if (!is.data.frame(df)) ida108_fail("データフレームになっていません。")
  if (nrow(df) != n) {
    ida108_fail(sprintf("行数が違います（あなたの結果は%d行）。", nrow(df)))
  }
  invisible(TRUE)
}

#' データフレームが一致するかを確かめ、違うときはどこが違うかを返す
#' @export
expect_df_equal <- function(x, y, ignore_row_order = FALSE, ignore_col_order = TRUE,
                            tol = 1e-6) {
  if (!is.data.frame(x)) {
    ida108_fail(paste0("データフレームになっていません（", type_ja(x), "になっています）。"))
  }
  x <- as.data.frame(x, stringsAsFactors = FALSE)
  y <- as.data.frame(y, stringsAsFactors = FALSE)
  missing <- setdiff(names(y), names(x))
  extra <- setdiff(names(x), names(y))
  if (length(missing) > 0 || length(extra) > 0) {
    msg <- "列が違います。"
    if (length(missing) > 0) msg <- paste0(msg, "足りない列: ", paste(missing, collapse = ", "), "。")
    if (length(extra) > 0) msg <- paste0(msg, "余分な列: ", paste(extra, collapse = ", "), "。")
    ida108_fail(msg)
  }
  if (ignore_col_order) {
    x <- x[names(y)]
  } else if (!identical(names(x), names(y))) {
    ida108_fail(paste0("列の並び順が違います。期待される順: ", paste(names(y), collapse = ", ")))
  }
  if (nrow(x) != nrow(y)) {
    ida108_fail(sprintf("行数が違います（あなたの結果は%d行、期待は%d行）。絞り込みや集計の条件を見直しましょう。",
                      nrow(x), nrow(y)))
  }
  for (nm in names(x)) {
    if (is.factor(x[[nm]])) x[[nm]] <- as.character(x[[nm]])
    if (is.factor(y[[nm]])) y[[nm]] <- as.character(y[[nm]])
  }
  if (ignore_row_order && nrow(x) > 1) {
    ox <- do.call(order, unname(lapply(x, function(v) if (is.numeric(v)) round(v, 6) else v)))
    oy <- do.call(order, unname(lapply(y, function(v) if (is.numeric(v)) round(v, 6) else v)))
    x <- x[ox, , drop = FALSE]
    y <- y[oy, , drop = FALSE]
  }
  for (nm in names(y)) {
    a <- x[[nm]]; b <- y[[nm]]
    if (is.numeric(b) && !is.numeric(a)) {
      ida108_fail(paste0("列 ", nm, " が数値ではなく", type_ja(a), "になっています。"))
    }
    if (!is.numeric(b) && is.numeric(a)) {
      ida108_fail(paste0("列 ", nm, " が", type_ja(b), "ではなく数値になっています。"))
    }
    if (is.numeric(b)) {
      bad <- (is.na(a) != is.na(b)) | (!is.na(b) & abs(a - b) > tol * pmax(1, abs(b)))
    } else {
      bad <- (is.na(a) != is.na(b)) | (!is.na(b) & as.character(a) != as.character(b))
    }
    bad[is.na(bad)] <- TRUE
    if (any(bad)) {
      i <- which(bad)[1]
      ida108_fail(sprintf("列 %s の値が違います（%d行目など%d か所）。あなたの値: %s%s",
                        nm, i, sum(bad), fmt(a[i]),
                        if (ignore_row_order) "" else "。並び順も確認しましょう。"))
    }
  }
  invisible(TRUE)
}

#' 学生のコードがその関数を使っているか（構文解析で判定）
#' @export
expect_uses <- function(fn, message = NULL) {
  used <- called_functions(.ida108$code)
  for (f in fn) {
    if (!f %in% used) {
      ida108_fail(if (is.null(message)) paste0(f, "() を使って書いてみましょう。") else message)
    }
  }
  invisible(TRUE)
}

#' 学生のコードがその関数を使っていないか
#' @export
expect_not_uses <- function(fn, message = NULL) {
  used <- called_functions(.ida108$code)
  hit <- intersect(fn, used)
  if (length(hit) > 0) {
    ida108_fail(if (is.null(message)) paste0("この小課題では ", hit[1], "() を使わずに書きましょう。") else message)
  }
  invisible(TRUE)
}

#' コードの中で呼ばれている関数名（演算子を含む）
#' @export
called_functions <- function(code) {
  if (!nzchar(code)) return(character())
  pd <- tryCatch(utils::getParseData(parse(text = code, keep.source = TRUE)),
                 error = function(e) NULL)
  if (is.null(pd)) return(character())
  fns <- pd$text[pd$token %in% c("SYMBOL_FUNCTION_CALL", "SPECIAL")]
  ops <- pd$text[pd$token %in% c("PIPE", "LEFT_ASSIGN", "EQ_ASSIGN", "'+'", "'-'", "'*'", "'/'", "'^'",
                                 "EQ", "NE", "GT", "LT", "GE", "LE", "AND", "OR", "AND2", "OR2", "'!'", "'$'")]
  unique(c(fns, ops))
}

#' 出力（または記述式の回答）に特定の文字列が含まれるか
#' @export
expect_text <- function(pattern, message = NULL, ignore_case = TRUE) {
  out <- .ida108$output
  for (p in pattern) {
    if (!grepl(p, out, perl = TRUE, ignore.case = ignore_case)) {
      ida108_fail(if (is.null(message)) paste0("「", p, "」に当たる内容が見つかりません。") else message)
    }
  }
  invisible(TRUE)
}

#' 記述式の回答の長さを確かめる
#' @export
expect_min_chars <- function(n) {
  k <- nchar(gsub("\\s", "", .ida108$output))
  if (k < n) ida108_fail(sprintf("もう少し詳しく書きましょう（いま%d字、目安は%d字以上）。", k, n))
  invisible(TRUE)
}
