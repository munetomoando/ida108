// da108 の src/components/RuntimeStatus.tsx から写した。起動に失敗したときは「もう一度試す」を出す
import { useEffect, useState } from 'react';
import { subscribeRuntime } from '../runtime/webr';
import type { RuntimeState } from '../runtime/webr';

export default function RuntimeStatus({ onRetry }: { onRetry: () => void }) {
  const [s, setS] = useState<RuntimeState | null>(null);
  useEffect(() => subscribeRuntime(setS), []);
  if (!s) return null;
  return (
    <div className={`runtime runtime-${s.phase}`} role="status" aria-live="polite">
      <span className="runtime-dot" aria-hidden="true" />
      <span className="runtime-msg">{s.message}</span>
      {s.phase === 'failed' && (
        <button type="button" className="btn btn-quiet" onClick={onRetry}>
          もう一度試す
        </button>
      )}
    </div>
  );
}
