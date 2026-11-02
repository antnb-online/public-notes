const segmenter = new Intl.Segmenter('vi', { granularity: 'grapheme' });

/** Độ dài theo grapheme: emoji ghép (👨‍👩‍👧, 👍🏽) và chữ có dấu đều tính là 1. */
export function graphemeLength(text: string) {
  return Array.from(segmenter.segment(text)).length;
}
