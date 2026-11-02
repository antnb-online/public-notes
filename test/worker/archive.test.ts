import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { jobs } from '../../src/worker/cron';
import { archiveOldNotes } from '../../src/worker/cron/archive';
import type { ViewNote } from '../../src/shared/types';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

type Headers = Record<string, string>;
type Page = { notes: ViewNote[]; next_cursor: string | null };

const DAY = 24 * 60 * 60 * 1000;

async function getPage(path: 'wall' | 'archive', headers: Headers, cursor?: string | null) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  const res = await exports.default.fetch(`${ORIGIN}/api/${path}${query}`, { headers });
  expect(res.status).toBe(200);
  return (await res.json()) as Page;
}

/** Mọi id note qua tất cả các trang. */
async function allIds(path: 'wall' | 'archive', headers: Headers) {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const page: Page = await getPage(path, headers, cursor);
    ids.push(...page.notes.map((n) => n.id));
    cursor = page.next_cursor;
  } while (cursor);
  return ids;
}

const archivedAt = (id: string) =>
  env.DB.prepare('SELECT archived_at FROM notes WHERE id = ?')
    .bind(id)
    .first<number | null>('archived_at');

describe('cron lưu trữ', () => {
  it('đánh dấu note thường quá 14 ngày; note mới, note đang ghim giữ nguyên', async () => {
    const { deviceId } = await deviceHeaders();
    const now = Date.now();
    const old = await insertNote(deviceId, { created_at: now - 15 * DAY });
    const fresh = await insertNote(deviceId, { created_at: now - 13 * DAY });
    const pinned = await insertNote(deviceId, {
      created_at: now - 20 * DAY,
      pinned_until: now + DAY,
    });
    const pinExpired = await insertNote(deviceId, {
      created_at: now - 20 * DAY,
      pinned_until: now - DAY,
    });
    const already = await insertNote(deviceId, { created_at: now - 30 * DAY, archived_at: 123 });

    expect(await archiveOldNotes(env.DB, now)).toBeGreaterThanOrEqual(2);
    expect(await archivedAt(old)).toBe(now);
    expect(await archivedAt(pinExpired)).toBe(now);
    expect(await archivedAt(fresh)).toBeNull();
    expect(await archivedAt(pinned)).toBeNull();
    expect(await archivedAt(already)).toBe(123);
  });

  it('job đã đăng ký trong cron', () => {
    expect(jobs.map((j) => j.name)).toContain('lưu trữ note cũ');
  });
});

describe('GET /api/archive', () => {
  it('note 15 ngày rời tường ngay (kể cả khi cron chưa chạy) và có trong Lưu trữ', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const old = await insertNote(deviceId, { created_at: Date.now() - 15 * DAY });
    const fresh = await insertNote(deviceId);

    expect(await allIds('wall', headers)).not.toContain(old);
    expect(await allIds('archive', headers)).toContain(old);
    expect(await allIds('archive', headers)).not.toContain(fresh);

    await archiveOldNotes(env.DB);
    expect(await allIds('wall', headers)).not.toContain(old);
    expect(await allIds('archive', headers)).toContain(old);
  });

  it('mới nhất trước, phân trang 30 không trùng/sót', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const base = Date.now() - 400 * DAY; // cũ hơn mọi note lưu trữ khác trong file
    const expected: string[] = [];
    for (let i = 0; i < 35; i++) {
      expected.unshift(await insertNote(deviceId, { created_at: base + i, archived_at: base + i }));
    }
    const first = await getPage('archive', headers);
    expect(first.notes).toHaveLength(30);
    const ids = await allIds('archive', headers);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => expected.includes(id))).toEqual(expected);
  });

  it('áp quy tắc hiển thị: pending của người khác và note bị ẩn không có', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const old = Date.now() - 20 * DAY;
    const pending = await insertNote(owner.deviceId, {
      created_at: old,
      image_key: 'k',
      image_status: 'pending',
    });
    const hidden = await insertNote(owner.deviceId, { created_at: old, status: 'hidden_by_admin' });
    const others = await allIds('archive', other.headers);
    expect(others).not.toContain(pending);
    expect(others).not.toContain(hidden);
    expect(await allIds('archive', owner.headers)).toContain(pending);
  });

  it('note quá 14 ngày (chưa qua cron) không nhận tim/bình luận', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId, { created_at: Date.now() - 15 * DAY });
    const heart = await exports.default.fetch(`${ORIGIN}/api/notes/${id}/reactions`, {
      method: 'POST',
      headers,
    });
    expect(heart.status).toBe(409);
    const comment = await exports.default.fetch(`${ORIGIN}/api/notes/${id}/comments`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'x' }),
    });
    expect(comment.status).toBe(409);
  });

  it('note đang ghim dù cũ vẫn ở tường, nhận tim được', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const id = await insertNote(deviceId, {
      created_at: Date.now() - 20 * DAY,
      pinned_until: Date.now() + DAY,
    });
    expect(await allIds('archive', headers)).not.toContain(id);
    const res = await exports.default.fetch(`${ORIGIN}/api/notes/${id}/reactions`, {
      method: 'POST',
      headers,
    });
    expect(res.status).toBe(200);
  });

  it('cursor hỏng → 400', async () => {
    const { headers } = await deviceHeaders();
    const res = await exports.default.fetch(`${ORIGIN}/api/archive?cursor=hong`, { headers });
    expect(res.status).toBe(400);
  });
});
