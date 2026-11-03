// Nhật ký thao tác admin. Trả câu lệnh (không chạy) để gộp vào cùng `DB.batch` với thao tác chính:
// thao tác và dòng audit cùng thành công hoặc cùng hỏng.
export function audit(
  db: D1Database,
  accountId: string,
  action: string,
  targetType: string,
  targetId: string,
  { onlyIfChanged = false } = {},
) {
  // onlyIfChanged: chỉ ghi khi câu lệnh ngay trước trong batch thật sự đổi dòng nào đó.
  return db
    .prepare(
      `INSERT INTO audit_log (id, account_id, action, target_type, target_id, created_at)
       SELECT ?, ?, ?, ?, ?, ? WHERE ? = 0 OR changes() > 0`,
    )
    .bind(
      crypto.randomUUID(),
      accountId,
      action,
      targetType,
      targetId,
      Date.now(),
      onlyIfChanged ? 1 : 0,
    );
}
