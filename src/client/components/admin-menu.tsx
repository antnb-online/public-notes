import { useState } from 'preact/hooks';
import { ApiError } from '../lib/api';

export type AdminAction = { label: string; confirm: string; run: () => Promise<unknown> };

/** Menu "⋯" của super admin trên thẻ note / bình luận. Mỗi thao tác hỏi xác nhận trước. */
export function AdminMenu({ actions }: { actions: AdminAction[] }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: AdminAction) {
    if (!window.confirm(action.confirm)) return;
    setBusy(true);
    setError('');
    try {
      await action.run();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details class="admin-menu">
      <summary aria-label="Quản trị" title="Quản trị">
        ⋯
      </summary>
      <div class="admin-menu-items">
        {actions.map((action) => (
          <button key={action.label} type="button" disabled={busy} onClick={() => run(action)}>
            {action.label}
          </button>
        ))}
        {error && (
          <p role="alert" class="error">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
