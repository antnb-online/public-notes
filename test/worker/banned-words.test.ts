import { env, exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ttlCache } from '../../src/worker/lib/ttl-cache';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { insertNote } from '../helpers/notes';

const MINUTE = 60 * 1000;
const BANNED_MESSAGE = 'Nội dung có từ ngữ không phù hợp, bạn sửa lại nhé';

const post = (path: string, headers: Record<string, string>, body: unknown) =>
  exports.default.fetch(`${ORIGIN}/api${path}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const addWord = (word: string) =>
  env.DB.prepare('INSERT INTO banned_words (word) VALUES (?)').bind(word).run();

/** Đẩy đồng hồ qua 6 phút để cache từ cấm (5 phút) hết hạn. */
function skipCache() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 6 * MINUTE);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ttlCache', () => {
  it('giữ giá trị trong thời hạn, nạp lại khi hết hạn', async () => {
    const load = vi.fn(async (n: number) => n * 2);
    const get = ttlCache(1000, load);
    expect(await get(1, 0)).toBe(2);
    expect(await get(5, 999)).toBe(2);
    expect(await get(5, 1000)).toBe(10);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('lần nạp lỗi không bị giữ lại', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('D1 lỗi')).mockResolvedValue('ok');
    const get = ttlCache(1000, load);
    await expect(get(null, 0)).rejects.toThrow('D1 lỗi');
    expect(await get(null, 1)).toBe('ok');
  });
});

describe('lọc từ cấm khi đăng note và bình luận', () => {
  it('chặn note và bình luận chứa từ cấm (cả biến thể) với 422; câu lành vẫn đăng được', async () => {
    await addWord('đểu');
    skipCache();
    const { headers, deviceId } = await deviceHeaders();

    for (const body of ['Đồ đểu', 'đ.ể.u quá', 'deu']) {
      const res = await post('/notes', headers, { body });
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({
        error: { code: 'banned_words', message: BANNED_MESSAGE },
      });
    }
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n FROM notes WHERE device_id = ?')
        .bind(deviceId)
        .first('n'),
    ).toBe(0);
    expect((await post('/notes', headers, { body: 'Tập thể dục đều đặn' })).status).toBe(201);

    const noteId = await insertNote(deviceId);
    const blocked = await post(`/notes/${noteId}/comments`, headers, { body: 'ĐỂU' });
    expect(blocked.status).toBe(422);
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n FROM comments WHERE note_id = ?')
        .bind(noteId)
        .first('n'),
    ).toBe(0);
    expect((await post(`/notes/${noteId}/comments`, headers, { body: 'đều' })).status).toBe(201);
  });

  it('từ mới thêm có hiệu lực sau khi cache hết hạn (≤ 5 phút)', async () => {
    const { headers } = await deviceHeaders();
    skipCache();
    expect((await post('/notes', headers, { body: 'xạo ke' })).status).toBe(201);

    await addWord('xạo ke');
    // Cache vừa nạp ở request trên chưa hết hạn nên từ mới chưa có hiệu lực.
    vi.setSystemTime(Date.now() + 4 * MINUTE);
    expect((await post('/notes', headers, { body: 'xạo ke lần hai' })).status).toBe(201);

    vi.setSystemTime(Date.now() + 2 * MINUTE);
    expect((await post('/notes', headers, { body: 'xạo ke lần ba' })).status).toBe(422);
  });
});
