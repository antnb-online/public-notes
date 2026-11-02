import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';
import { SECRET, contains, jpegWithMetadata, pngWithMetadata } from '../helpers/images';
import { insertNote } from '../helpers/notes';

type Headers = Record<string, string>;
type Uploaded = { key: string; url: string };

function upload(headers: Headers, data: Uint8Array, name = 'anh.jpg', type = 'image/jpeg') {
  const form = new FormData();
  form.append('file', new File([data], name, { type }));
  return exports.default.fetch(`${ORIGIN}/api/images`, { method: 'POST', headers, body: form });
}

const getImage = (headers: Headers, key: string) =>
  exports.default.fetch(`${ORIGIN}/api/images/${key}`, { headers });

const createNote = (headers: Headers, payload: unknown) =>
  exports.default.fetch(`${ORIGIN}/api/notes`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

describe('POST /api/images', () => {
  it('ảnh hợp lệ → 201, lưu KV đã xoá metadata, ghi bảng images', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const res = await upload(headers, jpegWithMetadata(), 'x.png', 'image/png');
    expect(res.status).toBe(201);
    const { key, url } = (await res.json()) as Uploaded;
    expect(key).toMatch(/^[\w-]{22}$/);
    expect(url).toBe(`/api/images/${key}`);

    const stored = await env.IMAGES.getWithMetadata<{ mime: string }>(key, 'arrayBuffer');
    expect(stored.metadata).toEqual({ mime: 'image/jpeg' });
    expect(contains(new Uint8Array(stored.value!), SECRET)).toBe(false);

    const row = await env.DB.prepare(
      'SELECT device_id, account_id, mime, bytes, note_id FROM images WHERE key = ?',
    )
      .bind(key)
      .first();
    expect(row).toMatchObject({
      device_id: deviceId,
      account_id: null,
      mime: 'image/jpeg',
      bytes: stored.value!.byteLength,
      note_id: null,
    });
  });

  it('file > 5MB → 413; HTML đội tên .jpg → 415; thiếu file → 400', async () => {
    const { headers } = await deviceHeaders();
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(jpegWithMetadata());
    expect((await upload(headers, big)).status).toBe(413);

    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    const res = await upload(headers, html, 'anh.jpg', 'image/jpeg');
    expect(res.status).toBe(415);
    expect(await res.json()).toMatchObject({ error: { code: 'unsupported_image' } });

    const broken = jpegWithMetadata().slice(0, 30);
    expect((await upload(headers, broken)).status).toBe(415);

    const empty = await exports.default.fetch(`${ORIGIN}/api/images`, {
      method: 'POST',
      headers,
      body: new FormData(),
    });
    expect(empty.status).toBe(400);
  });

  it('ảnh 5MB đúng giới hạn → 201', async () => {
    const { headers } = await deviceHeaders();
    const png = pngWithMetadata();
    const exact = new Uint8Array(5 * 1024 * 1024);
    exact.set(png);
    expect((await upload(headers, exact, 'a.png', 'image/png')).status).toBe(201);
  });

  it('tải quá 10 ảnh/giờ → 429', async () => {
    const { headers } = await deviceHeaders();
    for (let i = 0; i < 10; i++)
      expect((await upload(headers, pngWithMetadata())).status).toBe(201);
    const res = await upload(headers, pngWithMetadata());
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: 'rate_limited' } });
  });

  it('thiếu Origin → 403', async () => {
    const { headers } = await deviceHeaders();
    expect((await upload({ Cookie: headers.Cookie! }, pngWithMetadata())).status).toBe(403);
  });
});

describe('GET /api/images/:key', () => {
  it('ảnh pending: người tải xem được với header đúng, người khác 404', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const { key } = (await (await upload(owner.headers, pngWithMetadata())).json()) as Uploaded;
    const note = (await (await createNote(owner.headers, { body: '', image_key: key })).json()) as {
      image_status: string;
    };
    expect(note.image_status).toBe('pending');

    const mine = await getImage(owner.headers, key);
    expect(mine.status).toBe(200);
    expect(mine.headers.get('Content-Type')).toBe('image/png');
    expect(mine.headers.get('Cache-Control')).toBe('private, max-age=31536000, immutable');
    expect(mine.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(contains(new Uint8Array(await mine.arrayBuffer()), SECRET)).toBe(false);

    expect((await getImage(other.headers, key)).status).toBe(404);
  });

  it('ảnh chưa gắn note: chỉ người tải xem được', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const { key } = (await (await upload(owner.headers, pngWithMetadata())).json()) as Uploaded;
    expect((await getImage(owner.headers, key)).status).toBe(200);
    expect((await getImage(other.headers, key)).status).toBe(404);
  });

  it('ảnh approved của note hiện → ai cũng xem; note bị ẩn hoặc ảnh rejected → 404', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const keys: string[] = [];
    for (let i = 0; i < 3; i++) {
      keys.push(((await (await upload(owner.headers, pngWithMetadata())).json()) as Uploaded).key);
    }
    const attach = async (key: string, image_status: string, status = 'visible') => {
      const id = await insertNote(owner.deviceId, { image_key: key, image_status, status });
      await env.DB.prepare('UPDATE images SET note_id = ? WHERE key = ?').bind(id, key).run();
    };
    await attach(keys[0]!, 'approved');
    await attach(keys[1]!, 'approved', 'hidden_by_admin');
    await attach(keys[2]!, 'rejected');

    expect((await getImage(other.headers, keys[0]!)).status).toBe(200);
    expect((await getImage(other.headers, keys[1]!)).status).toBe(404);
    expect((await getImage(other.headers, keys[2]!)).status).toBe(404);
    expect((await getImage(other.headers, 'khong-co')).status).toBe(404);
  });
});
