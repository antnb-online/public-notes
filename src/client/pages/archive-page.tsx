import { Page, PagedFooter, Topbar } from '../components/layout';
import { Masonry } from '../components/masonry';
import { NoteCard } from '../components/note-card';
import { api } from '../lib/api';
import { usePagedNotes } from '../lib/use-paged-notes';

// Q3 chưa chốt → mặc định note trong Lưu trữ chỉ đọc (không tim/bình luận mới).
export function ArchivePage() {
  const paging = usePagedNotes(api.archive);
  const { notes, loaded } = paging;

  return (
    <Page>
      <Topbar />
      <p class="muted center">
        Note quá 14 ngày được cất vào đây. Chỉ xem, không thả tim hay bình luận thêm.
      </p>
      {loaded && notes.length === 0 && <p class="empty">Lưu trữ chưa có note nào.</p>}
      <section aria-label="Lưu trữ">
        <Masonry items={notes} keyOf={(n) => n.id} render={(n) => <NoteCard note={n} readOnly />} />
      </section>
      <PagedFooter paging={paging} />
    </Page>
  );
}
