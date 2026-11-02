// Nhận định dạng ảnh theo magic bytes; không tin phần mở rộng hay Content-Type của client.

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) =>
  data.length >= offset + bytes.length && bytes.every((b, i) => data[offset + i] === b);

const ascii = (text: string) => Array.from(text, (ch) => ch.charCodeAt(0));

export function sniffImage(data: Uint8Array): ImageMime | null {
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(data, ascii('GIF87a')) || startsWith(data, ascii('GIF89a'))) return 'image/gif';
  if (startsWith(data, ascii('RIFF')) && startsWith(data, ascii('WEBP'), 8)) return 'image/webp';
  return null;
}
