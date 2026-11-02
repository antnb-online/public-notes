import { useEffect, useState } from 'preact/hooks';
import { COMMENT_MAX } from '../../shared/constants';
import { graphemeLength } from '../../shared/text';
import type { ViewComment } from '../../shared/types';
import { ApiError, api } from '../lib/api';
import { formatRelative } from '../lib/relative-time';
import { Byline } from './byline';

type Props = { noteId: string; readOnly: boolean; onAdded: () => void };

export function Comments({ noteId, readOnly, onAdded }: Props) {
  const [items, setItems] = useState<ViewComment[] | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .comments(noteId)
      .then((res) => setItems(res.comments))
      .catch((err: ApiError) => setError(err.message));
  }, [noteId]);

  const length = graphemeLength(text.trim());

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const comment = await api.addComment(noteId, text);
      setItems((list) => [...(list ?? []), comment]);
      setText('');
      onAdded();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="comments">
      {items === null && !error && <p class="muted">Đang tải bình luận…</p>}
      {items?.length === 0 && <p class="muted">Chưa có bình luận nào.</p>}
      <ul>
        {items?.map((c) => (
          <li key={c.id}>
            <Byline nickname={c.nickname} avatarColor={c.avatar_color} author={c.author} />
            <span class="muted"> · {formatRelative(c.created_at)}</span>
            <p class="comment-body">{c.body}</p>
          </li>
        ))}
      </ul>
      {readOnly && error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      {!readOnly && (
        <form onSubmit={submit}>
          <textarea
            aria-label="Viết bình luận"
            placeholder="Viết bình luận…"
            rows={2}
            value={text}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <div class="row">
            <span class={length > COMMENT_MAX ? 'counter over' : 'counter'}>
              {length}/{COMMENT_MAX}
            </span>
            <button type="submit" disabled={busy || length === 0 || length > COMMENT_MAX}>
              Gửi
            </button>
          </div>
          {error && (
            <p role="alert" class="error">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
