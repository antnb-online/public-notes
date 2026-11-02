import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';

type WallNote = {
  id: string;
  body: string;
  pinned: boolean;
  nickname: string | null;
  avatar_color: string | null;
  author: { display_name: string; verified: boolean } | null;
  image_url: string | null;
  image_label: 'pending' | 'rejected' | null;
  hearts: number;
  comments: number;
  hearted_by_me: boolean;
  mine: boolean;
};
type Wall = { pinned: WallNote[]; notes: WallNote[]; next_cursor: string | null };

async function getWall(headers: Record<string, string>, cursor?: string) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return exports.default.fetch(`${ORIGIN}/api/wall${query}`, { headers });
}

async function wallPage(headers: Record<string, string>, cursor?: string) {
  const res = await getWall(headers, cursor);
  expect(res.status).toBe(200);
  return (await res.json()) as Wall;
}

/** Đi hết mọi trang, trả toàn bộ note thường (theo thứ tự) và note ghim của trang đầu. */
async function wholeWall(headers: Record<string, string>) {
  const first = await wallPage(headers);
  const notes = [...first.notes];
  let cursor = first.next_cursor;
  while (cursor) {
    const page = await wallPage(headers, cursor);
    expect(page.pinned).toEqual([]);
    notes.push(...page.notes);
    cursor = page.next_cursor;
  }
  return { pinned: first.pinned, notes };
}

type NoteRow = {
  body?: string;
  created_at?: number;
  status?: string;
  image_key?: string | null;
  image_status?: string;
  pinned_until?: number | null;
  archived_at?: number | null;
  author_account_id?: string | null;
};

async function insertNote(deviceId: string, row: NoteRow = {}) {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO notes (id, device_id, author_account_id, body, color, image_key, image_status,
       status, pinned_until, created_at, archived_at)
     VALUES (?, ?, ?, ?, 'yellow', ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      deviceId,
      row.author_account_id ?? null,
      row.body ?? 'note',
      row.image_key ?? null,
      row.image_status ?? 'none',
      row.status ?? 'visible',
      row.pinned_until ?? null,
      row.created_at ?? Date.now(),
      row.archived_at ?? null,
    )
    .run();
  return id;
}

