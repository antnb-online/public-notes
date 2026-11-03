import { useEffect, useState } from 'preact/hooks';
import { ApiError, api, type AdminAccount } from '../../lib/api';
import { AdminLayout } from './admin-layout';

export function AdminAccounts() {
  return (
    <AdminLayout>
      <Accounts />
    </AdminLayout>
  );
}

/** Mật khẩu tạm vừa cấp: chỉ hiện một lần, admin tự chuyển cho người dùng. */
type Issued = { username: string; password: string };

function Accounts() {
  const [items, setItems] = useState<AdminAccount[] | null>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [issued, setIssued] = useState<Issued | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.adminAccounts().then(
      (res) => setItems(res.accounts),
      (err: ApiError) => setError(err.message),
    );
  useEffect(() => void load(), []);

  async function act(run: () => Promise<void>) {
    setBusy(true);
    setError('');
    setIssued(null);
    try {
      await run();
      await load();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  const create = (e: Event) => {
    e.preventDefault();
    return act(async () => {
      const res = await api.createAccount(username, displayName);
      setIssued({ username: res.username, password: res.temp_password });
      setUsername('');
      setDisplayName('');
    });
  };

  const revoke = (a: AdminAccount) => {
    if (!window.confirm(`Thu hồi tài khoản ${a.username}? Người này bị đăng xuất ngay.`)) return;
    return act(() => api.revokeAccount(a.id).then(() => {}));
  };

  const reset = (a: AdminAccount) => {
    if (!window.confirm(`Đặt lại mật khẩu cho ${a.username}?`)) return;
    return act(async () => {
      const res = await api.resetAccountPassword(a.id);
      setIssued({ username: a.username, password: res.temp_password });
    });
  };

  return (
    <section aria-label="Tài khoản">
      <form class="admin-form" onSubmit={create}>
        <label>
          Tên đăng nhập
          <input
            value={username}
            autoComplete="off"
            onInput={(e) => setUsername(e.currentTarget.value)}
            required
          />
        </label>
        <label>
          Tên hiển thị
          <input
            value={displayName}
            onInput={(e) => setDisplayName(e.currentTarget.value)}
            required
          />
        </label>
        <button type="submit" class="primary" disabled={busy || !username || !displayName}>
          Cấp tài khoản
        </button>
      </form>
      {issued && (
        <p role="status" class="issued">
          Mật khẩu tạm của <strong>{issued.username}</strong>: <code>{issued.password}</code> — chỉ
          hiện lần này, hãy gửi riêng cho người dùng. Lần đăng nhập đầu sẽ phải đổi mật khẩu.
        </p>
      )}
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      {items === null && !error && <p class="muted">Đang tải…</p>}
      <ul class="admin-list">
        {items?.map((a) => (
          <li key={a.id} class="admin-row">
            <div>
              <strong>{a.display_name}</strong> <span class="muted">({a.username})</span>
              <p class="muted">
                {a.role === 'super_admin' ? 'Super admin' : 'Người dùng định danh'}
                {!a.active && ' · đã thu hồi'}
                {a.active && a.must_change_password && ' · chưa đổi mật khẩu tạm'}
              </p>
            </div>
            {a.role === 'identified' && a.active && (
              <div class="row">
                <button type="button" disabled={busy} onClick={() => reset(a)}>
                  Đặt lại mật khẩu
                </button>
                <button type="button" disabled={busy} onClick={() => revoke(a)}>
                  Thu hồi
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
