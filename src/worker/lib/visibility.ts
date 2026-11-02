import type { NoteColor } from '../../shared/constants';
import type { ViewNote } from '../../shared/types';

// Ai thấy note nào (dùng chung cho tường, lưu trữ, bình luận, ảnh).
// - Người khác: note `visible` có ảnh none/approved/rejected (rejected thì không trả ảnh).
// - Người đăng (cùng thiết bị): thêm note `pending` của mình, kèm nhãn.
// - Note bị ẩn/xoá/huỷ: không ai thấy. Super admin thấy tất cả — thêm ở T27.

/** Điều kiện SQL cho bảng `notes` đặt tên `n`; `?1` là device_id của người xem. */
export const NOTE_VISIBLE_SQL = `n.status = 'visible'
  AND (n.image_status IN ('none', 'approved', 'rejected') OR n.device_id = ?1)`;

/** Các cột cần để dựng note cho người xem; `?1` là device_id của người xem. */
export const NOTE_COLUMNS_SQL = `n.id, n.body, n.color, n.created_at, n.pinned_until,
  n.image_key, n.image_status, n.device_id = ?1 AS mine,
  d.nickname, d.avatar_color, a.display_name, a.active,
  (SELECT COUNT(*) FROM reactions r WHERE r.note_id = n.id AND r.type = 'heart') AS hearts,
  (SELECT COUNT(*) FROM comments cm WHERE cm.note_id = n.id AND cm.status = 'visible') AS comments,
  EXISTS (SELECT 1 FROM reactions r
          WHERE r.note_id = n.id AND r.device_id = ?1 AND r.type = 'heart') AS hearted_by_me
  FROM notes n
  JOIN devices d ON d.id = n.device_id
  LEFT JOIN accounts a ON a.id = n.author_account_id`;

export type NoteRow = {
  id: string;
  body: string;
  color: NoteColor;
  created_at: number;
  pinned_until: number | null;
  image_key: string | null;
  image_status: 'none' | 'pending' | 'approved' | 'rejected';
  mine: number;
  nickname: string;
  avatar_color: string;
  display_name: string | null;
  active: number | null;
  hearts: number;
  comments: number;
  hearted_by_me: number;
};

/** Dựng note trả cho client. Không bao giờ trả device_id hay image_key thô. */
export function toViewNote(row: NoteRow, now: number): ViewNote {
  const mine = row.mine === 1;
  const named = row.display_name !== null;
  return {
    id: row.id,
    body: row.body,
    color: row.color,
    created_at: row.created_at,
    pinned: row.pinned_until !== null && row.pinned_until > now,
    // Note "Đăng với tên" không kèm biệt danh, để không nối được biệt danh với người thật.
    nickname: named ? null : row.nickname,
    avatar_color: named ? null : row.avatar_color,
    author: named ? { display_name: row.display_name!, verified: row.active === 1 } : null,
    image_url:
      row.image_key && row.image_status !== 'rejected' ? `/api/images/${row.image_key}` : null,
    image_label:
      mine && (row.image_status === 'pending' || row.image_status === 'rejected')
        ? row.image_status
        : null,
    hearts: row.hearts,
    comments: row.comments,
    hearted_by_me: row.hearted_by_me === 1,
    mine,
  };
}
