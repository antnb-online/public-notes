import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

/** Số cột theo bề rộng khung: 1 cột dưới 520px. */
export function columnCount(width: number) {
  if (width < 520) return 1;
  if (width < 820) return 2;
  if (width < 1200) return 3;
  return 4;
}

/** Chia item vào k cột theo `i % k` → nạp thêm trang chỉ nối vào cuối mỗi cột, không xáo. */
export function splitColumns<T>(items: T[], k: number) {
  const columns: T[][] = Array.from({ length: k }, () => []);
  items.forEach((item, i) => columns[i % k]!.push(item));
  return columns;
}

type Props<T> = { items: T[]; keyOf: (item: T) => string; render: (item: T) => ComponentChildren };

export function Masonry<T>({ items, keyOf, render }: Props<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setK(columnCount(entry!.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} class="masonry">
      {splitColumns(items, k).map((column, i) => (
        <div class="masonry-column" key={i}>
          {column.map((item) => (
            <div key={keyOf(item)}>{render(item)}</div>
          ))}
        </div>
      ))}
    </div>
  );
}
