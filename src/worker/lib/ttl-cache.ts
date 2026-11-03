/**
 * Cache một giá trị trong bộ nhớ isolate, nạp lại sau `ttlMs`. Lần nạp lỗi không được giữ lại.
 * Mỗi isolate có cache riêng, nên thay đổi có hiệu lực chậm nhất sau `ttlMs`.
 */
export function ttlCache<A, T>(ttlMs: number, load: (arg: A) => Promise<T>) {
  let entry: { value: Promise<T>; expires: number } | null = null;
  const get = (arg: A, now = Date.now()) => {
    if (!entry || now >= entry.expires) {
      const value = load(arg);
      const current = { value, expires: now + ttlMs };
      entry = current;
      value.catch(() => {
        if (entry === current) entry = null;
      });
    }
    return entry.value;
  };
  /** Bỏ giá trị đang giữ (chỉ trong isolate này), lần gọi sau nạp lại. */
  get.clear = () => {
    entry = null;
  };
  return get;
}
