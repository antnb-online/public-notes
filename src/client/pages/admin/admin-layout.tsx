import type { ComponentChildren } from 'preact';
import { useLocation } from 'preact-iso';
import { useEffect, useState } from 'preact/hooks';
import type { Me } from '../../../shared/types';
import { Page, Topbar } from '../../components/layout';
import { ApiError, api } from '../../lib/api';

const TABS = [
  { href: '/admin', label: 'Tổng quan' },
  { href: '/admin/anh', label: 'Ảnh chờ duyệt' },
  { href: '/admin/bao-cao', label: 'Note bị báo cáo' },
  { href: '/admin/tai-khoan', label: 'Tài khoản' },
  { href: '/admin/tu-cam', label: 'Từ cấm & câu hỏi tuần' },
];

/** Khung trang quản trị: chỉ super admin (server cũng chặn mọi /api/admin/*). */
export function AdminLayout({ children }: { children: ComponentChildren }) {
  const { path } = useLocation();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.me().then(setMe, (err: ApiError) => setError(err.message));
  }, []);

  if (error) {
    return (
      <Page>
        <p role="alert" class="error center">
          {error}
        </p>
      </Page>
    );
  }
  if (!me) return null;
  if (me.account?.role !== 'super_admin') {
    return (
      <Page>
        <Topbar me={me} />
        <p class="empty">
          Trang này chỉ dành cho super admin. <a href="/dang-nhap">Đăng nhập</a> hoặc{' '}
          <a href="/">về tường</a>.
        </p>
      </Page>
    );
  }
  return (
    <Page>
      <Topbar me={me} />
      <nav class="admin-tabs" aria-label="Quản trị">
        {TABS.map((tab) => (
          <a key={tab.href} href={tab.href} aria-current={path === tab.href ? 'page' : undefined}>
            {tab.label}
          </a>
        ))}
      </nav>
      {children}
    </Page>
  );
}
