import { toBase64Url } from '../../shared/password';

/** Token phiên ngẫu nhiên 32 byte (base64url): chỉ nằm trong cookie, D1 lưu SHA-256 của nó. */
export const newToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toBase64Url(new Uint8Array(digest));
}

/** Mật khẩu tạm 16 ký tự (12 byte ngẫu nhiên) khi cấp hoặc đặt lại tài khoản. */
export const tempPassword = () => toBase64Url(crypto.getRandomValues(new Uint8Array(12)));
