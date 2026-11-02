import { env } from 'cloudflare:workers';

// Chèn dữ liệu thẳng vào D1 cho test.

export type NoteRow = {
  body?: string;
  created_at?: number;
  status?: string;
  image_key?: string | null;
  image_status?: string;
  pinned_until?: number | null;
  archived_at?: number | null;
  author_account_id?: string | null;
};

export async function insertNote(deviceId: string, row: NoteRow = {}) {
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

export async function insertAccount(displayName: string, active = 1) {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO accounts (id, username, display_name, password_hash, role, active, created_at)
     VALUES (?, ?, ?, 'x', 'identified', ?, ?)`,
  )
    .bind(id, id, displayName, active, Date.now())
    .run();
  return id;
}
