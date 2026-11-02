import { exports } from 'cloudflare:workers';

// Khớp TEST_PASSWORD trong config/vitest.config.ts.
export const TEST_PASSWORD = 'mat khau test';
export const ORIGIN = 'https://example.com';

let ipCounter = 0;
/** Mỗi lần gọi một IP khác để test không đụng giới hạn 5 lần/phút. */
export const freshIp = () => `10.0.0.${++ipCounter}`;

export function postGate(password: unknown, headers: Record<string, string> = {}) {
  return exports.default.fetch(`${ORIGIN}/api/gate`, {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'application/json',
      'CF-Connecting-IP': freshIp(),
      ...headers,
    },
    body: JSON.stringify({ password }),
  });
}

/** Đăng nhập cổng, trả header Cookie dùng cho các test route khác. */
export async function gateHeaders(): Promise<Record<string, string>> {
  const res = await postGate(TEST_PASSWORD);
  const cookie = res.headers.get('Set-Cookie')?.split(';')[0];
  if (res.status !== 204 || !cookie) throw new Error(`Không vào được cổng: ${res.status}`);
  return { Cookie: cookie };
}
