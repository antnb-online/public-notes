// Nhật ký thao tác admin. Trả câu lệnh (không chạy) để gộp vào cùng `DB.batch` với thao tác chính:
// thao tác và dòng audit cùng thành công hoặc cùng hỏng.
export function audit(
  db: D1Database,
  accountId: string,
  action: string,
  targetType: string,
  targetId: string,
) {
  return db
    .prepare(
      `INSERT INTO audit_log (id, account_id, action, target_type, target_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), accountId, action, targetType, targetId, Date.now());
}
