const segmenter = new Intl.Segmenter('vi', { granularity: 'grapheme' });

/** Độ dài theo grapheme: emoji ghép (👨‍👩‍👧, 👍🏽) và chữ có dấu đều tính là 1. */
export function graphemeLength(text: string) {
  return Array.from(segmenter.segment(text)).length;
}

/** Chuẩn hoá từ cấm giống lúc so khớp: NFC, chữ thường, gộp khoảng trắng. */
export const normalizeWord = (raw: string) =>
  raw.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
