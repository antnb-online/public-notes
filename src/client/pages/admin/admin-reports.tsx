import { useEffect, useState } from 'preact/hooks';
import { ApiError, api, type ReportedNote } from '../../lib/api';
import { formatRelative } from '../../lib/relative-time';
import { AdminLayout } from './admin-layout';

export function AdminReports() {
  return (
    <AdminLayout>
      <ReportQueue />
    </AdminLayout>
  );
}

function ReportQueue() {
  const [items, setItems] = useState<ReportedNote[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.adminReports().then(
      (res) => setItems(res.notes),
      (err: ApiError) => setError(err.message),
    );
  }, []);

  async function decide(item: ReportedNote, restore: boolean) {
    if (!restore && !window.confirm('Xoá note này? Không khôi phục lại được.')) return;
    setError('');
    try {
      await api.decideReport(item.id, restore);
      setItems((list) => list!.filter((i) => i.id !== item.id));
    } catch (err) {
      setError((err as ApiError).message);
    }
  }

  return (
    <section aria-label="Note bị báo cáo">
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      {items === null && !error && <p class="muted">Đang tải…</p>}
      {items?.length === 0 && <p class="empty">Không có note nào bị báo cáo.</p>}
      <ul class="admin-list">
        {items?.map((item) => (
          <li key={item.id} class="admin-item">
            {item.image_url ? (
              <img src={item.image_url} alt="Ảnh đính kèm" loading="lazy" />
            ) : (
              <div />
            )}
            <div>
              <p class="muted">
                {item.author} · {formatRelative(item.created_at)} · {item.reports} báo cáo
                {item.pinned && ' · 📌 đang ghim (không tự ẩn)'}
              </p>
              {item.body && <p class="note-body">{item.body}</p>}
              <div class="row">
                <button type="button" class="primary" onClick={() => decide(item, true)}>
                  {item.pinned ? 'Bỏ qua báo cáo' : 'Khôi phục'}
                </button>
                <button type="button" onClick={() => decide(item, false)}>
                  Xoá
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
