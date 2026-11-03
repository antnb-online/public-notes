// Dùng chung client + worker. Mã hex của màu giấy nằm ở client/config.ts.

export const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

// Q2 (chưa chốt): mặc định 300 / 200 ký tự, đếm theo grapheme.
export const NOTE_MAX = 300;
export const COMMENT_MAX = 200;

export const NOTES_PER_HOUR = 10;

/** Note thường quá 14 ngày chuyển vào Lưu trữ (P0-10). */
export const ARCHIVE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const IMAGES_PER_HOUR = 10;

/** Mật khẩu tài khoản định danh: tối thiểu khi đổi (T20). */
export const PASSWORD_MIN = 10;

/** Ghim thông báo: hạn tối đa (ngày, tính cả hôm nay là ngày 0) và số ghim cùng lúc (T23). */
export const PIN_MAX_DAYS = 30;
export const PINS_MAX = 3;

/** Độ dài tối đa một từ/cụm từ cấm (grapheme), dùng ở trang admin và script nhập (T29, T33). */
export const WORD_MAX = 50;
