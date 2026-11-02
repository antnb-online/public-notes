import { AVATAR_COLORS, NICKNAME_WORDS, type NicknameWords } from './nickname-data';

const RANDOM_TRIES = 5;

const pick = <T>(items: readonly T[]) =>
  items[crypto.getRandomValues(new Uint32Array(1))[0]! % items.length]!;

const randomNickname = (words: NicknameWords) => `${pick(words.animals)} ${pick(words.adjectives)}`;

/** Màu avatar suy ra từ biệt danh (FNV-1a) → cùng biệt danh luôn cùng màu. */
export function avatarColor(nickname: string) {
  let hash = 0x811c9dc5;
  for (const ch of nickname) hash = Math.imul(hash ^ ch.codePointAt(0)!, 0x01000193);
  return AVATAR_COLORS[(hash >>> 0) % AVATAR_COLORS.length]!;
}

async function tryInsert(db: D1Database, id: string, nickname: string) {
  const { meta } = await db
    .prepare(
      'INSERT INTO devices (id, nickname, avatar_color, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (nickname) DO NOTHING',
    )
    .bind(id, nickname, avatarColor(nickname), Date.now())
    .run();
  return meta.changes === 1;
}

/** Tạo thiết bị mới với biệt danh chưa ai dùng: thử ngẫu nhiên 5 lần, sau đó thêm hậu tố 2, 3, … */
export async function createDevice(db: D1Database, words: NicknameWords = NICKNAME_WORDS) {
  const id = crypto.randomUUID();
  for (let i = 0; i < RANDOM_TRIES; i++) {
    const nickname = randomNickname(words);
    if (await tryInsert(db, id, nickname)) return { id, nickname };
  }
  const base = randomNickname(words);
  for (let n = 2; ; n++) {
    const nickname = `${base} ${n}`;
    if (await tryInsert(db, id, nickname)) return { id, nickname };
  }
}
