import { useEffect, useState } from 'preact/hooks';
import { vnDate } from '../../../shared/vn-date';
import { ApiError, api, type WeeklyPrompt } from '../../lib/api';
import { AdminLayout } from './admin-layout';

export function AdminWords() {
  return (
    <AdminLayout>
      <PromptEditor />
      <WordEditor />
    </AdminLayout>
  );
}

const formatDay = (ms: number) =>
  new Date(ms).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

function PromptEditor() {
  const [prompts, setPrompts] = useState<WeeklyPrompt[] | null>(null);
  const [text, setText] = useState('');
  const [date, setDate] = useState(() => vnDate(Date.now()));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.adminPrompts().then(
      (res) => setPrompts(res.prompts),
      (err: ApiError) => setError(err.message),
    );
  useEffect(() => void load(), []);

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.setPrompt(text, date);
      setText('');
      await load();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Câu hỏi của tuần" class="admin-section">
      <h2>Câu hỏi của tuần</h2>
      <form class="admin-form" onSubmit={submit}>
        <label class="grow">
          Câu hỏi
          <input value={text} onInput={(e) => setText(e.currentTarget.value)} required />
        </label>
        <label>
          Bắt đầu từ ngày
          <input
            type="date"
            value={date}
            onInput={(e) => setDate(e.currentTarget.value)}
            required
          />
        </label>
        <button type="submit" class="primary" disabled={busy || !text.trim() || !date}>
          Đặt câu hỏi
        </button>
      </form>
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      {prompts?.length === 0 && <p class="muted">Chưa đặt câu hỏi nào.</p>}
      <ul class="admin-list">
        {prompts?.map((p) => (
          <li key={p.id} class="admin-row">
            <span>{p.text}</span>
            <span class="muted">từ {formatDay(p.active_from)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WordEditor() {
  const [words, setWords] = useState<string[] | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.adminWords().then(
      (res) => setWords(res.words),
      (err: ApiError) => setError(err.message),
    );
  useEffect(() => void load(), []);

  async function act(run: () => Promise<void>) {
    setBusy(true);
    setError('');
    setResult('');
    try {
      await run();
      await load();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  const add = (e: Event) => {
    e.preventDefault();
    return act(async () => {
      const res = await api.addWords(text);
      setText('');
      setResult(`Đã thêm ${res.added} từ, bỏ qua ${res.skipped} từ đã có.`);
    });
  };

  const remove = (word: string) => {
    if (!window.confirm(`Xoá "${word}" khỏi danh sách từ cấm?`)) return;
    return act(() => api.deleteWord(word).then(() => {}));
  };

  return (
    <section aria-label="Từ cấm" class="admin-section">
      <h2>Từ cấm</h2>
      <p class="muted">
        Mỗi dòng một từ hoặc cụm từ. Nên dùng cụm từ thay cho từ đơn ngắn (ví dụ "đụ má" thay cho
        "đụ") để tránh chặn nhầm câu gõ không dấu. Thay đổi có hiệu lực trong tối đa 5 phút.
      </p>
      <form onSubmit={add}>
        <textarea
          aria-label="Danh sách từ cấm cần thêm"
          rows={5}
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <div class="row">
          <button type="submit" class="primary" disabled={busy || !text.trim()}>
            Thêm từ
          </button>
        </div>
      </form>
      {result && <p role="status">{result}</p>}
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      {words && <p class="muted">{words.length} từ trong danh sách.</p>}
      <ul class="word-list">
        {words?.map((w) => (
          <li key={w}>
            {w}{' '}
            <button
              type="button"
              class="link"
              aria-label={`Xoá ${w}`}
              disabled={busy}
              onClick={() => remove(w)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
