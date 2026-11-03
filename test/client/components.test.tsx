import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { LocationProvider } from 'preact-iso';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer } from '../../src/client/components/composer';
import { NoteCard } from '../../src/client/components/note-card';
import { PromptBanner } from '../../src/client/components/prompt-banner';
import { ArchivePage } from '../../src/client/pages/archive-page';
import { WallPage } from '../../src/client/pages/wall-page';
import type { Me, ViewNote } from '../../src/shared/types';
import { vnDate } from '../../src/shared/vn-date';

const me: Me = { nickname: 'Mèo Xanh', avatar_color: '#2b6cb0', account: null };

const note = (over: Partial<ViewNote> = {}): ViewNote => ({
  id: 'n1',
  body: '<script>alert(1)</script>',
  color: 'yellow',
  created_at: Date.now(),
  pinned: false,
  nickname: 'Cáo Vàng',
  avatar_color: '#c0392b',
  author: null,
  image_url: null,
  image_label: null,
  hearts: 2,
  comments: 0,
  hearted_by_me: false,
  mine: false,
  ...over,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Composer', () => {
  it('lỗi server hiện tiếng Việt, ô nhập giữ nguyên chữ', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(429, {
        error: { code: 'rate_limited', message: 'Bạn đăng hơi nhanh, nghỉ chút rồi đăng tiếp nhé' },
      }),
    );
    const onCreated = vi.fn();
    render(<Composer me={me} onCreated={onCreated} />);
    const box = screen.getByLabelText('Nội dung note') as HTMLTextAreaElement;
    fireEvent.input(box, { target: { value: 'Chào cả nhà' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dán lên tường' }));

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Bạn đăng hơi nhanh, nghỉ chút rồi đăng tiếp nhé',
    );
    expect(box.value).toBe('Chào cả nhà');
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('đếm ký tự theo grapheme; quá 300 thì không gửi được', () => {
    render(<Composer me={me} onCreated={vi.fn()} />);
    const box = screen.getByLabelText('Nội dung note');
    fireEvent.input(box, { target: { value: '👨‍👩‍👧👍🏽' } });
    expect(screen.getByText('2/300')).toBeTruthy();
    fireEvent.input(box, { target: { value: 'a'.repeat(301) } });
    expect(screen.getByText('301/300')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dán lên tường' })).toHaveProperty('disabled', true);
  });

  it('gửi thành công → báo note mới cho tường và xoá ô nhập', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(201, { id: 'x', body: 'Xin chào', color: 'pink', image_status: 'none', created_at: 1 }),
    );
    const onCreated = vi.fn();
    render(<Composer me={me} onCreated={onCreated} />);
    const box = screen.getByLabelText('Nội dung note') as HTMLTextAreaElement;
    fireEvent.input(box, { target: { value: 'Xin chào' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dán lên tường' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(onCreated.mock.calls[0]![0]).toMatchObject({
      id: 'x',
      body: 'Xin chào',
      nickname: 'Mèo Xanh',
      mine: true,
      hearts: 0,
    });
    expect(box.value).toBe('');
    // Không có tài khoản → không có lựa chọn đăng với tên
    expect(screen.queryByLabelText(/Đăng với tên/)).toBeNull();
  });

  it('người định danh: mặc định ẩn danh; tích "Đăng với tên" thì gửi as_identity và hiện tên', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        json(201, { id: 'x', body: 'Hi', color: 'pink', image_status: 'none', created_at: 1 }),
      );
    const onCreated = vi.fn();
    const named: Me = {
      ...me,
      account: { display_name: 'Chị Lan', role: 'identified', must_change_password: false },
    };
    render(<Composer me={named} onCreated={onCreated} />);
    const box = screen.getByLabelText('Nội dung note');
    const sent = (i: number) => JSON.parse(String(fetchSpy.mock.calls[i]![1]!.body));

    fireEvent.input(box, { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dán lên tường' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(sent(0).as_identity).toBe(false);
    expect(onCreated.mock.calls[0]![0]).toMatchObject({ author: null, nickname: 'Mèo Xanh' });

    fireEvent.click(screen.getByLabelText(/Đăng với tên/));
    fireEvent.input(box, { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dán lên tường' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(2));
    expect(sent(1).as_identity).toBe(true);
    expect(onCreated.mock.calls[1]![0]).toMatchObject({
      author: { display_name: 'Chị Lan', verified: true },
      nickname: null,
    });
    // Đăng xong trở lại mặc định ẩn danh
    expect((screen.getByLabelText(/Đăng với tên/) as HTMLInputElement).checked).toBe(false);
  });

  it('ghim chỉ có khi đăng với tên; gửi pin_until và báo note ghim', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        json(201, { id: 'p', body: 'Họp', color: 'blue', image_status: 'none', created_at: 1 }),
      );
    const onCreated = vi.fn();
    const named: Me = {
      ...me,
      account: { display_name: 'Chị Lan', role: 'identified', must_change_password: false },
    };
    render(<Composer me={named} onCreated={onCreated} />);
    expect(screen.queryByLabelText(/Ghim lên đầu tường/)).toBeNull();
    fireEvent.click(screen.getByLabelText(/Đăng với tên/));
    fireEvent.click(screen.getByLabelText(/Ghim lên đầu tường/));
    const date = screen.getByLabelText(/tới hết ngày/) as HTMLInputElement;
    expect(date.value).toBe(vnDate(Date.now(), 7));
    const until = vnDate(Date.now(), 3);
    fireEvent.input(date, { target: { value: until } });

    fireEvent.input(screen.getByLabelText('Nội dung note'), { target: { value: 'Họp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dán lên tường' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchSpy.mock.calls[0]![1]!.body))).toMatchObject({
      as_identity: true,
      pin_until: until,
    });
    expect(onCreated.mock.calls[0]![0]).toMatchObject({ pinned: true });
  });

  it('ảnh 6MB bị chặn ngay, không gọi server', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<Composer me={me} onCreated={vi.fn()} />);
    const input = screen.getByLabelText('Đính ảnh') as HTMLInputElement;
    const big = new File([new Uint8Array(6 * 1024 * 1024)], 'to.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [big] } });
    expect(screen.getByRole('alert').textContent).toMatch(/5MB/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('NoteCard', () => {
  it('hiện nội dung dạng chữ thuần (không chạy HTML)', () => {
    const { container } = render(<NoteCard note={note()} />);
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy();
    expect(screen.getByText('Cáo Vàng')).toBeTruthy();
  });

  it('note đăng với tên hiện tên và dấu ✓', () => {
    render(
      <NoteCard
        note={note({
          nickname: null,
          avatar_color: null,
          author: { display_name: 'Chị Lan', verified: true },
        })}
      />,
    );
    expect(screen.getByText('Chị Lan')).toBeTruthy();
    expect(screen.getByLabelText('Đã xác minh')).toBeTruthy();
  });

  it('nhãn chờ duyệt trên note của mình', () => {
    render(<NoteCard note={note({ mine: true, image_label: 'pending' })} />);
    expect(screen.getByText('Đang chờ duyệt')).toBeTruthy();
  });

  it('thả tim cập nhật ngay, server lỗi thì hoàn tác', async () => {
    let fail: (r: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise((resolve) => (fail = resolve)));
    render(<NoteCard note={note()} />);
    const button = screen.getByRole('button', { name: /Thả tim/ });
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.textContent).toContain('3');

    fail(
      json(409, {
        error: { code: 'note_closed', message: 'Note này không nhận tim hay bình luận nữa' },
      }),
    );
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('false'));
    expect(button.textContent).toContain('2');
  });

  it('báo cáo: hỏi xác nhận, gửi rồi khoá nút; note của mình hay lưu trữ thì không có nút', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { reported: true }));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    render(<NoteCard note={note()} />);
    const button = screen.getByRole('button', { name: /Báo cáo/ });
    fireEvent.click(button);
    expect(fetchSpy).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(button.getAttribute('aria-label')).toBe('Đã báo cáo'));
    expect(fetchSpy).toHaveBeenCalledWith('/api/notes/n1/reports', { method: 'POST' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    cleanup();

    render(<NoteCard note={note({ mine: true })} />);
    expect(screen.queryByRole('button', { name: /Báo cáo/ })).toBeNull();
    cleanup();
    render(<NoteCard note={note()} readOnly />);
    expect(screen.queryByRole('button', { name: /Báo cáo/ })).toBeNull();
  });
});

describe('Menu quản trị trên thẻ note', () => {
  const boss = { display_name: 'Sếp', role: 'super_admin', must_change_password: false } as const;

  it('chỉ super admin thấy; ẩn note hỏi xác nhận rồi thay thẻ bằng thông báo', async () => {
    render(<NoteCard note={note()} account={{ ...boss, role: 'identified' }} />);
    expect(screen.queryByLabelText('Quản trị')).toBeNull();
    cleanup();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { ok: true }));
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    render(<NoteCard note={note({ image_url: '/api/images/k' })} account={boss} />);
    fireEvent.click(screen.getByLabelText('Quản trị'));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá ảnh' }));
    expect(fetchSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá ảnh' }));
    await waitFor(() => expect(screen.queryByAltText('Ảnh đính kèm')).toBeNull());
    expect(fetchSpy).toHaveBeenCalledWith('/api/admin/notes/n1/image/delete', { method: 'POST' });

    fireEvent.click(screen.getByRole('button', { name: 'Ẩn note' }));
    expect(await screen.findByText('Đã ẩn note.')).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledWith('/api/admin/notes/n1/hide', { method: 'POST' });
  });
});

describe('PromptBanner', () => {
  it('có câu hỏi → hiện banner và bộ đếm', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(200, { prompt: 'Món ăn trưa yêu thích?', stats: { notes: 1234, contributors: 18 } }),
    );
    render(<PromptBanner />);
    const banner = await screen.findByRole('region', { name: 'Câu hỏi của tuần' });
    expect(banner.textContent).toContain('Món ăn trưa yêu thích?');
    expect(screen.getByText(/người đã góp mặt/).textContent).toBe('1.234 tờ · 18 người đã góp mặt');
  });

  it('chưa đặt câu hỏi → không có banner, vẫn có bộ đếm', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(200, { prompt: null, stats: { notes: 0, contributors: 0 } }),
    );
    render(<PromptBanner />);
    await screen.findByText(/người đã góp mặt/);
    expect(screen.queryByRole('region', { name: 'Câu hỏi của tuần' })).toBeNull();
  });
});

