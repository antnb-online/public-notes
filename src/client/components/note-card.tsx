import { useState } from 'preact/hooks';
import type { MeAccount, ViewNote } from '../../shared/types';
import { PAPER_COLORS, TEXT_COLOR } from '../config';
import { ApiError, api } from '../lib/api';
import { formatRelative } from '../lib/relative-time';
import { tiltFor } from '../lib/tilt';
import { Byline } from './byline';
import { Comments } from './comments';

const IMAGE_LABELS = { pending: 'Đang chờ duyệt', rejected: 'Ảnh không được duyệt' };

type Props = { note: ViewNote; readOnly?: boolean; account?: MeAccount | null };

/**
 * `readOnly`: note trong Lưu trữ — xem tim/bình luận, không thả tim hay bình luận thêm.
 * `account`: tài khoản định danh của người xem (để bình luận "Đăng với tên").
 */
export function NoteCard({ note, readOnly = false, account = null }: Props) {
  const [heart, setHeart] = useState({ on: note.hearted_by_me, count: note.hearts });
  const [commentCount, setCommentCount] = useState(note.comments);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [reported, setReported] = useState(false);

  async function toggleHeart() {
    const before = heart;
    const on = !before.on;
    // Cập nhật ngay, hoàn tác nếu server lỗi.
    setHeart({ on, count: before.count + (on ? 1 : -1) });
    setError('');
    try {
      const res = await api.heart(note.id, on);
      setHeart({ on: res.hearted_by_me, count: res.hearts });
    } catch (err) {
      setHeart(before);
      setError((err as ApiError).message);
    }
  }

  async function report() {
    if (!window.confirm('Báo cáo note này là không phù hợp?')) return;
    setError('');
    try {
      await api.report(note.id);
      setReported(true);
    } catch (err) {
      setError((err as ApiError).message);
    }
  }

  return (
    <article
      class={note.pinned ? 'note pinned' : 'note'}
      style={{
        background: PAPER_COLORS[note.color].background,
        color: TEXT_COLOR,
        '--tilt': `${tiltFor(note.id)}deg`,
      }}
    >
      <header class="note-head">
        <Byline nickname={note.nickname} avatarColor={note.avatar_color} author={note.author} />
        {note.pinned && <span class="pin">📌 Ghim</span>}
      </header>
      {note.body && <p class="note-body">{note.body}</p>}
      {note.image_url && (
        <img class="note-image" src={note.image_url} alt="Ảnh đính kèm" loading="lazy" />
      )}
      {note.image_label && <p class="label">{IMAGE_LABELS[note.image_label]}</p>}
      <footer class="note-foot">
        <button
          type="button"
          class="heart"
          aria-pressed={heart.on}
          disabled={readOnly}
          aria-label={`Thả tim (${heart.count})`}
          onClick={toggleHeart}
        >
          {heart.on ? '❤️' : '🤍'} {heart.count}
        </button>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          💬 {commentCount}
        </button>
        <span class="muted time">{formatRelative(note.created_at)}</span>
        {!readOnly && !note.mine && (
          <button
            type="button"
            class="report"
            disabled={reported}
            aria-label={reported ? 'Đã báo cáo' : 'Báo cáo'}
            title={reported ? 'Đã báo cáo' : 'Báo cáo note không phù hợp'}
            onClick={report}
          >
            ⚑
          </button>
        )}
      </footer>
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      {open && (
        <Comments
          noteId={note.id}
          readOnly={readOnly}
          account={account}
          onAdded={() => setCommentCount((n) => n + 1)}
        />
      )}
    </article>
  );
}
