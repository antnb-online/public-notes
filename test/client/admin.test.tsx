import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { LocationProvider } from 'preact-iso';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminAccounts } from '../../src/client/pages/admin/admin-accounts';
import { AdminHome } from '../../src/client/pages/admin/admin-home';
import { AdminImages } from '../../src/client/pages/admin/admin-images';
import { AdminReports } from '../../src/client/pages/admin/admin-reports';
import { AdminWords } from '../../src/client/pages/admin/admin-words';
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
    expect((await screen.findByText(/Ảnh chờ duyệt:/)).textContent).toBe('Ảnh chờ duyệt: 2');
    expect(screen.getByRole('link', { name: 'Quản trị' })).toBeTruthy();
  });
});

describe('AdminImages', () => {
  it('duyệt bỏ mục khỏi hàng đợi; từ chối hỏi xác nhận trước', async () => {
    const image = (key: string) => ({
      key,
      note_id: `n-${key}`,
      body: `chữ ${key}`,
      created_at: Date.now(),
      author: 'Cáo Vàng',
      url: `/api/images/${key}`,
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/me') return json(200, me('super_admin'));
      if (url === '/api/admin/images') return json(200, { images: [image('a'), image('b')] });
      return json(200, { ok: true });
    });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <LocationProvider>
        <AdminImages />
      </LocationProvider>,
    );
    await screen.findByText('chữ a');
    fireEvent.click(screen.getAllByRole('button', { name: 'Duyệt' })[0]!);
    await waitFor(() => expect(screen.queryByText('chữ a')).toBeNull());
    expect(fetchSpy).toHaveBeenCalledWith('/api/admin/images/a/approve', { method: 'POST' });

    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    expect(screen.getByText('chữ b')).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/admin/images/b/reject', expect.anything());
  });
});

describe('AdminReports', () => {
  it('ghim hiện "Bỏ qua báo cáo"; khôi phục bỏ mục khỏi hàng đợi; xoá hỏi xác nhận', async () => {
    const reported = (id: string, pinned: boolean) => ({
      id,
      body: `chữ ${id}`,
      created_at: Date.now(),
      author: 'Cáo Vàng',
      pinned,
      reports: 3,
      image_url: null,
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/me') return json(200, me('super_admin'));
      if (url === '/api/admin/reports') {
        return json(200, { notes: [reported('a', false), reported('b', true)] });
      }
      return json(200, { ok: true });
    });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <LocationProvider>
        <AdminReports />
      </LocationProvider>,
    );
    await screen.findByText('chữ a');
    expect(screen.getByRole('button', { name: 'Bỏ qua báo cáo' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục' }));
    await waitFor(() => expect(screen.queryByText('chữ a')).toBeNull());
    expect(fetchSpy).toHaveBeenCalledWith('/api/admin/reports/a/restore', { method: 'POST' });

    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }));
    expect(screen.getByText('chữ b')).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/admin/reports/b/delete', expect.anything());
  });
});

describe('AdminAccounts', () => {
  it('cấp tài khoản hiện mật khẩu tạm một lần; super admin không có nút thu hồi', async () => {
    const account = (id: string, role: 'identified' | 'super_admin') => ({
      id,
      username: id,
      display_name: `Tên ${id}`,
      role,
      active: true,
      must_change_password: false,
      created_at: 1,
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/me') return json(200, me('super_admin'));
      if (url === '/api/admin/accounts' && init?.method === 'POST') {
        return json(201, { id: 'moi', username: 'moi', temp_password: 'TamThoi123456789' });
      }
      return json(200, { accounts: [account('sep', 'super_admin'), account('lan', 'identified')] });
    });
    render(
      <LocationProvider>
        <AdminAccounts />
      </LocationProvider>,
    );
    await screen.findByText('Tên lan');
    expect(screen.getAllByRole('button', { name: 'Thu hồi' })).toHaveLength(1);

    fireEvent.input(screen.getByLabelText('Tên đăng nhập'), { target: { value: 'moi' } });
    fireEvent.input(screen.getByLabelText('Tên hiển thị'), { target: { value: 'Người mới' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cấp tài khoản' }));
    expect((await screen.findByRole('status')).textContent).toContain('TamThoi123456789');
    const sent = fetchSpy.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(sent[1]!.body))).toEqual({
      username: 'moi',
      display_name: 'Người mới',
    });
  });
});

describe('AdminWords', () => {
  it('dán danh sách → gửi nguyên văn, báo số từ thêm/bỏ qua và nạp lại danh sách', async () => {
    let words = ['chó má'];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/me') return json(200, me('super_admin'));
      if (url === '/api/admin/prompt') return json(200, { prompts: [] });
      if (url === '/api/admin/words' && init?.method === 'POST') {
        words = [...words, 'khốn nạn'];
        return json(200, { added: 1, skipped: 1 });
      }
      return json(200, { words });
    });
    render(
      <LocationProvider>
        <AdminWords />
      </LocationProvider>,
    );
    await screen.findByText('1 từ trong danh sách.');
    expect(screen.getByText('Chưa đặt câu hỏi nào.')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Danh sách từ cấm cần thêm'), {
      target: { value: 'khốn nạn\nchó má' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm từ' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      'Đã thêm 1 từ, bỏ qua 1 từ đã có.',
    );
    await screen.findByText('2 từ trong danh sách.');
    const sent = fetchSpy.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(sent[1]!.body))).toEqual({ text: 'khốn nạn\nchó má' });
  });
});
