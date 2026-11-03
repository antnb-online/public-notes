// Dữ liệu API trả cho client (Worker dựng, client hiển thị).
import type { NoteColor } from './constants';

export type Author = { display_name: string; verified: boolean };

export type ViewNote = {
  id: string;
  body: string;
  color: NoteColor;
  created_at: number;
  pinned: boolean;
  /** null khi note "Đăng với tên" — khi đó có `author`. */
  nickname: string | null;
  avatar_color: string | null;
  author: Author | null;
  image_url: string | null;
  /** Chỉ có trên note của chính mình. */
  image_label: 'pending' | 'rejected' | null;
  hearts: number;
  comments: number;
  hearted_by_me: boolean;
  mine: boolean;
};

export type ViewComment = {
  id: string;
  body: string;
  created_at: number;
  nickname: string | null;
  avatar_color: string | null;
  author: Author | null;
  mine: boolean;
};

export type WallPage = { pinned: ViewNote[]; notes: ViewNote[]; next_cursor: string | null };

export type MeAccount = {
  display_name: string;
  role: 'identified' | 'super_admin';
  must_change_password: boolean;
};

export type Me = { nickname: string; avatar_color: string; account: MeAccount | null };

/** GET /api/meta: câu hỏi tuần đang hiệu lực và bộ đếm. */
export type Meta = { prompt: string | null; stats: { notes: number; contributors: number } };

/** Kết quả POST /api/notes. */
export type CreatedNote = Pick<ViewNote, 'id' | 'body' | 'color' | 'created_at'> & {
  image_status: 'none' | 'pending' | 'approved';
};
