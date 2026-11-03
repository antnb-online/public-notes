import { useLocation } from 'preact-iso';
import { useState } from 'preact/hooks';
import { APP_NAME } from '../config';
import { ApiError, api } from '../lib/api';

// Đăng nhập tài khoản định danh (người đăng thông báo, super admin). Nhân viên thường không cần.
export function LoginPage() {
  const { route } = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const account = await api.login(username, password);
      route(account.must_change_password ? '/doi-mat-khau' : '/');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{APP_NAME}</h1>
      <p class="muted">Chỉ dành cho người được cấp tài khoản. Mọi người khác dùng tường ẩn danh.</p>
      <form onSubmit={submit}>
        <label>
          Tên đăng nhập
          <input
            autoComplete="username"
            value={username}
            onInput={(e) => setUsername(e.currentTarget.value)}
            required
          />
        </label>
        <label>
          Mật khẩu
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onInput={(e) => setPassword(e.currentTarget.value)}
            required
          />
        </label>
        <button type="submit" class="primary" disabled={busy || !username || !password}>
          Đăng nhập
        </button>
        {error && <p role="alert">{error}</p>}
        <a href="/">← Về tường</a>
      </form>
    </main>
  );
}
