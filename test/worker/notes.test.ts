import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { NOTE_COLORS } from '../../src/shared/constants';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';

type Note = { id: string; body: string; color: string; image_status: string; created_at: number };

function postNote(headers: Record<string, string>, payload: unknown) {
  return exports.default.fetch(`${ORIGIN}/api/notes`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });
}

async function insertImage(deviceId: string, noteId: string | null = null) {
  const key = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO images (key, device_id, mime, bytes, note_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(key, deviceId, 'image/png', 100, noteId, Date.now())
    .run();
  return key;
}

const dbNote = (id: string) =>
  env.DB.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<Record<string, unknown>>();

describe('POST /api/notes', () => {
  it('tạo note chữ → 201, lưu ẩn danh, không trả device_id', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const res = await postNote(headers, { body: 'Chào cả nhà 👋', color: 'blue' });
    expect(res.status).toBe(201);
    const note = (await res.json()) as Note;
    expect(Object.keys(note).sort()).toEqual(['body', 'color', 'created_at', 'id', 'image_status']);
    expect(note).toMatchObject({ body: 'Chào cả nhà 👋', color: 'blue', image_status: 'none' });
    expect(JSON.stringify(note)).not.toContain(deviceId);
    const row = await dbNote(note.id);
    expect(row).toMatchObject({
      device_id: deviceId,
      author_account_id: null,
      status: 'visible',
      wall_id: 'main',
      image_key: null,
      archived_at: null,
      pinned_until: null,
    });
  });

  it('độ dài biên theo grapheme: 0/301 → 400, 1/300 → 201', async () => {
    const { headers } = await deviceHeaders();
    expect((await postNote(headers, { body: '' })).status).toBe(400);
    expect((await postNote(headers, { body: 'a'.repeat(301) })).status).toBe(400);
    expect((await postNote(headers, { body: 'a' })).status).toBe(201);
    expect((await postNote(headers, { body: 'a'.repeat(300) })).status).toBe(201);
    expect((await postNote(headers, { body: '👨‍👩‍👧'.repeat(300) })).status).toBe(201);
    const res = await postNote(headers, { body: '👨‍👩‍👧'.repeat(301) });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'invalid_length' } });
    expect((await postNote(headers, { body: 'a'.repeat(1_000_000) })).status).toBe(400);
  });

  it('cắt khoảng trắng hai đầu; chỉ có khoảng trắng → rỗng', async () => {
    const { headers } = await deviceHeaders();
    expect((await postNote(headers, { body: '  \n\t ' })).status).toBe(400);
    const note = (await (await postNote(headers, { body: '  xin chào \n' })).json()) as Note;
    expect(note.body).toBe('xin chào');
  });

  it('chuẩn hoá NFC trước khi lưu', async () => {
    const { headers } = await deviceHeaders();
    const nfd = 'Việt'; // "Việt" dạng tổ hợp
    const note = (await (await postNote(headers, { body: nfd })).json()) as Note;
    expect(note.body).toBe('Việt'.normalize('NFC'));
    expect((await dbNote(note.id))!.body).toBe('Việt'.normalize('NFC'));
  });

  it('màu sai → 400; thiếu màu → ngẫu nhiên trong 6 màu', async () => {
    const { headers } = await deviceHeaders();
    const bad = await postNote(headers, { body: 'x', color: 'red' });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { code: 'invalid_color' } });
    const note = (await (await postNote(headers, { body: 'x' })).json()) as Note;
    expect(NOTE_COLORS).toContain(note.color);
  });

  it('body sai kiểu hoặc JSON hỏng → 400', async () => {
    const { headers } = await deviceHeaders();
    expect((await postNote(headers, { body: 123 })).status).toBe(400);
    expect((await postNote(headers, {})).status).toBe(400);
    expect((await postNote(headers, '{hỏng')).status).toBe(400);
    expect((await postNote(headers, { body: 'x', image_key: 5 })).status).toBe(400);
  });

  it('<script> lưu và trả nguyên văn', async () => {
    const { headers } = await deviceHeaders();
    const body = '<script>alert(1)</script>';
    const note = (await (await postNote(headers, { body })).json()) as Note;
    expect(note.body).toBe(body);
    expect((await dbNote(note.id))!.body).toBe(body);
  });

  it('body rỗng kèm ảnh của mình → 201, pending, ảnh gắn vào note', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const key = await insertImage(deviceId);
    const res = await postNote(headers, { body: '', image_key: key });
    expect(res.status).toBe(201);
    const note = (await res.json()) as Note;
    expect(note.image_status).toBe('pending');
    expect(await dbNote(note.id)).toMatchObject({ image_key: key, image_status: 'pending' });
    const image = await env.DB.prepare('SELECT note_id FROM images WHERE key = ?')
      .bind(key)
      .first<string>('note_id');
    expect(image).toBe(note.id);
  });

  it('ảnh của thiết bị khác, đã gắn note hoặc không tồn tại → 400', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const other = await deviceHeaders();
    const othersImage = await insertImage(other.deviceId);
    const used = await insertImage(deviceId);
    expect((await postNote(headers, { body: 'a', image_key: used })).status).toBe(201);

    for (const image_key of [othersImage, used, 'khong-co']) {
      const res = await postNote(headers, { body: 'x', image_key });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: 'invalid_image' } });
    }
  });

  it('as_identity bị bỏ qua: note vẫn ẩn danh', async () => {
    const { headers } = await deviceHeaders();
    const note = (await (await postNote(headers, { body: 'x', as_identity: true })).json()) as Note;
    expect((await dbNote(note.id))!.author_account_id).toBeNull();
  });

  it('note thứ 11 trong 1 giờ → 429; note cũ hơn 1 giờ không tính', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const old = Date.now() - 61 * 60 * 1000;
    for (let i = 0; i < 10; i++) {
      await env.DB.prepare(
        "INSERT INTO notes (id, device_id, body, color, created_at) VALUES (?, ?, 'cũ', 'yellow', ?)",
      )
        .bind(crypto.randomUUID(), deviceId, old)
        .run();
    }
    for (let i = 0; i < 10; i++)
      expect((await postNote(headers, { body: `${i}` })).status).toBe(201);
    const res = await postNote(headers, { body: 'thứ 11' });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: { code: 'rate_limited', message: 'Bạn đăng hơi nhanh, nghỉ chút rồi đăng tiếp nhé' },
    });
  });

  it('gửi song song vẫn không quá 10 note', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const statuses = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        postNote(headers, { body: `${i}` }).then((r) => r.status),
      ),
    );
    expect(statuses.filter((s) => s === 201)).toHaveLength(10);
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM notes WHERE device_id = ?')
      .bind(deviceId)
      .first<number>('n');
    expect(count).toBe(10);
  });

  it('thiếu Origin → 403; chưa qua cổng → 401', async () => {
    const { headers } = await deviceHeaders();
    expect((await postNote({ Cookie: headers.Cookie }, { body: 'x' })).status).toBe(403);
    expect((await postNote({ Origin: ORIGIN }, { body: 'x' })).status).toBe(401);
  });
});
