import { describe, expect, it } from 'vitest';
import { createMatcher, normalize } from '../../src/shared/profanity';

// Danh sách giả cho test; danh sách thật của chủ sản phẩm không commit.
const WORDS = ['bậy', 'đểu', 'khốn nạn', 'chó má', 'dm', 'cút xéo', 'giẻ rách', 'quỷ sứ', 'phét'];
const hasBanned = createMatcher(WORDS);

describe('normalize', () => {
  it('chữ thường, NFC, tách token, giữ cả dạng có dấu và bỏ dấu', () => {
    expect(normalize('  Đểu   QUÁ! ')).toEqual([
      { accented: 'đểu', plain: 'deu', marked: true },
      { accented: 'quá', plain: 'qua', marked: true },
    ]);
    // Dạng tổ hợp (NFD) cho cùng kết quả với dạng dựng sẵn.
    expect(normalize('đểu')).toEqual(normalize('đểu'));
  });

  it('đ không tính là dấu', () => {
    expect(normalize('đi')).toEqual([{ accented: 'đi', plain: 'di', marked: false }]);
  });

  it('bỏ ký tự chèn, gộp chữ lặp, đổi teencode, ghép chữ cách', () => {
    expect(normalize('đ.ể-u_u*u').map((t) => t.accented)).toEqual(['đểu']);
    expect(normalize('jẻ wá fét zui kút').map((t) => t.accented)).toEqual([
      'giẻ',
      'quá',
      'phét',
      'dui',
      'cút',
    ]);
    expect(normalize('khó').map((t) => t.accented)).toEqual(['khó']);
    expect(normalize('c h ó m á ơi').map((t) => t.accented)).toEqual(['chómá', 'ơi']);
  });

  it('câu rỗng hoặc chỉ có ký hiệu → không có token', () => {
    expect(normalize('')).toEqual([]);
    expect(normalize('!!! ... 😀 ---')).toEqual([]);
  });
});

describe('createMatcher: bắt biến thể', () => {
  const positives = [
    'bậy',
    'nói bậy quá',
    'BẬY',
    'Bậy!',
    '(bậy)',
    'đồ đểu',
    'đểu.',
    'đ.ể.u',
    'đ-ể-u',
    'đ_ể_u',
    'đ*ể*u',
    'đểuuuuu',
    'đểểểu',
    'đ ể u',
    'deu', // gõ không dấu
    'dEU',
    'thằng khốn nạn',
    'khốn   nạn',
    'khốnnạn',
    'khon nan',
    'k.h.ố.n n.ạ.n',
    'khốn\nnạn',
    'chó má',
    'chó.má',
    'c h ó m á',
    'cho ma',
    'dm',
    'DM luôn',
    'd.m',
    'd m',
    'đm', // đ không tính là dấu → so dạng bỏ dấu
    'cút xéo',
    'kút xéo',
    'cút xéooo',
    'giẻ rách',
    'jẻ rách',
    'quỷ sứ',
    'wỷ sứ',
    'phét',
    'fét',
    'nói phét à',
    'bậy', // "bậy" dạng NFD
    'đểu😀',
  ];
  it.each(positives)('bắt: %s', (text) => {
    expect(hasBanned(text)).toBe(true);
  });
});

describe('createMatcher: không bắt nhầm câu bình thường', () => {
  const negatives = [
    'bày tỏ cảm xúc', // "bày" và "bậy" cùng dạng bỏ dấu nhưng khác dấu
    'bảy giờ sáng',
    'đều đặn mỗi ngày',
    'khó mà làm được', // k trước h không đổi thành c
    'chó cưng nhà mình',
    'mẹ mình ở quê',
    'admin hỗ trợ', // "dm" chỉ là chuỗi con
    'dmc',
    'phết bơ lên bánh',
    'con quỷ nhỏ', // chỉ cấm cụm "quỷ sứ"
    'giẻ lau bàn',
    'cút bắt', // chỉ cấm cụm "cút xéo"
    'khốn khổ',
    'nạn nhân',
    'chợ má', // khác dấu
    'xéo xắt',
    'Chào cả nhà, hôm nay trời đẹp ☀️',
    '',
    '...',
  ];
  it.each(negatives)('không bắt: %s', (text) => {
    expect(hasBanned(text)).toBe(false);
  });

  it('gõ không dấu trùng dạng bỏ dấu của từ cấm thì bị bắt (đánh đổi đã chấp nhận, D22)', () => {
    expect(hasBanned('bay')).toBe(true);
  });

  it('danh sách rỗng hoặc có dòng trống không bắt gì', () => {
    expect(createMatcher([])('bậy')).toBe(false);
    expect(createMatcher(['', '  ', '...'])('xin chào')).toBe(false);
  });

  it('từ cấm nhập không dấu bắt cả bản có dấu', () => {
    const plainList = createMatcher(['deu']);
    expect(plainList('đểu')).toBe(true);
    expect(plainList('đều')).toBe(true);
  });
});
