import { useEffect, useState } from 'preact/hooks';
import type { Meta } from '../../shared/types';
import { api } from '../lib/api';

const count = new Intl.NumberFormat('vi-VN');

/** Câu hỏi của tuần (ẩn nếu chưa đặt) và bộ đếm "X tờ · Y người đã góp mặt" (P0-11). */
export function PromptBanner() {
  const [meta, setMeta] = useState<Meta | null>(null);

  useEffect(() => {
    // Lỗi mạng: không hiện banner, tường vẫn dùng được.
    api.meta().then(setMeta, () => {});
  }, []);

  return (
    <>
      {meta?.prompt && (
        <section class="prompt-banner" aria-label="Câu hỏi của tuần">
          <p>
            <span class="prompt-label">Câu hỏi của tuần</span>
            {meta.prompt}
          </p>
        </section>
      )}
      {meta?.stats && (
        <p class="stats">
          <strong>{count.format(meta.stats.notes)}</strong> tờ ·{' '}
          <strong>{count.format(meta.stats.contributors)}</strong> người đã góp mặt
        </p>
      )}
    </>
  );
}
