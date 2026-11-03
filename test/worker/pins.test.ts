import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ViewNote } from '../../src/shared/types';
import { vnDate, vnEndOfDay } from '../../src/shared/vn-date';
import { jobs } from '../../src/worker/cron';
import { unpinExpired } from '../../src/worker/cron/unpin';
import { createAccount, login, postJson } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

type Headers = Record<string, string>;

const DAY = 24 * 60 * 60 * 1000;

async function namedHeaders() {
  const { headers, deviceId } = await deviceHeaders();
  const acc = await createAccount();
  return { headers: await login(headers, acc.username, acc.password), deviceId, acc };
}

const pin = (headers: Headers, pin_until: unknown, as_identity = true) =>
  postJson('/notes', headers, { body: 'Thông báo', as_identity, pin_until });

const wall = async (headers: Headers) =>
  (await (await exports.default.fetch(`${ORIGIN}/api/wall`, { headers })).json()) as {
    pinned: ViewNote[];
    notes: ViewNote[];
  };

// Mỗi test bắt đầu khi chưa có ghim nào còn hạn (D1 dùng chung trong file).
beforeEach(async () => {
  await env.DB.prepare('UPDATE notes SET pinned_until = NULL').run();
});
afterEach(() => vi.useRealTimers());

describe('ngày giờ VN', () => {
  it('vnDate theo UTC+7; vnEndOfDay = 00:00 VN hôm sau; ngày sai → null', () => {
    // 2026-11-03 17:30 UTC = 2026-11-04 00:30 giờ VN
    const t = Date.UTC(2026, 10, 3, 17, 30);
    expect(vnDate(t)).toBe('2026-11-04');
    expect(vnDate(t, 30)).toBe('2026-12-04');
    expect(vnEndOfDay('2026-11-04')).toBe(Date.UTC(2026, 10, 4, 17, 0));
    for (const bad of ['2026-02-30', '2026-1-4', 'hôm nay', '']) expect(vnEndOfDay(bad)).toBeNull();
  });
});

describe('ghim thông báo', () => {
  it('đăng với tên kèm hạn → ghim tới hết ngày đó, lên đầu tường', async () => {
    const { headers } = await namedHeaders();
    const date = vnDate(Date.now(), 7);
    const res = await pin(headers, date);
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const row = await env.DB.prepare('SELECT pinned_until FROM notes WHERE id = ?')
      .bind(id)
      .first<number>('pinned_until');
    expect(row).toBe(vnEndOfDay(date));
    const viewer = await deviceHeaders();
    const page = await wall(viewer.headers);
    expect(page.pinned.map((n) => n.id)).toContain(id);
    expect(page.notes.map((n) => n.id)).not.toContain(id);
  });

  it('ẩn danh hoặc chưa đăng nhập thì không ghim được', async () => {
    const { headers } = await namedHeaders();
    const anon = await deviceHeaders();
    const date = vnDate(Date.now(), 1);
    for (const res of [await pin(headers, date, false), await pin(anon.headers, date)]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: { code: 'pin_not_allowed' } });
    }
  });

  it('hạn: hôm nay và +30 ngày được; hôm qua, +31 ngày, sai dạng → 400', async () => {
    const { headers } = await namedHeaders();
    const now = Date.now();
    for (const bad of [vnDate(now, -1), vnDate(now, 31), '31/12/2026', 5]) {
      const res = await pin(headers, bad);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: 'invalid_pin' } });
    }
    expect((await pin(headers, vnDate(now))).status).toBe(201);
    expect((await pin(headers, vnDate(now, 30))).status).toBe(201);
  });

  it('ghim thứ 4 còn hạn → 409; ghim hết hạn hoặc note bị ẩn không tính', async () => {
    const { headers, deviceId } = await namedHeaders();
    await insertNote(deviceId, { pinned_until: Date.now() - 1000 });
    await insertNote(deviceId, { pinned_until: Date.now() + DAY, status: 'hidden_by_admin' });
    const date = vnDate(Date.now(), 3);
    for (let i = 0; i < 3; i++) expect((await pin(headers, date)).status).toBe(201);
    const fourth = await pin(headers, date);
    expect(fourth.status).toBe(409);
    expect(await fourth.json()).toEqual({
      error: { code: 'pin_limit', message: 'Đã đủ 3 thông báo ghim' },
    });
    // Không ghim thì vẫn đăng được
    expect((await postJson('/notes', headers, { body: 'x', as_identity: true })).status).toBe(201);
  });

  it('cron: hết hạn → gỡ ghim, vào lưu trữ, rời đầu tường', async () => {
    const { headers, deviceId } = await namedHeaders();
    const now = Date.now();
    const expired = await insertNote(deviceId, { pinned_until: now - 1000 });
    const active = await insertNote(deviceId, { pinned_until: now + DAY });

    expect(await unpinExpired(env.DB, now)).toBeGreaterThanOrEqual(1);
    const row = (id: string) =>
      env.DB.prepare('SELECT pinned_until, archived_at FROM notes WHERE id = ?')
        .bind(id)
        .first<{ pinned_until: number | null; archived_at: number | null }>();
    expect(await row(expired)).toEqual({ pinned_until: null, archived_at: now });
    expect(await row(active)).toEqual({ pinned_until: now + DAY, archived_at: null });

    const page = await wall(headers);
    expect(page.pinned.map((n) => n.id)).toEqual([active]);
    expect(page.notes.map((n) => n.id)).not.toContain(expired);
    expect(jobs.map((j) => j.name).slice(0, 2)).toEqual(['gỡ ghim hết hạn', 'lưu trữ note cũ']);
  });
});
