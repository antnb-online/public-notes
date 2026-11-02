import { useEffect, useRef, useState } from 'preact/hooks';
import type { ViewNote } from '../../shared/types';
import { api } from '../lib/api';

type Props = { notes: ViewNote[]; onRefresh: () => Promise<void> };

/**
 * Không cập nhật realtime (P0-12): khi quay lại tab chỉ báo "Có N note mới",
 * người dùng bấm mới nạp lại — tường không tự nhảy khi đang đọc.
 */
export function RefreshBar({ notes, onRefresh }: Props) {
  const [fresh, setFresh] = useState(0);
  // Mốc: note mới nhất của người khác đang hiện (note của mình không được đếm).
  // Tăng mỗi lần làm mới; kết quả kiểm tra gửi trước đó (về muộn) bị bỏ qua.
  const round = useRef(0);
  // Giữ trong ref để listener (gắn một lần) luôn đọc mốc mới nhất.
  const latest = useRef(0);
  latest.current = notes.reduce(
    (max, n) => (!n.mine && n.created_at > max ? n.created_at : max),
    0,
  );

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const sent = round.current;
      api.since(latest.current).then(
        (res) => sent === round.current && setFresh(res.count),
        () => {}, // Lỗi mạng lúc quay lại tab: bỏ qua, người dùng vẫn bấm "Làm mới" được.
      );
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  async function refresh() {
    round.current++;
    setFresh(0);
    await onRefresh();
    window.scrollTo?.({ top: 0 });
  }

  return (
    <div class="refresh-bar">
      {fresh > 0 && (
        <button type="button" class="fresh" onClick={refresh}>
          Có {fresh} note mới
        </button>
      )}
      <button type="button" onClick={refresh}>
        Làm mới
      </button>
    </div>
  );
}
