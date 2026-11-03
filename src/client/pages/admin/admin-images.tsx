import { useEffect, useState } from 'preact/hooks';
import { ApiError, api, type PendingImage } from '../../lib/api';
import { formatRelative } from '../../lib/relative-time';
import { AdminLayout } from './admin-layout';

export function AdminImages() {
  return (
    <AdminLayout>
      <ImageQueue />
    </AdminLayout>
  );
}

function ImageQueue() {
  const [items, setItems] = useState<PendingImage[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.adminImages().then(
      (res) => setItems(res.images),
      (err: ApiError) => setError(err.message),
    );
  }, []);

  async function decide(item: PendingImage, approve: boolean) {
    if (!approve && !window.confirm('Từ chối và xoá ảnh này?')) return;
    setError('');
    try {
      await api.decideImage(item.key, approve);
      setItems((list) => list!.filter((i) => i.key !== item.key));
    } catch (err) {
      setError((err as ApiError).message);
    }
  }

  return (
    <section aria-label="Ảnh chờ duyệt">
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      {items === null && !error && <p class="muted">Đang tải…</p>}
      {items?.length === 0 && <p class="empty">Không có ảnh nào chờ duyệt.</p>}
      <ul class="admin-list">
        {items?.map((item) => (
          <li key={item.key} class="admin-item">
            <img src={item.url} alt="Ảnh chờ duyệt" loading="lazy" />
            <div>
              <p class="muted">
                {item.author} · {formatRelative(item.created_at)}
              </p>
              {item.body ? <p class="note-body">{item.body}</p> : <p class="muted">(chỉ có ảnh)</p>}
              <div class="row">
                <button type="button" class="primary" onClick={() => decide(item, true)}>
                  Duyệt
                </button>
                <button type="button" onClick={() => decide(item, false)}>
                  Từ chối
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