async function insertAccount(displayName: string, active = 1) {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO accounts (id, username, display_name, password_hash, role, active, created_at)
     VALUES (?, ?, ?, 'x', 'identified', ?, ?)`,
  )
    .bind(id, id, displayName, active, Date.now())
    .run();
  return id;
}

const ids = (notes: WallNote[]) => notes.map((n) => n.id);
const find = (notes: WallNote[], id: string) => notes.find((n) => n.id === id);

describe('GET /api/wall', () => {
  it('phân trang 30/note theo cursor, chèn note mới giữa hai trang không trùng/sót', async () => {
    const { headers, deviceId } = await deviceHeaders();
    // Mốc thời gian rất cũ để các note này nằm sau mọi note khác trong file test.
    const expected: string[] = [];
    for (let i = 0; i < 35; i++)
      expected.unshift(await insertNote(deviceId, { created_at: 1000 + i }));
    // Thêm 2 note cùng created_at để kiểm thứ tự phụ theo id.
    const tieA = await insertNote(deviceId, { created_at: 500 });
    const tieB = await insertNote(deviceId, { created_at: 500 });
    expected.push(...[tieA, tieB].sort().reverse());

    const seen: string[] = [];
    let page = await wallPage(headers);
    expect(page.notes.length).toBe(30);
    seen.push(...ids(page.notes));
    // Note mới chen vào sau khi đã tải trang 1.
    for (let i = 0; i < 3; i++) await insertNote(deviceId);
    while (page.next_cursor) {
      page = await wallPage(headers, page.next_cursor);
      expect(page.notes.length).toBeLessThanOrEqual(30);
      seen.push(...ids(page.notes));
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.filter((id) => expected.includes(id))).toEqual(expected);
  });

  it('note pending: người đăng thấy kèm nhãn, người khác không thấy', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const id = await insertNote(owner.deviceId, {
      image_key: 'k-pending',
      image_status: 'pending',
    });

    const mine = find((await wholeWall(owner.headers)).notes, id)!;
    expect(mine).toMatchObject({
      mine: true,
      image_label: 'pending',
      image_url: '/api/images/k-pending',
    });
    expect(find((await wholeWall(other.headers)).notes, id)).toBeUndefined();
  });

  it('ảnh rejected: người khác thấy chữ không ảnh, người đăng thấy nhãn', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const id = await insertNote(owner.deviceId, { image_key: 'k-rej', image_status: 'rejected' });

    const theirs = find((await wholeWall(other.headers)).notes, id)!;
    expect(theirs).toMatchObject({ mine: false, image_url: null, image_label: null });
    const mine = find((await wholeWall(owner.headers)).notes, id)!;
    expect(mine).toMatchObject({ image_url: null, image_label: 'rejected' });
  });

  it('ảnh approved: mọi người thấy ảnh', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const id = await insertNote(owner.deviceId, { image_key: 'k-ok', image_status: 'approved' });
    const theirs = find((await wholeWall(other.headers)).notes, id)!;
    expect(theirs).toMatchObject({ image_url: '/api/images/k-ok', image_label: null });
  });

  it('note ẩn, xoá, huỷ, lưu trữ không hiện với ai, kể cả người đăng', async () => {
    const owner = await deviceHeaders();
    const hidden = [
      await insertNote(owner.deviceId, { status: 'hidden_by_reports' }),
      await insertNote(owner.deviceId, { status: 'hidden_by_admin' }),
      await insertNote(owner.deviceId, { status: 'deleted' }),
      await insertNote(owner.deviceId, { status: 'cancelled' }),
      await insertNote(owner.deviceId, { archived_at: Date.now() }),
    ];
    const all = ids((await wholeWall(owner.headers)).notes);
    for (const id of hidden) expect(all).not.toContain(id);
  });

  it('ghim còn hạn ở pinned (mới nhất trước), không lặp trong notes; hết hạn thì về notes', async () => {
    const { headers, deviceId } = await deviceHeaders();
    const later = Date.now() + 60_000;
    const olderPin = await insertNote(deviceId, {
      pinned_until: later,
      created_at: Date.now() - 10,
    });
    const newerPin = await insertNote(deviceId, { pinned_until: later });
    const expired = await insertNote(deviceId, { pinned_until: Date.now() - 1 });

    const wall = await wholeWall(headers);
    const pinnedIds = ids(wall.pinned);
    expect(pinnedIds.indexOf(newerPin)).toBeLessThan(pinnedIds.indexOf(olderPin));
    expect(pinnedIds.indexOf(olderPin)).toBeGreaterThanOrEqual(0);
    expect(find(wall.pinned, newerPin)!.pinned).toBe(true);
    expect(ids(wall.notes)).not.toContain(newerPin);
    expect(ids(wall.notes)).not.toContain(olderPin);
    expect(find(wall.notes, expired)!.pinned).toBe(false);
  });

  it('đếm tim, bình luận hiện, hearted_by_me, mine', async () => {
    const owner = await deviceHeaders();
    const fan = await deviceHeaders();
    const id = await insertNote(owner.deviceId);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO reactions VALUES (?, ?, 'heart')").bind(id, owner.deviceId),
      env.DB.prepare("INSERT INTO reactions VALUES (?, ?, 'heart')").bind(id, fan.deviceId),
      ...['visible', 'visible', 'hidden_by_admin'].map((status) =>
        env.DB.prepare(
          "INSERT INTO comments (id, note_id, device_id, body, status, created_at) VALUES (?, ?, ?, 'b', ?, ?)",
        ).bind(crypto.randomUUID(), id, fan.deviceId, status, Date.now()),
      ),
    ]);
    const third = await deviceHeaders();
    expect(find((await wholeWall(fan.headers)).notes, id)).toMatchObject({
      hearts: 2,
      comments: 2,
      hearted_by_me: true,
      mine: false,
    });
    expect(find((await wholeWall(third.headers)).notes, id)).toMatchObject({
      hearted_by_me: false,
      mine: false,
    });
    expect(find((await wholeWall(owner.headers)).notes, id)!.mine).toBe(true);
  });

  it('note ẩn danh có biệt danh, không có author', async () => {
    const owner = await deviceHeaders();
    const me = (await (
      await exports.default.fetch(`${ORIGIN}/api/me`, { headers: owner.headers })
    ).json()) as { nickname: string; avatar_color: string };
    const id = await insertNote(owner.deviceId);
    expect(find((await wholeWall(owner.headers)).notes, id)).toMatchObject({
      nickname: me.nickname,
      avatar_color: me.avatar_color,
      author: null,
    });
  });

  it('note "Đăng với tên" có author, không có biệt danh; tài khoản thu hồi → bỏ ✓', async () => {
    const owner = await deviceHeaders();
    const other = await deviceHeaders();
    const active = await insertNote(owner.deviceId, {
      author_account_id: await insertAccount('Chị Lan'),
    });
    const revoked = await insertNote(owner.deviceId, {
      author_account_id: await insertAccount('Anh Nam', 0),
    });
    const notes = (await wholeWall(other.headers)).notes;
    expect(find(notes, active)).toMatchObject({
      nickname: null,
      avatar_color: null,
      author: { display_name: 'Chị Lan', verified: true },
    });
    expect(find(notes, revoked)!.author).toEqual({ display_name: 'Anh Nam', verified: false });
  });

  it('không trả device_id, image_key hay cột nội bộ', async () => {
    const { headers, deviceId } = await deviceHeaders();
    await insertNote(deviceId, { image_key: 'k-secret-key', image_status: 'pending' });
    const text = await (await getWall(headers)).text();
    expect(text).not.toContain(deviceId);
    expect(text).not.toContain('"image_key"');
    expect(text).not.toContain('"device_id"');
    const note = ((await wallPage(headers)).notes[0] ?? {}) as Record<string, unknown>;
    expect(Object.keys(note).sort()).toEqual(
      [
        'author',
        'avatar_color',
        'body',
        'color',
        'comments',
        'created_at',
        'hearted_by_me',
        'hearts',
        'id',
        'image_label',
        'image_url',
        'mine',
        'nickname',
        'pinned',
      ].sort(),
    );
  });

  it('cursor hỏng → 400; chưa qua cổng → 401', async () => {
    const { headers } = await deviceHeaders();
    for (const bad of ['khong-hop-le', btoa('abc:'), btoa(':id'), btoa('12x:id')]) {
      const res = await getWall(headers, bad);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: 'invalid_cursor' } });
    }
    expect((await exports.default.fetch(`${ORIGIN}/api/wall`)).status).toBe(401);
  });
});
