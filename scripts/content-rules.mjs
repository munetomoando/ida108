// 内容の決まり（スキーマでは書けないもの）。validate-content.mjs と単体テストの両方から使う

/** 命名より前の段（title・request・predict・work・result・reveal）の文章を集める */
function beforeName(step) {
  return [step.title, step.request?.text, JSON.stringify(step.predict ?? ''), JSON.stringify(step.work ?? ''), step.result, step.reveal].join('\n');
}

export function contentProblems(steps, catalog) {
  const out = [];
  const byId = new Map(catalog.weeks.flatMap((w) => w.steps.map((s) => [s.id, { s, w }])));
  const sorted = [...steps].sort((a, b) => a.id.localeCompare(b.id));

  for (const s of sorted) {
    const hit = byId.get(s.id);
    if (!hit) out.push(`${s.id}: weeks.json にない番号です`);
    else {
      const { s: cs, w } = hit;
      if (cs.title !== s.title) out.push(`${s.id}: 題名が weeks.json（${cs.title}）と違います`);
      if (w.id !== s.week) out.push(`${s.id}: 回が weeks.json（第${w.id}回）と違います`);
      // 分析カードは各回の最後のステップにだけ、weeks.json と同じ文で置く
      const last = w.steps[w.steps.length - 1].id === s.id;
      if (last && s.card !== w.card) out.push(`${s.id}: 分析カードが weeks.json（${w.card}）と違います`);
      if (!last && s.card) out.push(`${s.id}: 分析カードは各回の最後のステップにだけ置きます`);
    }
    // 確認問題・R の選択クイズは、正解がちょうど1つ
    s.check.forEach((q, i) => {
      const n = q.options.filter((o) => o.correct).length;
      if (n !== 1) out.push(`${s.id}: 確認問題${i + 1} の正解が ${n} 個です`);
    });
    if (s.work?.type === 'r' && s.work.quiz?.kind === 'choice') {
      const n = s.work.quiz.options.filter((o) => o.correct).length;
      if (n !== 1) out.push(`${s.id}: R のクイズの正解が ${n} 個です`);
    }
    // 第1〜7回は画面の操作、第8〜14回は R（または none）
    const week = hit ? hit.w.id : s.week;
    if (week <= 7 && s.work?.type === 'r') out.push(`${s.id}: 第${week}回に work type 'r' は置けません（第1〜7回は画面の操作）`);
    if (week >= 8 && s.work?.type === 'explore') out.push(`${s.id}: 第${week}回に work type 'explore' は置けません（第8回からは R）`);
    // {{answer}} には answerFrom が要る
    if (s.result.includes('{{answer}}') && !(s.work && 'answerFrom' in s.work && s.work.answerFrom != null))
      out.push(`${s.id}: result に {{answer}} がありますが、work に answerFrom がありません`);
    // 命名より前に用語を出さない
    if (s.name?.term) {
      const term = s.name.term.toLowerCase();
      if (beforeName(s).toLowerCase().includes(term)) out.push(`${s.id}: 用語「${s.name.term}」が命名より先に出ています`);
    }
  }
  return out;
}
