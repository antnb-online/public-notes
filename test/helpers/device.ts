import { exports } from 'cloudflare:workers';
import { ORIGIN, gateHeaders } from './gate';

/** Qua cổng và nhận một thiết bị mới; trả header dùng chung cho request đọc và ghi. */
export async function deviceHeaders() {
  const gate = await gateHeaders();
  const res = await exports.default.fetch(`${ORIGIN}/api/me`, { headers: gate });
  const did = res.headers
    .getSetCookie()
    .find((c) => c.startsWith('did='))
    ?.split(';')[0];
  if (!did) throw new Error('Không nhận được cookie did');
  return {
    deviceId: did.slice('did='.length),
    headers: { Cookie: `${gate.Cookie}; ${did}`, Origin: ORIGIN },
  };
}
