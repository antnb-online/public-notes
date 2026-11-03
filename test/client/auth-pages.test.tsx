import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { LocationProvider } from 'preact-iso';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '../../src/client/pages/login-page';
import { PasswordPage } from '../../src/client/pages/password-page';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const fill = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

describe('LoginPage', () => {
  it('sai → hiện lỗi server; đúng mà phải đổi mật khẩu → sang /doi-mat-khau', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        json(401, {
          error: { code: 'wrong_credentials', message: 'Sai tên đăng nhập hoặc mật khẩu' },
        }),
      )
      .mockResolvedValueOnce(
        json(200, { display_name: 'Chị Lan', role: 'identified', must_change_password: true }),
      );
    history.replaceState(null, '', '/dang-nhap');
    render(
      <LocationProvider>
        <LoginPage />
      </LocationProvider>,
    );
    fill('Tên đăng nhập', 'lan');
    fill('Mật khẩu', 'sai');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Sai tên đăng nhập hoặc mật khẩu');

    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    await waitFor(() => expect(location.pathname).toBe('/doi-mat-khau'));
  });
});

describe('PasswordPage', () => {
  it('mật khẩu ngắn hoặc nhập lại không khớp thì không gửi', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <LocationProvider>
        <PasswordPage />
      </LocationProvider>,
    );
    fill('Mật khẩu hiện tại', 'tam-thoi-123');
    fill('Mật khẩu mới (ít nhất 10 ký tự)', 'ngan');
    fill('Nhập lại mật khẩu mới', 'ngan');
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    expect(screen.getByRole('alert').textContent).toBe('Mật khẩu mới cần ít nhất 10 ký tự');

    fill('Mật khẩu mới (ít nhất 10 ký tự)', 'mat khau moi dai');
    fill('Nhập lại mật khẩu mới', 'mat khau moi dai!');
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    expect(screen.getByRole('alert').textContent).toBe('Hai lần nhập mật khẩu mới chưa khớp');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
