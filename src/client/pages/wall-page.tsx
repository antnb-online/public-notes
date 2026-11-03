import { useLocation } from 'preact-iso';
import { useEffect, useState } from 'preact/hooks';
import type { Me } from '../../shared/types';
import { Composer } from '../components/composer';
import { Page, PagedFooter, Topbar } from '../components/layout';
import { Masonry } from '../components/masonry';
import { NoteCard } from '../components/note-card';
import { PromptBanner } from '../components/prompt-banner';
import { RefreshBar } from '../components/refresh-bar';
import { ApiError, api } from '../lib/api';
import { usePagedNotes } from '../lib/use-paged-notes';

export function WallPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [meError, setMeError] = useState('');
  const paging = usePagedNotes(api.wall);
  const { pinned, setPinned, notes, setNotes, loaded } = paging;
  const { route } = useLocation();

  useEffect(() => {
    api.me().then(
      (data) => {
        // Mật khẩu tạm: phải đổi trước khi làm gì khác (server cũng chặn mọi thao tác ghi).
        if (data.account?.must_change_password) route('/doi-mat-khau');
        else setMe(data);
      },
      (err: ApiError) => setMeError(err.message),
    );
  }, []);

  const empty = loaded && pinned.length === 0 && notes.length === 0;

  return (
    <Page>
      <Topbar me={me} />
      {meError && (
        <p role="alert" class="error center">
          {meError}
        </p>
      )}

      <PromptBanner />

      {me && (
        <Composer
          me={me}
          onCreated={(note) => (note.pinned ? setPinned : setNotes)((list) => [note, ...list])}
        />
      )}

      <RefreshBar notes={notes} onRefresh={paging.reload} />

      {pinned.length > 0 && (
        <section aria-label="Thông báo ghim">
          <Masonry
            items={pinned}
            keyOf={(n) => n.id}
            render={(n) => <NoteCard note={n} account={me?.account} />}
          />
        </section>
      )}

      {empty && <p class="empty">Tường còn trống. Dán tờ note đầu tiên cho cả nhà nhé! ✍️</p>}

      <section aria-label="Tường note">
        <Masonry
          items={notes}
          keyOf={(n) => n.id}
          render={(n) => <NoteCard note={n} account={me?.account} />}
        />
      </section>

      <PagedFooter paging={paging} />
    </Page>
  );
}
