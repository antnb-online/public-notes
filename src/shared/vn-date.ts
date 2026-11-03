// Ngày theo giờ Việt Nam (UTC+7, không có giờ mùa hè) cho hạn ghim thông báo.

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ngày 'YYYY-MM-DD' theo giờ VN, cách hôm nay `addDays` ngày. */
export function vnDate(now: number, addDays = 0) {
  return new Date(now + VN_OFFSET_MS + addDays * DAY_MS).toISOString().slice(0, 10);
}

/** Hết ngày `date` theo giờ VN (= 00:00 ngày hôm sau, epoch ms); null nếu không đúng dạng ngày. */
export function vnEndOfDay(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const start = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(start) || new Date(start).toISOString().slice(0, 10) !== date) return null;
  return start + DAY_MS - VN_OFFSET_MS;
}

/** Đầu ngày `date` theo giờ VN (00:00 VN, epoch ms); null nếu không đúng dạng ngày. */
export function vnStartOfDay(date: string) {
  const end = vnEndOfDay(date);
  return end === null ? null : end - DAY_MS;
}
