import { useLocation } from 'preact-iso';
import { useState } from 'preact/hooks';
import { PASSWORD_MIN } from '../../shared/constants';
import { graphemeLength } from '../../shared/text';
import { APP_NAME } from '../config';
import { ApiError, api } from '../lib/api';

// Đổi mật khẩu; bắt buộc ở lần đăng nhập đầu (mật khẩu tạm).
export function PasswordPage() {
  const { route } = useLocation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: Event) {
    e.preventDefault();
    if (graphemeLength(next) < PASSWORD_MIN) {
      return setError(`Mật khẩu mới cần ít nhất ${PASSWORD_MIN} ký tự`);
    }
    if (next !== repeat) return setError('Hai lần nhập mật khẩu mới chưa khớp');
    setBusy(true);
    setError('');
    try {
      await api.changePassword(current, next);
      route('/');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{APP_NAME}</h1>
      <h2>Đổi mật khẩu</h2>
      <form onSubmit={submit}>
        <label>
          Mật khẩu hiện tại
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onInput={(e) => setCurrent(e.currentTarget.value)}
            required
          />
        </label>
        <label>
          Mật khẩu mới (ít nhất {PASSWORD_MIN} ký tự)
          <input
            type="password"
            autoComplete="new-password"
            value={next}
            onInput={(e) => setNext(e.currentTarget.value)}
            required
          />
        </label>
        <label>
          Nhập lại mật khẩu mới
          <input
            type="password"
            autoComplete="new-password"
            value={repeat}
            onInput={(e) => setRepeat(e.currentTarget.value)}
            required
          />
        </label>
        <button type="submit" class="primary" disabled={busy || !current || !next || !repeat}>
          Đổi mật khẩu
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}
