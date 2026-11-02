import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/shared/password';

describe('password', () => {
  it('băm đúng định dạng, 100000 vòng, salt ngẫu nhiên', async () => {
    const a = await hashPassword('mat khau chung');
    const b = await hashPassword('mat khau chung');
    expect(a).toMatch(/^pbkdf2-sha256\$100000\$[\w-]{22}\$[\w-]{43}$/);
    expect(a).not.toBe(b);
  });

  it('kiểm đúng / sai mật khẩu', async () => {
    const stored = await hashPassword('ca phe sua da');
    expect(await verifyPassword('ca phe sua da', stored)).toBe(true);
    expect(await verifyPassword('ca phe sua', stored)).toBe(false);
  });

  it('chuỗi lưu hỏng hoặc vượt 100000 vòng → false', async () => {
    const stored = await hashPassword('x');
    expect(await verifyPassword('x', 'rac')).toBe(false);
    expect(await verifyPassword('x', stored.replace('$100000$', '$200000$'))).toBe(false);
    expect(await verifyPassword('x', stored.replace('pbkdf2-sha256', 'md5'))).toBe(false);
  });
});
