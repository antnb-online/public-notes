import type { Author } from '../../shared/types';

type Props = { nickname: string | null; avatarColor: string | null; author: Author | null };

/** Biệt danh + avatar (ẩn danh) hoặc tên + dấu ✓ (đăng với tên). */
export function Byline({ nickname, avatarColor, author }: Props) {
  if (author) {
    return (
      <span class="byline">
        <span class="byline-name">{author.display_name}</span>
        {author.verified && (
          <span class="verified" aria-label="Đã xác minh" title="Đã xác minh">
            ✓
          </span>
        )}
      </span>
    );
  }
  return (
    <span class="byline">
      <span class="avatar" style={{ background: avatarColor ?? undefined }} aria-hidden="true">
        {nickname?.charAt(0)}
      </span>
      <span class="byline-name">{nickname}</span>
    </span>
  );
}
