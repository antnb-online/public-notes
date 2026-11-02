import { describe, expect, it } from 'vitest';
import { graphemeLength } from '../../src/shared/text';

describe('graphemeLength', () => {
  it('đếm emoji ghép và chữ có dấu là 1', () => {
    expect(graphemeLength('')).toBe(0);
    expect(graphemeLength('abc')).toBe(3);
    expect(graphemeLength('👨‍👩‍👧')).toBe(1);
    expect(graphemeLength('👍🏽')).toBe(1);
    expect(graphemeLength('🇻🇳')).toBe(1);
    // "ệ" dạng tổ hợp (e + dấu mũ + dấu nặng) vẫn là 1
    expect(graphemeLength('ệ')).toBe(1);
    expect(graphemeLength('Việt Nam')).toBe(8);
  });
});
