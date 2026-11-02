import { describe, expect, it } from 'vitest';
import { sniffImage } from '../../src/worker/images/sniff';
import { stripMetadata } from '../../src/worker/images/strip';
import {
  PNG_SIGNATURE,
  SECRET,
  WEBP_FLAG_EXIF,
  WEBP_FLAG_ICC,
  WEBP_FLAG_XMP,
  contains,
  gifWithMetadata,
  jpegWithMetadata,
  latin1,
  pngWithMetadata,
  webpWithMetadata,
} from '../helpers/images';

const u8 = (...n: number[]) => new Uint8Array(n);

describe('sniffImage', () => {
  it('nhận ra 4 định dạng theo magic bytes', () => {
    expect(sniffImage(jpegWithMetadata())).toBe('image/jpeg');
    expect(sniffImage(pngWithMetadata())).toBe('image/png');
    expect(sniffImage(webpWithMetadata())).toBe('image/webp');
    expect(sniffImage(gifWithMetadata())).toBe('image/gif');
  });

  it('từ chối HTML, SVG, file rỗng, RIFF không phải WebP', () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(sniffImage(text('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniffImage(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImage(u8())).toBeNull();
    expect(sniffImage(text('RIFF\0\0\0\0WAVEfmt '))).toBeNull();
  });
});

describe('stripMetadata', () => {
  it('JPEG: bỏ APP1–APP15 và COM, giữ APP0, bảng, khung, dữ liệu quét', () => {
    const input = jpegWithMetadata();
    const out = stripMetadata(input, 'image/jpeg');
    expect(contains(out, SECRET)).toBe(false);
    expect(contains(out, 'Exif')).toBe(false);
    expect(contains(out, 'ns.adobe.com')).toBe(false);
    expect(contains(out, 'JFIF')).toBe(true);
    expect([...out.slice(0, 2)]).toEqual([0xff, 0xd8]);
    expect([...out.slice(-2)]).toEqual([0xff, 0xd9]);
    // Dữ liệu từ SOS tới hết giữ nguyên từng byte
    const sos = (b: Uint8Array) => latin1(b).slice(latin1(b).indexOf('\xff\xda'));
    expect(sos(out)).toBe(sos(input));
    // Cấu trúc vẫn hợp lệ: chạy lại không lỗi, không đổi
    expect(stripMetadata(out, 'image/jpeg')).toEqual(out);
  });

  it('PNG: bỏ eXIf/tEXt/iTXt/zTXt/tIME, giữ IHDR/IDAT/IEND', () => {
    const out = stripMetadata(pngWithMetadata(), 'image/png');
    expect(contains(out, SECRET)).toBe(false);
    for (const type of ['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'])
      expect(contains(out, type)).toBe(false);
    for (const type of ['IHDR', 'IDAT', 'IEND']) expect(contains(out, type)).toBe(true);
    expect([...out.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect(stripMetadata(out, 'image/png')).toEqual(out);
  });

  it('WebP: bỏ EXIF/XMP, xoá cờ trong VP8X, cập nhật kích thước RIFF', () => {
    const out = stripMetadata(webpWithMetadata(), 'image/webp');
    expect(contains(out, SECRET)).toBe(false);
    expect(contains(out, 'EXIF')).toBe(false);
    expect(contains(out, 'XMP ')).toBe(false);
    expect(contains(out, 'VP8 ')).toBe(true);
    const view = new DataView(out.buffer, out.byteOffset);
    expect(view.getUint32(4, true)).toBe(out.length - 8);
    const flags = out[12 + 8]!; // sau "RIFF" size "WEBP" + header chunk VP8X
    expect(flags & (WEBP_FLAG_EXIF | WEBP_FLAG_XMP)).toBe(0);
    expect(flags & WEBP_FLAG_ICC).toBe(WEBP_FLAG_ICC);
    expect(stripMetadata(out, 'image/webp')).toEqual(out);
  });

  it('GIF: bỏ comment và application extension trừ NETSCAPE2.0, giữ đủ frame', () => {
    const out = stripMetadata(gifWithMetadata(), 'image/gif');
    expect(contains(out, SECRET)).toBe(false);
    expect(contains(out, 'XMP Data')).toBe(false);
    expect(contains(out, 'NETSCAPE2.0')).toBe(true);
    const frames = [...out].filter((b, i) => b === 0x2c && out[i - 1] === 0).length;
    expect(frames).toBe(2);
    expect(out[out.length - 1]).toBe(0x3b);
    expect(stripMetadata(out, 'image/gif')).toEqual(out);
  });

  it('file hỏng/cắt cụt → báo lỗi', () => {
    for (const [make, mime] of [
      [jpegWithMetadata, 'image/jpeg'],
      [pngWithMetadata, 'image/png'],
      [webpWithMetadata, 'image/webp'],
      [gifWithMetadata, 'image/gif'],
    ] as const) {
      const full = make();
      expect(() => stripMetadata(full.slice(0, 40), mime)).toThrow();
    }
  });
});
