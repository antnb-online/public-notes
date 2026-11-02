-- Schema ban đầu. Thời gian: INTEGER epoch ms. Không cột email ở bất kỳ bảng nào;
-- không liên kết devices → accounts (quy tắc ẩn danh). Thay đổi sau = migration mới.

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL UNIQUE,
  avatar_color TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  -- pbkdf2-sha256$100000$<salt>$<hash> (D07)
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL CHECK (role IN ('identified', 'super_admin')),
  active INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  -- SHA-256 của token trong cookie sid
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  wall_id TEXT NOT NULL DEFAULT 'main',
  device_id TEXT NOT NULL REFERENCES devices (id),
  -- NULL = ẩn danh; chỉ ghi khi người định danh chủ động chọn "Đăng với tên"
  author_account_id TEXT REFERENCES accounts (id),
  body TEXT NOT NULL,
  color TEXT NOT NULL,
  image_key TEXT,
  image_status TEXT NOT NULL DEFAULT 'none'
    CHECK (image_status IN ('none', 'pending', 'approved', 'rejected')),
  status TEXT NOT NULL DEFAULT 'visible'
    CHECK (status IN ('visible', 'hidden_by_reports', 'hidden_by_admin', 'deleted', 'cancelled')),
  pinned_until INTEGER,
  created_at INTEGER NOT NULL,
  archived_at INTEGER
);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL REFERENCES notes (id),
  device_id TEXT NOT NULL REFERENCES devices (id),
  author_account_id TEXT REFERENCES accounts (id),
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible'
    CHECK (status IN ('visible', 'hidden_by_admin', 'deleted')),
  created_at INTEGER NOT NULL
);

CREATE TABLE reactions (
  note_id TEXT NOT NULL REFERENCES notes (id),
  device_id TEXT NOT NULL REFERENCES devices (id),
  type TEXT NOT NULL,
  PRIMARY KEY (note_id, device_id, type)
);

CREATE TABLE reports (
  note_id TEXT NOT NULL REFERENCES notes (id),
  device_id TEXT NOT NULL REFERENCES devices (id),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  PRIMARY KEY (note_id, device_id)
);

-- Ảnh tải lên trước khi note tồn tại: ai tải, gắn note nào, để dọn ảnh mồ côi (D06)
CREATE TABLE images (
  key TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices (id),
  account_id TEXT REFERENCES accounts (id),
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  note_id TEXT REFERENCES notes (id),
  created_at INTEGER NOT NULL
);

CREATE TABLE banned_words (
  word TEXT PRIMARY KEY
);

CREATE TABLE weekly_prompt (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  active_from INTEGER NOT NULL
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_notes_wall ON notes (wall_id, status, archived_at, created_at DESC, id);
CREATE INDEX idx_notes_pinned ON notes (pinned_until);
CREATE INDEX idx_notes_device ON notes (device_id, created_at);
CREATE INDEX idx_comments_note ON comments (note_id, created_at);
