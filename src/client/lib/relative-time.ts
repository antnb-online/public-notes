const rtf = new Intl.RelativeTimeFormat('vi', { numeric: 'always' });

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "vừa xong", "5 phút trước", "3 giờ trước", "2 ngày trước"; quá 30 ngày thì hiện ngày. */
export function formatRelative(ts: number, now = Date.now()) {
  const diff = now - ts;
  if (diff < MINUTE) return 'vừa xong';
  if (diff < HOUR) return rtf.format(-Math.floor(diff / MINUTE), 'minute');
  if (diff < DAY) return rtf.format(-Math.floor(diff / HOUR), 'hour');
  if (diff < 30 * DAY) return rtf.format(-Math.floor(diff / DAY), 'day');
  return new Date(ts).toLocaleDateString('vi-VN');
}
