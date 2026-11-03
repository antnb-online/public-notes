import { useEffect, useState } from 'preact/hooks';
import { ApiError, api, type AdminSummary } from '../../lib/api';
import { AdminLayout } from './admin-layout';

export function AdminHome() {
  return (
    <AdminLayout>
      <Summary />
    </AdminLayout>
  );
}

function Summary() {
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.adminSummary().then(setSummary, (err: ApiError) => setError(err.message));
  }, []);

  if (error) {
    return (
      <p role="alert" class="error">
        {error}
      </p>
    );
  }
  if (!summary) return <p class="muted">Đang tải…</p>;
  return (
    <ul class="admin-summary">
      <li>
        Ảnh chờ duyệt: <strong>{summary.pending_images}</strong>
      </li>
      <li>
        Note bị báo cáo chờ xử lý: <strong>{summary.reported_notes}</strong>
      </li>
    </ul>
  );
}
