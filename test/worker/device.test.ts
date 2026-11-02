import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { AVATAR_COLORS, NICKNAME_WORDS } from '../../src/worker/lib/nickname-data';
import { avatarColor, createDevice } from '../../src/worker/lib/nickname';
import { ORIGIN, gateHeaders, postGate } from '../helpers/gate';

type Me = { nickname: string; avatar_color: string; account: null };

async function getMe(headers: Record<string, string>) {
  const res = await exports.default.fetch(`${ORIGIN}/api/me`, { headers });
  return { res, me: (await res.json()) as Me };
}

/** Cookie `did` trong Set-Cookie (dạng `did=...`), nếu có. */
const didCookie = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith('did='))
    ?.split(';')[0];

describe('dữ liệu biệt danh', () => {
  it('đủ ≥ 40 con vật × ≥ 20 tính từ, không trùng', () => {
    expect(NICKNAME_WORDS.animals.length).toBeGreaterThanOrEqual(40);
    expect(NICKNAME_WORDS.adjectives.length).toBeGreaterThanOrEqual(20);
    expect(new Set(NICKNAME_WORDS.animals).size).toBe(NICKNAME_WORDS.animals.length);
    expect(new Set(NICKNAME_WORDS.adjectives).size).toBe(NICKNAME_WORDS.adjectives.length);
  });

  it('màu avatar ổn định theo biệt danh và nằm trong bảng màu', () => {
    expect(avatarColor('Mèo Xanh')).toBe(avatarColor('Mèo Xanh'));
    expect(AVATAR_COLORS).toContain(avatarColor('Mèo Xanh'));
    expect(AVATAR_COLORS).toContain(avatarColor('Cáo Lém Lỉnh 2'));
  });
});

describe('createDevice', () => {
  it('hết tổ hợp → thêm hậu tố số tăng dần', async () => {
    const words = { animals: ['Kỳ Lân'], adjectives: ['Thử Nghiệm'] };
    const names = [];
    for (let i = 0; i < 3; i++) names.push((await createDevice(env.DB, words)).nickname);
    expect(names).toEqual(['Kỳ Lân Thử Nghiệm', 'Kỳ Lân Thử Nghiệm 2', 'Kỳ Lân Thử Nghiệm 3']);
  });

  it('nhiều thiết bị với ít tổ hợp → không biệt danh nào trùng', async () => {
    const words = { animals: ['Phượng', 'Rồng'], adjectives: ['Ít', 'Tổ Hợp'] };
    const devices = [];
    for (let i = 0; i < 20; i++) devices.push(await createDevice(env.DB, words));
    expect(new Set(devices.map((d) => d.nickname)).size).toBe(20);
    expect(new Set(devices.map((d) => d.id)).size).toBe(20);
  });

  it('lưu màu avatar suy ra từ biệt danh', async () => {
    const device = await createDevice(env.DB);
    const row = await env.DB.prepare('SELECT nickname, avatar_color FROM devices WHERE id = ?')
      .bind(device.id)
      .first<{ nickname: string; avatar_color: string }>();
    expect(row).toEqual({ nickname: device.nickname, avatar_color: avatarColor(device.nickname) });
  });
});

describe('GET /api/me và cookie did', () => {
  it('lần đầu → tạo thiết bị, cookie did an toàn hạn 1 năm', async () => {
    const { res, me } = await getMe(await gateHeaders());
    expect(res.status).toBe(200);
    expect(me.nickname).toBeTruthy();
    expect(me.avatar_color).toBe(avatarColor(me.nickname));
    expect(me.account).toBeNull();
    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('did=')) ?? '';
    expect(setCookie).toMatch(/^did=[0-9a-f-]{36};/);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Max-Age=31536000');
    expect(setCookie).toContain('Path=/');
  });

  it('cùng cookie → cùng biệt danh, không đặt lại cookie', async () => {
    const gate = await gateHeaders();
    const first = await getMe(gate);
    const did = didCookie(first.res)!;
    const again = await getMe({ Cookie: `${gate.Cookie}; ${did}` });
    expect(again.me.nickname).toBe(first.me.nickname);
    expect(didCookie(again.res)).toBeUndefined();
  });

  it('cookie lạ hoặc bị xoá → thiết bị và biệt danh mới', async () => {
    const gate = await gateHeaders();
    const first = await getMe(gate);
    const stranger = await getMe({ Cookie: `${gate.Cookie}; did=khong-co-trong-db` });
    expect(didCookie(stranger.res)).toBeDefined();
    expect(didCookie(stranger.res)).not.toBe('did=khong-co-trong-db');
    expect(stranger.me.nickname).not.toBe(first.me.nickname);
    const cleared = await getMe(gate);
    expect(didCookie(cleared.res)).not.toBe(didCookie(first.res));
    expect(cleared.me.nickname).not.toBe(first.me.nickname);
  });

  it('chưa qua cổng hoặc nhập sai mật khẩu → không tạo thiết bị', async () => {
    const before = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices').first<number>('n');
    const denied = await exports.default.fetch(`${ORIGIN}/api/me`);
    expect(denied.status).toBe(401);
    expect(didCookie(denied)).toBeUndefined();
    const wrong = await postGate('sai roi');
    expect(didCookie(wrong)).toBeUndefined();
    const after = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices').first<number>('n');
    expect(after).toBe(before);
  });

  it('không trả device_id trong body', async () => {
    const { res, me } = await getMe(await gateHeaders());
    const did = didCookie(res)!.slice('did='.length);
    expect(JSON.stringify(me)).not.toContain(did);
    expect(Object.keys(me).sort()).toEqual(['account', 'avatar_color', 'nickname']);
  });
});
