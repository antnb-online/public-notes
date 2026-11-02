import type { NoteColor } from '../shared/constants';

// Tên app và bảng màu (PRD P0-12: không gắn thương hiệu, đặt trong file cấu hình).
export const APP_NAME = 'Tường giấy note';

/** Màu chữ trên giấy; đạt tương phản WCAG AA với mọi màu giấy (có test). */
export const TEXT_COLOR = '#1f2328';

export const PAPER_COLORS: Record<NoteColor, { background: string; label: string }> = {
  yellow: { background: '#fff4a8', label: 'Vàng' },
  pink: { background: '#ffd6e2', label: 'Hồng' },
  blue: { background: '#cfe8ff', label: 'Xanh dương' },
  green: { background: '#d5f3c8', label: 'Xanh lá' },
  orange: { background: '#ffdcb4', label: 'Cam' },
  purple: { background: '#e6d9ff', label: 'Tím' },
};
