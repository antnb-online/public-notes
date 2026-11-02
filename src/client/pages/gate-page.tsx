import { useState } from 'preact/hooks';
import { APP_NAME } from '../config';

// Trang nhập mật khẩu chung công ty (D14).
export function GatePage({ onUnlocked }: { onUnlocked: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) return onUnlocked();
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(body?.error?.message ?? 'Có lỗi, thử lại nhé');
    } catch {
      setError('Không kết nối được, thử lại nhé');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{APP_NAME}</h1>
      <form onSubmit={submit}>
        <label>
          Mật khẩu công ty
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onInput={(e) => setPassword(e.currentTarget.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy || !password}>
          Vào tường
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}
