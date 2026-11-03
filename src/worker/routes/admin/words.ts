import { Hono } from 'hono';
import { graphemeLength } from '../../../shared/text';
import { vnStartOfDay } from '../../../shared/vn-date';
import type { AppEnv } from '../../index';
import { audit } from '../../lib/audit';
import { bannedMatcher } from '../../lib/banned-words';

// Sửa từ cấm và câu hỏi tuần (T29).

const WORD_MAX = 50;
const IMPORT_MAX = 1000;
// D1 giới hạn 100 tham số mỗi câu lệnh → chèn theo từng nhóm 100 từ.
const CHUNK = 100;
const PROMPT_MAX = 200;

const fail = (code: string, message: string) => ({ error: { code, message } });

/** Chuẩn hoá giống lúc so khớp: NFC, chữ thường, gộp khoảng trắng. */
const normalizeWord = (raw: string) =>
  raw.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

export const adminWords = new Hono<AppEnv>()
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT word FROM banned_words ORDER BY word').all<{
      word: string;
    }>();
    return c.json({ words: results.map((r) => r.word) });
  })
  .post('/', async (c) => {
    const input = await c.req.json<{ text?: unknown }>().catch(() => null);
    if (typeof input?.text !== 'string') {
      return c.json(fail('invalid_request', 'Dữ liệu gửi lên không hợp lệ'), 400);
    }
    // Mỗi dòng một từ/cụm từ; bỏ dòng trống và từ trùng trong chính danh sách dán vào.
    const words = [...new Set(input.text.split(/\r?\n/).map(normalizeWord).filter(Boolean))];
    if (words.length === 0) return c.json(fail('empty', 'Chưa có từ nào'), 400);
    if (words.length > IMPORT_MAX) {
      return c.json(fail('too_many', `Mỗi lần nhập tối đa ${IMPORT_MAX} từ`), 400);
    }
    const tooLong = words.find((w) => graphemeLength(w) > WORD_MAX);
    if (tooLong) {
      return c.json(fail('word_too_long', `Mỗi từ tối đa ${WORD_MAX} ký tự: "${tooLong}"`), 400);
    }

    const db = c.env.DB;
    const inserts = [];
    for (let i = 0; i < words.length; i += CHUNK) {
      const chunk = words.slice(i, i + CHUNK);
      inserts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO banned_words (word) VALUES ${chunk.map(() => '(?)').join(', ')}`,
          )
          .bind(...chunk),
      );
    }
    // Audit ghi số từ gửi lên (không ghi nội dung danh sách).
    const results = await db.batch([
      ...inserts,
      audit(db, c.get('account')!.id, 'add', 'banned_words', String(words.length)),
    ]);
    const added = results.slice(0, -1).reduce((sum, r) => sum + r.meta.changes, 0);
    bannedMatcher.clear();
    return c.json({ added, skipped: words.length - added });
  })
  .post('/delete', async (c) => {
    const input = await c.req.json<{ word?: unknown }>().catch(() => null);
    const word = typeof input?.word === 'string' ? normalizeWord(input.word) : '';
    const db = c.env.DB;
    const [deleted] = await db.batch([
      db.prepare('DELETE FROM banned_words WHERE word = ?').bind(word),
      audit(db, c.get('account')!.id, 'delete', 'banned_word', word, { onlyIfChanged: true }),
    ]);
    if (deleted!.meta.changes === 0) return c.json(fail('not_found', 'Không có từ này'), 404);
    bannedMatcher.clear();
    return c.json({ ok: true });
  });

export const adminPrompt = new Hono<AppEnv>()
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT id, text, active_from FROM weekly_prompt ORDER BY active_from DESC LIMIT 10',
    ).all<{ id: string; text: string; active_from: number }>();
    return c.json({ prompts: results });
  })
  .post('/', async (c) => {
    const input = await c.req.json<{ text?: unknown; active_from?: unknown }>().catch(() => null);
    const text = typeof input?.text === 'string' ? input.text.normalize('NFC').trim() : '';
    if (!text || text.length > PROMPT_MAX * 20 || graphemeLength(text) > PROMPT_MAX) {
      return c.json(fail('invalid_length', `Câu hỏi cần 1–${PROMPT_MAX} ký tự`), 400);
    }
    // Ngày bắt đầu 'YYYY-MM-DD' theo giờ VN; câu hỏi có hiệu lực từ 00:00 ngày đó.
    const activeFrom =
      typeof input?.active_from === 'string' ? vnStartOfDay(input.active_from) : null;
    if (activeFrom === null) return c.json(fail('invalid_date', 'Ngày bắt đầu không hợp lệ'), 400);

    const db = c.env.DB;
    const id = crypto.randomUUID();
    await db.batch([
      db
        .prepare('INSERT INTO weekly_prompt (id, text, active_from) VALUES (?, ?, ?)')
        .bind(id, text, activeFrom),
      audit(db, c.get('account')!.id, 'set_prompt', 'weekly_prompt', id),
    ]);
    return c.json({ id, text, active_from: activeFrom }, 201);
  });
