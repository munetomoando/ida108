import { pipelineToR } from '../explore/toR';
import type { Pipeline } from '../explore/pipeline';

/** 画面の操作と同じことを R で書くとどうなるか。閉じた欄にしておき、開いた人だけが読む */
export default function RPeek({ pipeline, data }: { pipeline: Pipeline; data: string }) {
  let code: string;
  try { code = pipelineToR(pipeline, data); } catch { code = '# この操作はまだ R のコードにできません'; }
  return (
    <details className="rpeek">
      <summary>R ではこう書く（のぞく）</summary>
      <pre className="rpeek-code"><code>{code}</code></pre>
    </details>
  );
}
