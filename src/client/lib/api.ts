import type { NoteColor } from '../../shared/constants';
import type {
  CreatedNote,
  Me,
  MeAccount,
  Meta,
  ViewComment,
  ViewNote,
  WallPage,
} from '../../shared/types';

export type AdminSummary = { pending_images: number; reported_notes: number };
export type WeeklyPrompt = { id: string; text: string; active_from: number };
export type AdminAccount = {
  id: string;
  username: string;
  display_name: string;
  role: 'identified' | 'super_admin';
  active: boolean;
  must_change_password: boolean;
  created_at: number;
};
export type ReportedNote = {
  id: string;
  body: string;
  created_at: number;
  author: string;
  pinned: boolean;
  reports: number;
  image_url: string | null;
};
export type PendingImage = {
  key: string;
  note_id: string;
  body: string;
  created_at: number;
  author: string;
  url: string;
};

/** Lỗi API với thông điệp tiếng Việt từ server (hoặc thông điệp chung khi mất mạng). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, 'network', 'Không kết nối được, thử lại nhé');
  }
  const body = (await res.json().catch(() => null)) as
    (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'unknown',
      body?.error?.message ?? 'Có lỗi, thử lại nhé',
    );
  }
  return body as T;
}

const sendJson = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export const api = {
  me: () => request<Me>('/me'),
  meta: () => request<Meta>('/meta'),
  adminSummary: () => request<AdminSummary>('/admin/summary'),
  adminImages: () => request<{ images: PendingImage[] }>('/admin/images'),
  adminReports: () => request<{ notes: ReportedNote[] }>('/admin/reports'),
  decideReport: (id: string, restore: boolean) =>
    request<{ ok: true }>(`/admin/reports/${id}/${restore ? 'restore' : 'delete'}`, {
      method: 'POST',
    }),
  adminAccounts: () => request<{ accounts: AdminAccount[] }>('/admin/accounts'),
  createAccount: (username: string, display_name: string) =>
    request<{ id: string; username: string; temp_password: string }>(
      '/admin/accounts',
      sendJson('POST', { username, display_name }),
    ),
  revokeAccount: (id: string) =>
    request<{ ok: true }>(`/admin/accounts/${id}/revoke`, { method: 'POST' }),
  resetAccountPassword: (id: string) =>
    request<{ temp_password: string }>(`/admin/accounts/${id}/reset-password`, {
      method: 'POST',
    }),
  adminWords: () => request<{ words: string[] }>('/admin/words'),
  addWords: (text: string) =>
    request<{ added: number; skipped: number }>('/admin/words', sendJson('POST', { text })),
  deleteWord: (word: string) =>
    request<{ ok: true }>('/admin/words/delete', sendJson('POST', { word })),
  adminPrompts: () => request<{ prompts: WeeklyPrompt[] }>('/admin/prompt'),
  setPrompt: (text: string, active_from: string) =>
    request<WeeklyPrompt>('/admin/prompt', sendJson('POST', { text, active_from })),
  moderate: (path: string) => request<{ ok: true }>(`/admin/${path}`, { method: 'POST' }),
  decideImage: (key: string, approve: boolean) =>
    request<{ ok: true }>(`/admin/images/${key}/${approve ? 'approve' : 'reject'}`, {
      method: 'POST',
    }),
  login: (username: string, password: string) =>
    request<MeAccount>('/login', sendJson('POST', { username, password })),
  logout: () => request<null>('/logout', { method: 'POST' }),
  changePassword: (current_password: string, new_password: string) =>
    request<null>('/password', sendJson('POST', { current_password, new_password })),
  wall: (cursor?: string | null) =>
    request<WallPage>(cursor ? `/wall?cursor=${encodeURIComponent(cursor)}` : '/wall'),
  since: (ts: number) => request<{ count: number }>(`/wall/since?ts=${ts}`),
  archive: (cursor?: string | null) =>
    request<{ notes: ViewNote[]; next_cursor: string | null }>(
      cursor ? `/archive?cursor=${encodeURIComponent(cursor)}` : '/archive',
    ),
  createNote: (data: {
    body: string;
    color: NoteColor;
    image_key?: string;
    as_identity?: boolean;
    pin_until?: string;
  }) => request<CreatedNote>('/notes', sendJson('POST', data)),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ key: string; url: string }>('/images', { method: 'POST', body: form });
  },
  heart: (noteId: string, on: boolean) =>
    request<{ hearts: number; hearted_by_me: boolean }>(`/notes/${noteId}/reactions`, {
      method: on ? 'POST' : 'DELETE',
    }),
  report: (noteId: string) =>
    request<{ reported: true }>(`/notes/${noteId}/reports`, { method: 'POST' }),
  comments: (noteId: string) => request<{ comments: ViewComment[] }>(`/notes/${noteId}/comments`),
  addComment: (noteId: string, body: string, as_identity = false) =>
    request<ViewComment>(`/notes/${noteId}/comments`, sendJson('POST', { body, as_identity })),
};
