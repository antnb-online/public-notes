import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const TABLES = [
  'accounts',
  'audit_log',
  'banned_words',
  'comments',
  'devices',
  'images',
  'notes',
  'reactions',
  'reports',
  'sessions',
  'weekly_prompt',
];

describe('schema D1', () => {
  it('migration tạo đủ bảng', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != 'd1_migrations' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(TABLES);
  });

  it('không bảng nào có cột email', async () => {
    // Bảng nội bộ _cf_* của D1 không cho đọc pragma.
    const { results } = await env.DB.prepare(
      `SELECT m.name AS tbl, p.name AS col FROM sqlite_master m, pragma_table_info(m.name) p
       WHERE m.type = 'table' AND substr(m.name, 1, 4) != '_cf_'
         AND lower(p.name) LIKE '%email%'`,
    ).all();
    expect(results).toEqual([]);
  });

  it('devices không liên kết tới accounts', async () => {
    const { results } = await env.DB.prepare(
      "SELECT * FROM pragma_foreign_key_list('devices')",
    ).all();
    expect(results).toEqual([]);
  });

  it('index tường có đủ cột theo thứ tự', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM pragma_index_info('idx_notes_wall') ORDER BY seqno",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      'wall_id',
      'status',
      'archived_at',
      'created_at',
      'id',
    ]);
  });
});
