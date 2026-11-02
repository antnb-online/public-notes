import type { ImageMime } from './sniff';

// Xoá metadata (EXIF/GPS, XMP, chú thích…) ngay trên byte, không giải mã ảnh.
// Cấu trúc hỏng hoặc bị cắt cụt → ném InvalidImageError.

export class InvalidImageError extends Error {}

function check(condition: boolean): asserts condition {
  if (!condition) throw new InvalidImageError('Ảnh hỏng');
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const fourcc = (data: Uint8Array, at: number) => String.fromCharCode(...data.subarray(at, at + 4));

/** JPEG: bỏ APP1–APP15 (EXIF, XMP, Photoshop…) và COM; giữ APP0 và mọi thứ từ SOS trở đi. */
function stripJpeg(data: Uint8Array) {
  check(data[0] === 0xff && data[1] === 0xd8);
  const parts = [data.subarray(0, 2)];
  let i = 2;
  for (;;) {
    check(i + 1 < data.length && data[i] === 0xff);
    let marker = data[i + 1]!;
    while (marker === 0xff) marker = data[++i + 1]!; // byte đệm 0xFF
    if (marker === 0xd9) {
      parts.push(data.subarray(i, i + 2));
      break;
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(data.subarray(i, i + 2));
      i += 2;
      continue;
    }
    check(i + 3 < data.length);
    const end = i + 2 + ((data[i + 2]! << 8) | data[i + 3]!);
    check(end > i + 3 && end <= data.length);
    if (marker === 0xda) {
      parts.push(data.subarray(i));
      break;
    }
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) parts.push(data.subarray(i, end));
    i = end;
  }
  return concat(parts);
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);

/** PNG: bỏ chunk eXIf, tEXt, iTXt, zTXt, tIME; dừng ở IEND. */
function stripPng(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const parts = [data.subarray(0, 8)];
  let i = 8;
  for (;;) {
    check(i + 8 <= data.length);
    const type = fourcc(data, i + 4);
    const end = i + 12 + view.getUint32(i);
    check(end <= data.length);
    if (!PNG_DROP.has(type)) parts.push(data.subarray(i, end));
    if (type === 'IEND') break;
    i = end;
  }
  return concat(parts);
}

const WEBP_FLAG_EXIF = 0x08;
const WEBP_FLAG_XMP = 0x04;

/** WebP: bỏ chunk EXIF và "XMP ", xoá cờ tương ứng trong VP8X, cập nhật kích thước RIFF. */
function stripWebp(data: Uint8Array) {
  check(data.length >= 12);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const riffEnd = 8 + view.getUint32(4, true);
  check(riffEnd <= data.length);
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i < riffEnd) {
    check(i + 8 <= riffEnd);
    const type = fourcc(data, i);
    const size = view.getUint32(i + 4, true);
    const end = i + 8 + size + (size % 2);
    check(end <= riffEnd);
    if (type === 'VP8X') {
      check(size >= 1);
      const chunk = data.slice(i, end);
      chunk[8] = chunk[8]! & ~(WEBP_FLAG_EXIF | WEBP_FLAG_XMP);
      parts.push(chunk);
    } else if (type !== 'EXIF' && type !== 'XMP ') {
      parts.push(data.subarray(i, end));
    }
    i = end;
  }
  const body = concat(parts);
  const header = data.slice(0, 12);
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  return concat([header, body]);
}

/** Vị trí ngay sau chuỗi sub-block GIF (kết thúc bằng block độ dài 0). */
function skipSubBlocks(data: Uint8Array, i: number) {
  for (;;) {
    check(i < data.length);
    const size = data[i]!;
    i += 1 + size;
    if (size === 0) return i;
  }
}

const NETSCAPE = 'NETSCAPE2.0';

/** GIF: bỏ comment extension và application extension trừ NETSCAPE2.0 (giữ ảnh động lặp). */
function stripGif(data: Uint8Array) {
  check(data.length >= 13);
  const packed = data[10]!;
  let i = 13 + (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);
  check(i <= data.length);
  const parts = [data.subarray(0, i)];
  for (;;) {
    check(i < data.length);
    const block = data[i]!;
    if (block === 0x3b) {
      parts.push(data.subarray(i, i + 1));
      break;
    }
    let end: number;
    let keep = true;
    if (block === 0x2c) {
      check(i + 10 < data.length);
      const local = data[i + 9]!;
      const tableEnd = i + 10 + (local & 0x80 ? 3 * 2 ** ((local & 7) + 1) : 0);
      end = skipSubBlocks(data, tableEnd + 1); // +1: LZW minimum code size
    } else {
      check(block === 0x21 && i + 2 < data.length);
      const label = data[i + 1]!;
      end = skipSubBlocks(data, i + 2);
      if (label === 0xfe) keep = false;
      if (label === 0xff) {
        const appId = String.fromCharCode(...data.subarray(i + 3, i + 3 + data[i + 2]!));
        keep = appId === NETSCAPE;
      }
    }
    if (keep) parts.push(data.subarray(i, end));
    i = end;
  }
  return concat(parts);
}

export function stripMetadata(data: Uint8Array, mime: ImageMime) {
  switch (mime) {
    case 'image/jpeg':
      return stripJpeg(data);
    case 'image/png':
      return stripPng(data);
    case 'image/webp':
      return stripWebp(data);
    case 'image/gif':
      return stripGif(data);
  }
}