describe('WallPage', () => {
  it('trống → lời mời viết note đầu tiên', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input) === '/api/me'
        ? json(200, me)
        : json(200, { pinned: [], notes: [], next_cursor: null }),
    );
    render(
      <LocationProvider>
        <WallPage />
      </LocationProvider>,
    );
    expect(await screen.findByText(/Dán tờ note đầu tiên/)).toBeTruthy();
  });

  it('cuộn tới cuối → nạp trang sau, nối vào cuối; note mới đăng chèn lên đầu', async () => {
    let onIntersect: (entries: { isIntersecting: boolean }[]) => void = () => {};
    let observing = false;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof onIntersect) {
          onIntersect = cb;
        }
        observe() {
          observing = true;
        }
        disconnect() {
          observing = false;
        }
      },
    );
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/me') return json(200, me);
      if (url === '/api/notes' && init?.method === 'POST') {
        return json(201, {
          id: 'moi',
          body: 'Note mới',
          color: 'blue',
          image_status: 'none',
          created_at: 3,
        });
      }
      if (url === '/api/wall') {
        return json(200, {
          pinned: [note({ id: 'ghim', body: 'Thông báo', pinned: true })],
          notes: [note({ id: 'a', body: 'Trang 1' })],
          next_cursor: 'c1',
        });
      }
      return json(200, {
        pinned: [],
        notes: [note({ id: 'b', body: 'Trang 2' })],
        next_cursor: null,
      });
    });

    render(
      <LocationProvider>
        <WallPage />
      </LocationProvider>,
    );
    expect(await screen.findByText('Trang 1')).toBeTruthy();
    expect(screen.getByText('Thông báo')).toBeTruthy();
    // Chờ tới khi trang gắn observer cho cursor c1 rồi mới giả lập cuộn tới đáy.
    await waitFor(() => expect(observing).toBe(true));
    onIntersect([{ isIntersecting: true }]);
    expect(await screen.findByText('Trang 2')).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledWith('/api/wall?cursor=c1', expect.anything());

    fireEvent.input(screen.getByLabelText('Nội dung note'), { target: { value: 'Note mới' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dán lên tường' }));
    await screen.findByText('Note mới');
    const wall = screen.getByRole('region', { name: 'Tường note' });
    const bodies = [...wall.querySelectorAll('.note-body')].map((p) => p.textContent);
    expect(bodies).toEqual(['Note mới', 'Trang 1', 'Trang 2']);
    vi.unstubAllGlobals();
  });
});

