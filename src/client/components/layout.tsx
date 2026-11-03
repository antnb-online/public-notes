import type { ComponentChildren } from 'preact';
import { useLocation } from 'preact-iso';
import type { Me } from '../../shared/types';
import { APP_NAME } from '../config';
import { api } from '../lib/api';
import type { PagedNotes } from '../lib/use-paged-notes';
import { Byline } from './byline';

const LINKS = [
  { href: '/', label: 'Tường' },
  { href: '/luu-tru', label: 'Lưu trữ' },
];

export function Topbar({ me }: { me?: Me | null }) {
  const { path } = useLocation();
  return (
    <header class="topbar">
      <h1>{APP_NAME}</h1>
      <nav aria-label="Trang">
        {LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            aria-current={path === link.href ? 'page' : undefined}
          >
            {link.label}
          </a>
        ))}
      </nav>
      {me && (
        <p class="whoami">
          Bạn là <Byline nickname={me.nickname} avatarColor={me.avatar_color} author={null} />
          {me.account ? (
            <>
              {' '}
              · <strong>{me.account.display_name}</strong>{' '}
              {me.account.role === 'super_admin' && <a href="/admin">Quản trị</a>}{' '}
              <a href="/doi-mat-khau">Đổi mật khẩu</a>{' '}
              <button type="button" class="link" onClick={logout}>
                Đăng xuất
              </button>
            </>
          ) : (
            <>
              {' '}
              · <a href="/dang-nhap">Đăng nhập</a>
            </>
          )}
        </p>
      )}
    </header>
  );
}

async function logout() {
  await api.logout().catch(() => {});
  // Nạp lại để mọi trạng thái tài khoản trên trang được xoá sạch.
  window.location.assign('/');
}

/** Đáy danh sách: điểm mốc cuộn vô hạn, trạng thái đang tải, lỗi kèm nút thử lại. */
export function PagedFooter({ paging }: { paging: PagedNotes }) {
  return (
    <>
      <div ref={paging.sentinel} />
      {paging.loading && <p class="muted center">Đang tải…</p>}
      {paging.error && (
        <p role="alert" class="error center">
          {paging.error}{' '}
          <button type="button" onClick={() => void paging.loadMore()}>
            Thử lại
          </button>
        </p>
      )}
    </>
  );
}

export function Page({ children }: { children: ComponentChildren }) {
  return <div class="page">{children}</div>;
}
