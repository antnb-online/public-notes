import { cleanup, render, screen } from '@testing-library/preact';
import { LocationProvider } from 'preact-iso';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminHome } from '../../src/client/pages/admin/admin-home';
import type { Me } from '../../src/shared/types';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const me = (role: 'identified' | 'super_admin' | null): Me => ({
  nickname: 'Mèo Xanh',
  avatar_color: '#2b6cb0',
  account: role && { display_name: 'Chị Lan', role, must_change_password: false },
});

function mockApi(role: 'identified' | 'super_admin' | null) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url === '/api/me') return json(200, me(role));
    return json(200, { pending_images: 2, reported_notes: 1 });
  });
}

const renderAdmin = () =>
  render(
    <LocationProvider>
      <AdminHome />
    </LocationProvider>,
  );

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AdminHome', () => {
  it('không phải super admin → báo không có quyền, không gọi API admin', async () => {
    for (const role of [null, 'identified'] as const) {
      const fetchSpy = mockApi(role);
      renderAdmin();
      expect(await screen.findByText(/chỉ dành cho super admin/)).toBeTruthy();
      expect(fetchSpy).not.toHaveBeenCalledWith('/api/admin/summary', expect.anything());
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it('super admin thấy tổng quan', async () => {
    mockApi('super_admin');
    renderAdmin();
    expect((await screen.findByText(/Ảnh chờ duyệt/)).textContent).toBe('Ảnh chờ duyệt: 2');
    expect(screen.getByRole('link', { name: 'Quản trị' })).toBeTruthy();
  });
});
