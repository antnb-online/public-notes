import { createMatcher } from '../../shared/profanity';
import { ttlCache } from './ttl-cache';

const CACHE_MS = 5 * 60 * 1000;

/** Bộ lọc dựng từ bảng `banned_words`, cache 5 phút: admin thêm từ thì hiệu lực trong ≤ 5 phút. */
export const bannedMatcher = ttlCache(CACHE_MS, async (db: D1Database) => {
  const { results } = await db.prepare('SELECT word FROM banned_words').all<{ word: string }>();
  return createMatcher(results.map((row) => row.word));
});

export const BANNED = {
  error: { code: 'banned_words', message: 'Nội dung có từ ngữ không phù hợp, bạn sửa lại nhé' },
};
