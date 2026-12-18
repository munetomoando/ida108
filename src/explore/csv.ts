import type { Row } from './pipeline';

const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** CSV を行に直す。ダブルクォート・CRLF・BOM を扱う */
function splitCsv(text: string): string[][] {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const out: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      out.push(row); row = [];
    } else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); out.push(row); }
  return out.filter((r) => !(r.length === 1 && r[0] === ''));
}

/**
 * CSV を Row の配列にする（R の read.csv と同じ決め方）。
 * 空でないセルがすべて数値に見える列は number の列で、空と "NA" は null。
 * それ以外は文字の列で、空のセルは "" のまま、"NA" だけが null。
 */
export function parseCsv(text: string): Row[] {
  const lines = splitCsv(text);
  if (!lines.length) return [];
  const head = lines[0];
  const body = lines.slice(1);
  const isBlank = (s: string | undefined) => s === undefined || s === '' || s === 'NA';
  const numeric = head.map((_, j) => {
    let seen = false;
    for (const r of body) {
      const s = r[j];
      if (isBlank(s)) continue;
      if (!NUM.test(s.trim())) return false;
      seen = true;
    }
    return seen;
  });
  return body.map((r) => {
    const o: Row = {};
    head.forEach((h, j) => {
      const s = r[j];
      o[h] = numeric[j] ? (isBlank(s) ? null : Number(s!.trim())) : s === 'NA' ? null : (s ?? '');
    });
    return o;
  });
}
