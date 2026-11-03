import { Hono } from 'hono';
import {
  NOTE_COLORS,
  NOTE_MAX,
  NOTES_PER_HOUR,
  PIN_MAX_DAYS,
  PINS_MAX,
  type NoteColor,
} from '../../shared/constants';
import { graphemeLength } from '../../shared/text';
import { vnDate, vnEndOfDay } from '../../shared/vn-date';
import type { AppEnv } from '../index';
import { BANNED, bannedMatcher } from '../lib/banned-words';

const HOUR_MS = 60 * 60 * 1000;

type NoteInput = {
  body?: unknown;
  color?: unknown;
  image_key?: unknown;
  as_identity?: unknown;
  /** 'YYYY-MM-DD' (giờ VN): ghim tới hết ngày này. */
  pin_until?: unknown;
};

const fail = (code: string, message: string) => ({ error: { code, message } });

const isColor = (value: unknown): value is NoteColor =>
  (NOTE_COLORS as readonly unknown[]).includes(value);

export const notes = new Hono<AppEnv>().post('/', async (c) => {
  const input = await c.req.json<NoteInput>().catch(() => null);
  const imageKey = input?.image_key ?? null;
  if (typeof input?.body !== 'string' || (imageKey !== null && typeof imageKey !== 'string')) {
    return c.json(fail('invalid_request', 'Dữ liệu gửi lên không hợp lệ'), 400);
  }

  const color =
    input.color ?? NOTE_COLORS[crypto.getRandomValues(new Uint8Array(1))[0]! % NOTE_COLORS.length];
  if (!isColor(color)) return c.json(fail('invalid_color', 'Màu giấy không hợp lệ'), 400);

  const tooLong = () =>
    c.json(fail('invalid_length', `Note cần có chữ hoặc ảnh, tối đa ${NOTE_MAX} ký tự`), 400);
  // Chặn chuỗi quá dài trước khi tách grapheme (một grapheme hiếm khi dài quá 20 code unit).
  if (input.body.length > NOTE_MAX * 20) return tooLong();
  const body = input.body.normalize('NFC').trim();
  const length = graphemeLength(body);
  if (length > NOTE_MAX || (length === 0 && !imageKey)) return tooLong();

  const db = c.env.DB;
  if (body && (await bannedMatcher(db))(body)) return c.json(BANNED, 422);

  const deviceId = c.get('deviceId');
  // "Đăng với tên" chỉ khi người định danh chủ động chọn; mặc định ẩn danh (D25).
  const authorId = input.as_identity === true ? (c.get('account')?.id ?? null) : null;

  const now = Date.now();
  let pinnedUntil: number | null = null;
  if (input.pin_until != null) {
    if (!authorId) {
      return c.json(fail('pin_not_allowed', 'Chỉ thông báo đăng với tên mới ghim được'), 403);
    }
    const date = typeof input.pin_until === 'string' ? input.pin_until : '';
    pinnedUntil = vnEndOfDay(date);
    if (!pinnedUntil || date < vnDate(now) || date > vnDate(now, PIN_MAX_DAYS)) {
      return c.json(
        fail('invalid_pin', `Hạn ghim phải từ hôm nay tới tối đa ${PIN_MAX_DAYS} ngày nữa`),
        400,
      );
    }
  }
  const pinLimitReached = async () =>
    ((await db
      .prepare("SELECT COUNT(*) AS n FROM notes WHERE pinned_until > ? AND status = 'visible'")
      .bind(now)
      .first<number>('n')) ?? 0) >= PINS_MAX;
  const PIN_LIMIT = fail('pin_limit', `Đã đủ ${PINS_MAX} thông báo ghim`);
  if (pinnedUntil && (await pinLimitReached())) return c.json(PIN_LIMIT, 409);

  if (imageKey) {
    const image = await db
      .prepare('SELECT 1 FROM images WHERE key = ? AND device_id = ? AND note_id IS NULL')
      .bind(imageKey, deviceId)
      .first();
    if (!image) return c.json(fail('invalid_image', 'Ảnh không hợp lệ, bạn tải lại nhé'), 400);
  }

  const id = crypto.randomUUID();
  // Ảnh của note đăng với tên không cần duyệt (người định danh tự chịu trách nhiệm).
  const imageStatus = !imageKey ? 'none' : authorId ? 'approved' : 'pending';
  // Kiểm giới hạn và ghi trong cùng một lệnh để request song song không lọt quá giới hạn.
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO notes (id, device_id, author_account_id, body, color, image_key, image_status,
           pinned_until, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM notes WHERE device_id = ? AND created_at > ?) < ?
           AND (?8 IS NULL OR (SELECT COUNT(*) FROM notes
                               WHERE pinned_until > ?9 AND status = 'visible') < ?)`,
      )
      .bind(
        id,
        deviceId,
        authorId,
        body,
        color,
        imageKey,
        imageStatus,
        pinnedUntil,
        now,
        deviceId,
        now - HOUR_MS,
        NOTES_PER_HOUR,
        PINS_MAX,
      ),
    db
      .prepare(
        'UPDATE images SET note_id = ?, account_id = ? WHERE key = ? AND note_id IS NULL AND EXISTS (SELECT 1 FROM notes WHERE id = ?)',
      )
      .bind(id, authorId, imageKey, id),
  ]);
  if (inserted!.meta.changes !== 1) {
    // Ghi không thành: do vừa có người ghim đủ, hoặc do giới hạn tần suất.
    if (pinnedUntil && (await pinLimitReached())) return c.json(PIN_LIMIT, 409);
    return c.json(fail('rate_limited', 'Bạn đăng hơi nhanh, nghỉ chút rồi đăng tiếp nhé'), 429);
  }

  return c.json({ id, body, color, image_status: imageStatus, created_at: now }, 201);
});
