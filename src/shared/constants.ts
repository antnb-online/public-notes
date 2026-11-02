// Dùng chung client + worker. Mã hex của màu giấy nằm ở client/config.ts.

export const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

// Q2 (chưa chốt): mặc định 300 / 200 ký tự, đếm theo grapheme.
export const NOTE_MAX = 300;
export const COMMENT_MAX = 200;

export const NOTES_PER_HOUR = 10;
