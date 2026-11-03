import { useEffect, useState } from 'preact/hooks';
import { NOTE_COLORS, NOTE_MAX, PIN_MAX_DAYS, type NoteColor } from '../../shared/constants';
import { graphemeLength } from '../../shared/text';
import { vnDate } from '../../shared/vn-date';
import type { Me, ViewNote } from '../../shared/types';
import { PAPER_COLORS, TEXT_COLOR } from '../config';
import { ApiError, api } from '../lib/api';
import { checkImage } from '../lib/image-check';

const randomColor = () => NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)]!;

type Image = { file: File; preview: string; key?: string };

type Props = { me: Me; onCreated: (note: ViewNote) => void };

export function Composer({ me, onCreated }: Props) {
  const [text, setText] = useState('');
  const [color, setColor] = useState<NoteColor>(randomColor);
  const [image, setImage] = useState<Image | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Mặc định ẩn danh, kể cả với người có tài khoản; chỉ đăng với tên khi chủ động chọn.
  const [named, setNamed] = useState(false);
  const asIdentity = named && me.account !== null;
  // Ghim chỉ có khi đăng với tên; hạn mặc định 7 ngày.
  const [pinUntil, setPinUntil] = useState<string | null>(null);
  const pinned = asIdentity && pinUntil !== null;

  const preview = image?.preview;
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const length = graphemeLength(text.trim());
  const canSend = !busy && length <= NOTE_MAX && (length > 0 || image !== null);

  function pickImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const problem = checkImage(file);
    if (problem) return setError(problem);
    setError('');
    setImage({ file, preview: URL.createObjectURL(file) });
  }

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      // Ảnh đã tải lên thì giữ key, lần gửi lại không phải tải lần nữa.
      let key = image?.key;
      if (image && !key) {
        key = (await api.uploadImage(image.file)).key;
        setImage({ ...image, key });
      }
      const created = await api.createNote({
        body: text,
        color,
        image_key: key,
        as_identity: asIdentity,
        pin_until: pinned ? pinUntil : undefined,
      });
      onCreated({
        ...created,
        pinned,
        nickname: asIdentity ? null : me.nickname,
        avatar_color: asIdentity ? null : me.avatar_color,
        author: asIdentity ? { display_name: me.account!.display_name, verified: true } : null,
        image_url: key ? `/api/images/${key}` : null,
        image_label: created.image_status === 'pending' ? 'pending' : null,
        hearts: 0,
        comments: 0,
        hearted_by_me: false,
        mine: true,
      });
      setText('');
      setImage(null);
      setColor(randomColor());
      setNamed(false);
      setPinUntil(null);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      class="composer note"
      style={{ background: PAPER_COLORS[color].background, color: TEXT_COLOR }}
      onSubmit={submit}
    >
      <textarea
        aria-label="Nội dung note"
        placeholder="Viết gì đó cho cả nhà…"
        rows={3}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      {image && (
        <div class="preview">
          <img src={image.preview} alt="Ảnh sắp đính kèm" />
          <button type="button" onClick={() => setImage(null)}>
            Bỏ ảnh
          </button>
        </div>
      )}
      <div class="row wrap">
        <fieldset class="swatches">
          <legend class="sr-only">Màu giấy</legend>
          {NOTE_COLORS.map((c) => (
            <label key={c} class="swatch" style={{ background: PAPER_COLORS[c].background }}>
              <input
                type="radio"
                name="color"
                value={c}
                checked={color === c}
                onChange={() => setColor(c)}
              />
              <span class="sr-only">{PAPER_COLORS[c].label}</span>
            </label>
          ))}
        </fieldset>
        <label class="attach">
          📷 Ảnh
          <input
            type="file"
            aria-label="Đính ảnh"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={pickImage}
          />
        </label>
        <span class={length > NOTE_MAX ? 'counter over' : 'counter'}>
          {length}/{NOTE_MAX}
        </span>
        <button type="submit" class="primary" disabled={!canSend}>
          Dán lên tường
        </button>
      </div>
      {me.account && (
        <label class="named">
          <input
            type="checkbox"
            checked={named}
            onChange={(e) => setNamed(e.currentTarget.checked)}
          />{' '}
          Đăng với tên <strong>{me.account.display_name}</strong>
        </label>
      )}
      {asIdentity && (
        <div class="row wrap named">
          <label>
            <input
              type="checkbox"
              checked={pinUntil !== null}
              onChange={(e) => setPinUntil(e.currentTarget.checked ? vnDate(Date.now(), 7) : null)}
            />{' '}
            📌 Ghim lên đầu tường
          </label>
          {pinUntil !== null && (
            <label>
              tới hết ngày{' '}
              <input
                type="date"
                required
                min={vnDate(Date.now())}
                max={vnDate(Date.now(), PIN_MAX_DAYS)}
                value={pinUntil}
                onInput={(e) => setPinUntil(e.currentTarget.value)}
              />
            </label>
          )}
        </div>
      )}
      {image && !asIdentity && (
        <p class="muted">Note ẩn danh có ảnh sẽ chờ duyệt trước khi mọi người thấy.</p>
      )}
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
    </form>
  );
}