describe('ArchivePage', () => {
  it('hiện note lưu trữ, không thả tim hay bình luận được', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/archive') {
        return json(200, {
          notes: [note({ id: 'cu', body: 'Note cũ', comments: 1 })],
          next_cursor: null,
        });
      }
      return json(200, {
        comments: [
          {
            id: 'c',
            body: 'Bình luận cũ',
            created_at: 1,
            nickname: 'Cáo',
            avatar_color: '#000',
            author: null,
            mine: false,
          },
        ],
      });
    });
    render(
      <LocationProvider>
        <ArchivePage />
      </LocationProvider>,
    );
    expect(await screen.findByText('Note cũ')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Thả tim/ })).toHaveProperty('disabled', true);
    expect(screen.getByRole('link', { name: 'Lưu trữ' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /💬/ }));
    expect(await screen.findByText('Bình luận cũ')).toBeTruthy();
    expect(screen.queryByLabelText('Viết bình luận')).toBeNull();
  });
});

describe('Làm mới tường', () => {
  it('quay lại tab → hiện "Có N note mới" nhưng không tự chèn; bấm mới nạp lại', async () => {
    let wallCalls = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/me') return json(200, me);
      if (url.startsWith('/api/wall/since')) return json(200, { count: 2 });
      if (url === '/api/wall') {
        wallCalls++;
        const notes =
          wallCalls === 1
            ? [note({ id: 'a', body: 'Cũ', created_at: 100 })]
            : [
                note({ id: 'b', body: 'Mới', created_at: 200 }),
                note({ id: 'a', body: 'Cũ', created_at: 100 }),
              ];
        return json(200, { pinned: [], notes, next_cursor: null });
      }
      return json(404, {});
    });
    render(
      <LocationProvider>
        <WallPage />
      </LocationProvider>,
    );
    await screen.findByText('Cũ');

    // Listener được gắn sau khi vẽ → phát sự kiện lặp lại tới khi thanh báo hiện.
    const banner = await waitFor(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      return screen.getByRole('button', { name: 'Có 2 note mới' });
    });
    expect(fetchSpy).toHaveBeenCalledWith('/api/wall/since?ts=100', expect.anything());
    // Chưa bấm thì tường giữ nguyên
    expect(screen.queryByText('Mới')).toBeNull();
    expect(wallCalls).toBe(1);

    fireEvent.click(banner);
    expect(await screen.findByText('Mới')).toBeTruthy();
    expect(wallCalls).toBe(2);
    expect(screen.queryByRole('button', { name: /note mới/ })).toBeNull();
    const bodies = [
      ...screen.getByRole('region', { name: 'Tường note' }).querySelectorAll('.note-body'),
    ];
    expect(bodies.map((p) => p.textContent)).toEqual(['Mới', 'Cũ']);
  });

  it('nút "Làm mới" luôn có, bấm là nạp lại tường', async () => {
    let wallCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/me') return json(200, me);
      if (url === '/api/meta') return json(200, { prompt: null, stats: null });
      wallCalls++;
      return json(200, {
        pinned: [],
        notes: [note({ id: `n${wallCalls}`, body: `Lần ${wallCalls}` })],
        next_cursor: null,
      });
    });
    render(
      <LocationProvider>
        <WallPage />
      </LocationProvider>,
    );
    await screen.findByText('Lần 1');
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    expect(await screen.findByText('Lần 2')).toBeTruthy();
    expect(screen.queryByText('Lần 1')).toBeNull();
  });
});
