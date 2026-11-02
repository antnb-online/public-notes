import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Me, ViewNote } from '../../shared/types';
import { Byline } from '../components/byline';
import { Composer } from '../components/composer';
import { Masonry } from '../components/masonry';
import { NoteCard } from '../components/note-card';
import { APP_NAME } from '../config';
import { ApiError, api } from '../lib/api';

export function WallPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [pinned, setPinned] = useState<ViewNote[]>([]);
  const [notes, setNotes] = useState<ViewNote[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sentinel = useRef<HTMLDivElement>(null);
  // Trạng thái nạp trang giữ trong ref để observer luôn đọc giá trị mới nhất (không bị closure cũ).
  const paging = useRef({ busy: false, cursor: null as string | null, done: false });

  useEffect(() => {
    api.me().then(setMe, (err: ApiError) => setError(err.message));
  }, []);

  const loadMore = useCallback(async () => {
    const state = paging.current;
    if (state.busy || state.done) return;
    state.busy = true;
    setLoading(true);
    setError('');
    try {
      const page = await api.wall(state.cursor);
      if (state.cursor === null) setPinned(page.pinned);
      setNotes((list) => [...list, ...page.notes]);
      state.cursor = page.next_cursor;
      state.done = page.next_cursor === null;
      setCursor(page.next_cursor);
      setLoaded(true);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      state.busy = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMore();
  }, [loadMore]);

  // Cuộn vô hạn: tới gần cuối thì nạp trang sau. Mỗi cursor mới tạo observer mới,
  // nên nếu khung vẫn còn thấy đáy sau khi nạp, trang tiếp theo được nạp luôn.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => entry!.isIntersecting && void loadMore(),
      { rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [cursor, loadMore]);

  const empty = loaded && pinned.length === 0 && notes.length === 0;

  return (
    <div class="page">
      <header class="topbar">
        <h1>{APP_NAME}</h1>
        {me && (
          <p class="whoami">
            Bạn là <Byline nickname={me.nickname} avatarColor={me.avatar_color} author={null} />
          </p>
        )}
      </header>

      {me && <Composer me={me} onCreated={(note) => setNotes((list) => [note, ...list])} />}

      {pinned.length > 0 && (
        <section aria-label="Thông báo ghim">
          <Masonry items={pinned} keyOf={(n) => n.id} render={(n) => <NoteCard note={n} />} />
        </section>
      )}

      {empty && <p class="empty">Tường còn trống. Dán tờ note đầu tiên cho cả nhà nhé! ✍️</p>}

      <section aria-label="Tường note">
        <Masonry items={notes} keyOf={(n) => n.id} render={(n) => <NoteCard note={n} />} />
      </section>

      <div ref={sentinel} />
      {loading && <p class="muted center">Đang tải…</p>}
      {error && (
        <p role="alert" class="error center">
          {error}{' '}
          <button type="button" onClick={() => void loadMore()}>
            Thử lại
          </button>
        </p>
      )}
    </div>
  );
}
