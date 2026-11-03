import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertAccount, insertNote } from '../helpers/notes';

const report = (id: string, headers: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}/api/notes/${id}/reports`, { method: 'POST', headers });

const status = (id: string) =>
  env.DB.prepare('SELECT status FROM notes WHERE id = ?').bind(id).first<string>('status');

const reportRows = (id: string) =>
  env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE note_id = ?').bind(id).first<number>('n');

async function devices(n: number) {
  return Promise.all(Array.from({ length: n }, () => deviceHeaders()));
}

describe('báo cáo note', () => {
  it('3 thiết bị khác nhau → note tự ẩn', async () => {
    const owner = await deviceHeaders();
    const [a, b, c] = await devices(3);
    const id = await insertNote(owner.deviceId);

    for (const d of [a, b]) {
      const res = await report(id, d.headers);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ reported: true });
    }
    expect(await status(id)).toBe('visible');
    expect((await report(id, c.headers)).status).toBe(200);
    expect(await status(id)).toBe('hidden_by_reports');
    // Đã ẩn → báo cáo tiếp nhận 404 như note không còn
    expect((await report(id, owner.headers)).status).toBe(404);
  });

  it('cùng thiết bị báo cáo nhiều lần chỉ tính 1', async () => {
    const owner = await deviceHeaders();
    const [a, b] = await devices(2);
    const id = await insertNote(owner.deviceId);

    for (let i = 0; i < 3; i++) expect((await report(id, a.headers)).status).toBe(200);
    expect(await reportRows(id)).toBe(1);
    await report(id, b.headers);
    expect(await reportRows(id)).toBe(2);
    expect(await status(id)).toBe('visible');
  });

  it('thông báo ghim của người định danh không tự ẩn, báo cáo vẫn được ghi', async () => {
    const owner = await deviceHeaders();
    const account = await insertAccount('Phòng nhân sự');
    const id = await insertNote(owner.deviceId, {
      author_account_id: account,
      pinned_until: Date.now() + 86_400_000,
    });
    for (const d of await devices(3)) expect((await report(id, d.headers)).status).toBe(200);
    expect(await reportRows(id)).toBe(3);
    expect(await status(id)).toBe('visible');
  });

  it('note định danh không ghim, hoặc ghim đã hết hạn → vẫn tự ẩn', async () => {
    const owner = await deviceHeaders();
    const account = await insertAccount('Phòng nhân sự');
    const named = await insertNote(owner.deviceId, {
      author_account_id: account,
    });
    const expired = await insertNote(owner.deviceId, {
      author_account_id: account,
      pinned_until: Date.now() - 1000,
    });
    for (const d of await devices(3)) {
      await report(named, d.headers);
      await report(expired, d.headers);
    }
    expect(await status(named)).toBe('hidden_by_reports');
    expect(await status(expired)).toBe('hidden_by_reports');
  });

  it('báo cáo đã xử lý (khôi phục) không làm ẩn lại; báo lại sau khôi phục thì được tính', async () => {
    const owner = await deviceHeaders();
    const [a, b, c] = await devices(3);
    const id = await insertNote(owner.deviceId);
    for (const d of [a, b, c]) await report(id, d.headers);
    // Giả lập admin khôi phục (T26)
    await env.DB.batch([
      env.DB.prepare("UPDATE notes SET status = 'visible' WHERE id = ?").bind(id),
      env.DB.prepare('UPDATE reports SET resolved_at = ? WHERE note_id = ?').bind(Date.now(), id),
    ]);

    const [d] = await devices(1);
    await report(id, d.headers);
    expect(await status(id)).toBe('visible');
    await report(id, a.headers);
    expect(await status(id)).toBe('visible');
    await report(id, b.headers);
    expect(await status(id)).toBe('hidden_by_reports');
  });

  it('note không có / pending của người khác / bị ẩn → 404; đã lưu trữ → 409', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const pending = await insertNote(owner.deviceId, {
      image_key: 'k',
      image_status: 'pending',
    });
    const hidden = await insertNote(owner.deviceId, {
      status: 'hidden_by_admin',
    });
    const archived = await insertNote(owner.deviceId, {
      archived_at: Date.now(),
    });

    for (const id of ['khong-co', pending, hidden]) {
      const res = await report(id, other.headers);
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ error: { code: 'not_found' } });
    }
    const res = await report(archived, other.headers);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: 'note_closed' } });
    expect(await reportRows(pending)).toBe(0);
  });
});
