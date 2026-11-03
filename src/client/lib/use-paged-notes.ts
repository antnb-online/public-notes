import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { ViewNote } from '../../shared/types';
import type { ApiError } from './api';

type Page = { pinned?: ViewNote[]; notes: ViewNote[]; next_cursor: string | null };

/** Nạp note theo trang (tường, lưu trữ) và cuộn vô hạn qua phần tử `sentinel` ở cuối danh sách. */
export function usePagedNotes(fetchPage: (cursor: string | null) => Promise<Page>) {
  const [pinned, setPinned] = useState<ViewNote[]>([]);
  const [notes, setNotes] = useState<ViewNote[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sentinel = useRef<HTMLDivElement>(null);
  // Trạng thái nạp trang giữ trong ref để observer luôn đọc giá trị mới nhất (không bị closure cũ).
  const paging = useRef({ busy: false, cursor: null as string | null, done: false });
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const loadMore = useCallback(async () => {
    const state = paging.current;
    if (state.busy || state.done) return;
    state.busy = true;
    setLoading(true);
    setError('');
    try {
      const page = await fetchRef.current(state.cursor);
      if (state.cursor === null) setPinned(page.pinned ?? []);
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

  /** Nạp lại từ trang đầu (nút "Làm mới"). */
  const reload = useCallback(async () => {
    const state = paging.current;
    if (state.busy) return;
    state.cursor = null;
    state.done = false;
    setNotes([]);
    setLoaded(false);
    await loadMore();
  }, [loadMore]);

  // Mỗi cursor mới tạo observer mới, nên nếu khung vẫn còn thấy đáy sau khi nạp,
  // trang tiếp theo được nạp luôn.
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

  return { pinned, setPinned, notes, setNotes, loaded, loading, error, loadMore, reload, sentinel };
}

export type PagedNotes = ReturnType<typeof usePagedNotes>;
