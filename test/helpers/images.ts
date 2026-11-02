// Dựng ảnh mẫu tối giản (đúng cấu trúc segment/chunk/block) có chèn metadata nhạy cảm.

export const SECRET = 'GPS-21.0285N-105.8542E-Model-Canon-EOS';

const ascii = (text: string) => Array.from(new TextEncoder().encode(text));
const be16 = (n: number) => [n >> 8, n & 0xff];
const be32 = (n: number) => [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24];
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());

const jpegSegment = (marker: number, data: number[]) => [
  0xff,
  marker,
  ...be16(data.length + 2),
  ...data,
];

export const jpegWithMetadata = () =>
  bytes(
    [0xff, 0xd8],
    jpegSegment(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    jpegSegment(0xe1, [...ascii('Exif\0\0'), ...ascii(SECRET)]),
    jpegSegment(0xe1, [...ascii('http://ns.adobe.com/xap/1.0/\0'), ...ascii(SECRET)]),
    jpegSegment(0xed, ascii(`Photoshop 3.0\0${SECRET}`)),
    jpegSegment(0xfe, ascii(SECRET)),
    jpegSegment(0xdb, [0, ...Array<number>(64).fill(1)]),
    jpegSegment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    jpegSegment(0xda, [1, 1, 0, 0, 0x3f, 0]),
    [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78],
    [0xff, 0xd9],
  );

const pngChunk = (type: string, data: number[]) => [
  ...be32(data.length),
  ...ascii(type),
  ...data,
  0,
  0,
  0,
  0,
];

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const pngWithMetadata = () =>
  bytes(
    PNG_SIGNATURE,
    pngChunk('IHDR', [...be32(1), ...be32(1), 8, 6, 0, 0, 0]),
    pngChunk('eXIf', ascii(SECRET)),
    pngChunk('tEXt', ascii(`Comment\0${SECRET}`)),
    pngChunk('iTXt', ascii(`XML:com.adobe.xmp\0\0\0\0\0${SECRET}`)),
    pngChunk('zTXt', ascii(`Author\0\0${SECRET}`)),
    pngChunk('tIME', [0x07, 0xea, 11, 2, 9, 0, 0]),
    pngChunk('IDAT', [0x78, 0x9c, 0x63, 0x60, 0, 0, 0, 2, 0, 1]),
    pngChunk('IEND', []),
  );

const riffChunk = (fourcc: string, data: number[]) => [
  ...ascii(fourcc),
  ...le32(data.length),
  ...data,
  ...(data.length % 2 ? [0] : []),
];

export const WEBP_FLAG_EXIF = 0x08;
export const WEBP_FLAG_XMP = 0x04;
export const WEBP_FLAG_ICC = 0x20;

export function webpWithMetadata() {
  const body = [
    ...ascii('WEBP'),
    ...riffChunk('VP8X', [
      WEBP_FLAG_ICC | WEBP_FLAG_EXIF | WEBP_FLAG_XMP,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    ]),
    ...riffChunk('ICCP', [1, 2, 3, 4]),
    ...riffChunk('VP8 ', [0x30, 0x01, 0x00, 0x9d, 0x01]), // độ dài lẻ → có byte đệm
    ...riffChunk('EXIF', ascii(SECRET)),
    ...riffChunk('XMP ', ascii(SECRET)),
  ];
  return bytes(ascii('RIFF'), le32(body.length), body);
}

const gifFrame = () => [
  ...[0x21, 0xf9, 4, 0, 10, 0, 0, 0], // Graphic Control Extension
  ...[0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0], // Image Descriptor 1×1
  ...[2, 2, 0x4c, 0x01, 0], // LZW min code size + 1 sub-block + kết thúc
];

export const gifWithMetadata = () =>
  bytes(
    ascii('GIF89a'),
    [1, 0, 1, 0, 0x80, 0, 0], // Logical Screen Descriptor, có bảng màu 2 màu
    [0, 0, 0, 0xff, 0xff, 0xff],
    [0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0],
    [0x21, 0xff, 11, ...ascii('XMP DataXMP'), SECRET.length, ...ascii(SECRET), 0],
    [0x21, 0xfe, SECRET.length, ...ascii(SECRET), 0],
    gifFrame(),
    gifFrame(),
    [0x3b],
  );

/** Mỗi byte thành một ký tự (latin1) để tìm chuỗi ASCII trong dữ liệu nhị phân. */
export const latin1 = (data: Uint8Array) =>
  Array.from(data, (b) => String.fromCharCode(b)).join('');

export const contains = (haystack: Uint8Array, needle: string) => latin1(haystack).includes(needle);
