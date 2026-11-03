import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { vnStartOfDay } from '../../src/shared/vn-date';
import { createAccount, login, postJson } from '../helpers/accounts';
import { deviceHeaders } from '../helpers/device';
import { ORIGIN } from '../helpers/gate';

type Headers = Record<string, string>;

async function adminHeaders() {
  const { headers } = await deviceHeaders();
  const boss = await createAccount({ role: 'super_admin' });
  return { headers: await login(headers, boss.username, boss.password), bossId: boss.id };
}

const get = async <T>(path: string, headers: Headers) =>
  (await (await exports.default.fetch(`${ORIGIN}/api/admin${path}`, { headers })).json()) as T;

const countWords = () =>
  env.DB.prepare('SELECT COUNT(*) AS n FROM banned_words').first<number>('n');

const auditFor = (accountId: string) =>
  env.DB.prepare(
    'SELECT action, target_type, target_id FROM audit_log WHERE account_id = ? ORDER BY created_at',
  )
    .bind(accountId)
    .all()
    .then((r) => r.results);

describe('từ cấm', () => {
  it('nhập 200 dòng có trùng → đúng số từ duy nhất; nhập lại → bỏ qua hết', async () => {
    const { headers, bossId } = await adminHeaders();
    const before = (await countWords())!;
    const unique = Array.from({ length: 150 }, (_, i) => `tucam${i}`);
    // 200 dòng: 150 từ + 50 dòng trùng (khác hoa/thường, khoảng trắng) + dòng trống
    const lines = [...unique, ...unique.slice(0, 50).map((w) => `  ${w.toUpperCase()} `), '', '  '];
    const res = await postJson('/admin/words', headers, { text: lines.join('\r\n') });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ added: 150, skipped: 0 });
    expect(await countWords()).toBe(before + 150);

    const again = await postJson('/admin/words', headers, { text: unique.join('\n') });
    expect(await again.json()).toEqual({ added: 0, skipped: 150 });
    expect(await auditFor(bossId)).toEqual([
      { action: 'add', target_type: 'banned_words', target_id: '150' },
      { action: 'add', target_type: 'banned_words', target_id: '150' },
    ]);
  });

  it('chuẩn hoá khi lưu; thêm/xoá có hiệu lực ngay cho note mới', async () => {
    const { headers, bossId } = await adminHeaders();
    const user = await deviceHeaders();
    const post = (body: string) => postJson('/notes', user.headers, { body });
    expect((await post('đồ  xấu xa quá')).status).toBe(201);

    await postJson('/admin/words', headers, { text: '  Đồ   XẤU XA ' });
    const { words } = await get<{ words: string[] }>('/words', headers);
    expect(words).toContain('đồ xấu xa');
    expect((await post('đồ xấu xa quá')).status).toBe(422);

    const del = await postJson('/admin/words/delete', headers, { word: 'ĐỒ XẤU XA' });
    expect(del.status).toBe(200);
    expect((await post('đồ xấu xa quá')).status).toBe(201);
    expect((await postJson('/admin/words/delete', headers, { word: 'đồ xấu xa' })).status).toBe(
      404,
    );
    expect((await auditFor(bossId)).at(-1)).toEqual({
      action: 'delete',
      target_type: 'banned_word',
      target_id: 'đồ xấu xa',
    });
  });

  it('danh sách rỗng, quá 1000 từ, từ quá 50 ký tự → 400', async () => {
    const { headers } = await adminHeaders();
    const many = Array.from({ length: 1001 }, (_, i) => `w${i}`).join('\n');
    for (const text of ['', ' \n ', many, 'x'.repeat(51)]) {
      expect((await postJson('/admin/words', headers, { text })).status).toBe(400);
    }
  });
});

describe('câu hỏi tuần', () => {
  it('đặt câu hỏi kèm ngày bắt đầu (00:00 giờ VN); danh sách mới nhất trước; có audit', async () => {
    const { headers, bossId } = await adminHeaders();
    const first = await postJson('/admin/prompt', headers, {
      text: 'Món ăn trưa yêu thích?',
      active_from: '2026-11-09',
    });
    expect(first.status).toBe(201);
    const created = (await first.json()) as { id: string; active_from: number };
    expect(created.active_from).toBe(vnStartOfDay('2026-11-09'));
    expect(created.active_from).toBe(Date.UTC(2026, 10, 8, 17));
    await postJson('/admin/prompt', headers, { text: 'Câu hỏi sau', active_from: '2026-11-16' });

    const { prompts } = await get<{ prompts: { text: string }[] }>('/prompt', headers);
    expect(prompts.slice(0, 2).map((p) => p.text)).toEqual([
      'Câu hỏi sau',
      'Món ăn trưa yêu thích?',
    ]);
    expect((await auditFor(bossId))[0]).toEqual({
      action: 'set_prompt',
      target_type: 'weekly_prompt',
      target_id: created.id,
    });
  });

  it('chữ rỗng/quá dài hoặc ngày sai → 400', async () => {
    const { headers } = await adminHeaders();
    for (const body of [
      { text: ' ', active_from: '2026-11-09' },
      { text: 'x'.repeat(201), active_from: '2026-11-09' },
      { text: 'Hỏi', active_from: '2026-02-30' },
      { text: 'Hỏi' },
    ]) {
      expect((await postJson('/admin/prompt', headers, body)).status).toBe(400);
    }
  });
});

it('người định danh thường không sửa được từ cấm hay câu hỏi tuần', async () => {
  const acc = await createAccount();
  const headers = await login((await deviceHeaders()).headers, acc.username, acc.password);
  expect((await postJson('/admin/words', headers, { text: 'abc' })).status).toBe(403);
  expect(
    (await postJson('/admin/prompt', headers, { text: 'x', active_from: '2026-11-09' })).status,
  ).toBe(403);
});
