import { Hono } from 'hono';
import { IMAGE_MAX_BYTES, IMAGES_PER_HOUR } from '../../shared/constants';
import type { AppEnv } from '../index';
import { sniffImage } from '../images/sniff';
import { InvalidImageError, stripMetadata } from '../images/strip';
import { NOTE_VISIBLE_SQL } from '../lib/visibility';

const HOUR_MS = 60 * 60 * 1000;
// Phần dư cho ranh giới multipart khi kiểm Content-Length.
const MULTIPART_OVERHEAD = 16 * 1024;

const fail = (code: string, message: string) => ({ error: { code, message } });
const tooLarge = fail('image_too_large', 'Ảnh lớn quá, chọn ảnh dưới 5MB nhé');
const unsupported = fail('unsupported_image', 'Chỉ nhận ảnh JPG, PNG, WebP hoặc GIF');
const notFound = fail('not_found', 'Không tìm thấy ảnh');

function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export const images = new Hono<AppEnv>()
  .post('/', async (c) => {
    const db = c.env.DB;
    const deviceId = c.get('deviceId');
    if (Number(c.req.header('Content-Length')) > IMAGE_MAX_BYTES + MULTIPART_OVERHEAD) {
      return c.json(tooLarge, 413);
    }

    // KV gói Free chỉ 1.000 lần ghi/ngày (D15) → giới hạn theo thiết bị.
    const recent = await db
      .prepare('SELECT COUNT(*) AS n FROM images WHERE device_id = ? AND created_at > ?')
      .bind(deviceId, Date.now() - HOUR_MS)
      .first<number>('n');
    if (recent! >= IMAGES_PER_HOUR) {
      return c.json(fail('rate_limited', 'Bạn tải ảnh hơi nhanh, nghỉ chút rồi thử lại nhé'), 429);
    }

    const form = await c.req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) {
      return c.json(fail('invalid_request', 'Chưa chọn ảnh'), 400);
    }
    if (file.size > IMAGE_MAX_BYTES) return c.json(tooLarge, 413);

    const original = new Uint8Array(await file.arrayBuffer());
    const mime = sniffImage(original);
    if (!mime) return c.json(unsupported, 415);
    let clean: Uint8Array;
    try {
      clean = stripMetadata(original, mime);
    } catch (err) {
      if (err instanceof InvalidImageError) return c.json(unsupported, 415);
      throw err;
    }

    const key = randomKey();
    await c.env.IMAGES.put(key, clean, { metadata: { mime } });
    await db
      .prepare(
        'INSERT INTO images (key, device_id, mime, bytes, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(key, deviceId, mime, clean.length, Date.now())
      .run();
    return c.json({ key, url: `/api/images/${key}` }, 201);
  })
  .get('/:key', async (c) => {
    const key = c.req.param('key');
    // Xem được nếu: chính thiết bị tải lên, ảnh đã duyệt của một note người xem được thấy,
    // hoặc người xem là super admin (để duyệt ảnh).
    const row = await c.env.DB.prepare(
      `SELECT i.device_id = ?1 AS mine,
         (n.image_key = i.key AND n.image_status = 'approved' AND ${NOTE_VISIBLE_SQL}) AS shared
       FROM images i LEFT JOIN notes n ON n.id = i.note_id
       WHERE i.key = ?2`,
    )
      .bind(c.get('deviceId'), key)
      .first<{ mine: number; shared: number | null }>();
    const admin = c.get('account')?.role === 'super_admin';
    if (!row || (row.mine !== 1 && row.shared !== 1 && !admin)) return c.json(notFound, 404);

    const stored = await c.env.IMAGES.getWithMetadata<{ mime: string }>(key, 'arrayBuffer');
    if (!stored.value || !stored.metadata) return c.json(notFound, 404);
    return c.body(stored.value, 200, {
      'Content-Type': stored.metadata.mime,
      // Ảnh không bao giờ đổi theo key; trình duyệt giữ lâu để đỡ lượt đọc KV (Free 100.000/ngày).
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
  });
