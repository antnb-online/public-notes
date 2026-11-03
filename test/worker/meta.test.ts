import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { metaStats } from '../../src/worker/routes/meta';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

type Meta = { prompt: string | null; stats: { notes: number; contributors: number } };

async function getMeta(headers: Record<string, string>) {
  const res = await exports.default.fetch(`${ORIGIN}/api/meta`, { headers });
  expect(res.status).toBe(200);
  return (await res.json()) as Meta;
}

/** Đếm tay để so với API. */
async function countByHand() {
  const notes = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM notes
     WHERE status = 'visible' AND image_status != 'pending'`,
  ).first<number>('n');
  const devices = await env.DB.prepare(
    'SELECT device_id FROM notes UNION SELECT device_id FROM comments',
  ).all();
  return { notes: notes!, contributors: devices.results.length };
}

describe('GET /api/meta', () => {
  it('bộ đếm khớp với đếm tay: note ẩn/pending không tính, thiết bị chỉ bình luận có tính', async () => {
    const a = await deviceHeaders();
    const b = await deviceHeaders();
    const commenter = await deviceHeaders();
    const now = Date.now();
    const shown = await insertNote(a.deviceId);
    await insertNote(a.deviceId, { archived_at: now });
    await insertNote(b.deviceId, { status: 'hidden_by_reports' });
    await insertNote(b.deviceId, { image_key: 'k', image_status: 'pending' });
    await env.DB.prepare(
      `INSERT INTO comments (id, note_id, device_id, body, created_at) VALUES (?, ?, ?, 'hi', ?)`,
    )
      .bind(crypto.randomUUID(), shown, commenter.deviceId, now)
      .run();

    metaStats.clear();
    const { stats } = await getMeta(a.headers);
    expect(stats).toEqual(await countByHand());
    expect(stats.notes).toBeGreaterThanOrEqual(2);
    expect(stats.contributors).toBeGreaterThanOrEqual(3);
  });

  it('bộ đếm cache 5 phút trong isolate', async () => {
    const { deviceId, headers } = await deviceHeaders();
    metaStats.clear();
    const before = (await getMeta(headers)).stats;
    await insertNote(deviceId);
    expect((await getMeta(headers)).stats).toEqual(before);
    metaStats.clear();
    expect((await getMeta(headers)).stats.notes).toBe(before.notes + 1);
  });

  it('câu hỏi: câu có active_from ≤ now mới nhất; câu tương lai chưa hiện; không có → null', async () => {
    const { headers } = await deviceHeaders();
    await env.DB.prepare('DELETE FROM weekly_prompt').run();
    expect((await getMeta(headers)).prompt).toBeNull();

    const now = Date.now();
    const insert = (text: string, activeFrom: number) =>
      env.DB.prepare('INSERT INTO weekly_prompt (id, text, active_from) VALUES (?, ?, ?)')
        .bind(crypto.randomUUID(), text, activeFrom)
        .run();
    await insert('Tuần trước', now - 8 * 24 * 60 * 60 * 1000);
    await insert('Tuần này', now - 60_000);
    await insert('Tuần sau', now + 24 * 60 * 60 * 1000);
    expect((await getMeta(headers)).prompt).toBe('Tuần này');
  });

  it('cần qua cổng', async () => {
    const res = await exports.default.fetch(`${ORIGIN}/api/meta`);
    expect(res.status).toBe(401);
  });
});
