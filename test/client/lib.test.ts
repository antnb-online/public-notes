import { describe, expect, it } from 'vitest';
import { PAPER_COLORS, TEXT_COLOR } from '../../src/client/config';
import { splitColumns, columnCount } from '../../src/client/components/masonry';
import { checkImage } from '../../src/client/lib/image-check';
import { formatRelative } from '../../src/client/lib/relative-time';
import { tiltFor } from '../../src/client/lib/tilt';
import { NOTE_COLORS } from '../../src/shared/constants';

// Độ tương phản WCAG 2.x giữa hai màu hex.
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('bảng màu giấy', () => {
  it('đủ 6 màu, chữ đạt tương phản WCAG AA (≥ 4.5) trên mọi màu', () => {
    expect(Object.keys(PAPER_COLORS).sort()).toEqual([...NOTE_COLORS].sort());
    for (const color of NOTE_COLORS) {
      expect(contrast(PAPER_COLORS[color].background, TEXT_COLOR)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('tiltFor', () => {
  it('ổn định theo id, nằm trong −3..3 độ, các id khác nhau nghiêng khác nhau', () => {
    const ids = Array.from({ length: 50 }, (_, i) => `note-${i}`);
    for (const id of ids) {
      expect(tiltFor(id)).toBe(tiltFor(id));
      expect(Math.abs(tiltFor(id))).toBeLessThanOrEqual(3);
    }
    expect(new Set(ids.map(tiltFor)).size).toBeGreaterThan(10);
  });
});

describe('masonry', () => {
  it('số cột theo bề rộng: 1 cột dưới 520px', () => {
    expect(columnCount(360)).toBe(1);
    expect(columnCount(519)).toBe(1);
    expect(columnCount(600)).toBe(2);
    expect(columnCount(1000)).toBe(3);
    expect(columnCount(1400)).toBe(4);
  });

  it('nạp thêm trang không xáo vị trí note đã có', () => {
    const page1 = Array.from({ length: 30 }, (_, i) => i);
    const page2 = Array.from({ length: 30 }, (_, i) => 30 + i);
    const before = splitColumns(page1, 3);
    const after = splitColumns([...page1, ...page2], 3);
    before.forEach((column, k) => expect(after[k]!.slice(0, column.length)).toEqual(column));
  });
});

describe('formatRelative', () => {
  const now = Date.UTC(2026, 10, 2, 5, 0, 0);
  it('hiện thời gian tương đối tiếng Việt', () => {
    expect(formatRelative(now - 10_000, now)).toBe('vừa xong');
    expect(formatRelative(now - 5 * 60_000, now)).toBe('5 phút trước');
    expect(formatRelative(now - 3 * 3_600_000, now)).toBe('3 giờ trước');
    expect(formatRelative(now - 2 * 86_400_000, now)).toBe('2 ngày trước');
  });
});

describe('checkImage', () => {
  const file = (size: number, type: string) => new File([new Uint8Array(size)], 'anh', { type });
  it('chặn ảnh > 5MB và sai loại trước khi gửi', () => {
    expect(checkImage(file(6 * 1024 * 1024, 'image/jpeg'))).toMatch(/5MB/);
    expect(checkImage(file(100, 'image/svg+xml'))).toMatch(/JPG, PNG, WebP hoặc GIF/);
    expect(checkImage(file(100, 'text/html'))).toMatch(/JPG/);
    expect(checkImage(file(5 * 1024 * 1024, 'image/png'))).toBeNull();
    expect(checkImage(file(100, 'image/webp'))).toBeNull();
  });
});
