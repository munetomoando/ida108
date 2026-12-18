import type { Row } from '../explore/pipeline';

const SHOW = 50;

/** 表。最初の50行だけ出し、全体の行数を添える。狭い幅では横にスクロールする */
export default function DataTable({ rows, columns }: { rows: Row[]; columns: string[] }) {
  const shown = rows.slice(0, SHOW);
  return (
    <div className="data-table">
      <p className="data-table-count" data-testid="row-count">
        全 {rows.length.toLocaleString('ja-JP')} 行{rows.length > SHOW ? `（最初の ${SHOW} 行を表示）` : ''}
      </p>
      <div className="data-table-scroll" tabIndex={0} role="region" aria-label="データの表（横にスクロールできます）">
        <table>
          <thead>
            <tr>{columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                {columns.map((c) => {
                  const v = r[c];
                  return <td key={c} className={typeof v === 'number' ? 'num' : undefined}>{v === null || v === undefined ? 'NA' : typeof v === 'number' ? fmtNum(v) : v}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="explore-note">条件に合う行がありません。</p>}
    </div>
  );
}

const fmtNum = (v: number) => (Number.isInteger(v) ? v.toLocaleString('ja-JP') : String(Number(v.toPrecision(6))));
