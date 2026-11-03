// Lọc từ cấm tiếng Việt (P0-7). Chuẩn hoá cả câu lẫn từ cấm về dãy token rồi so theo ranh giới từ.
//
// Mỗi token giữ hai dạng: có dấu (`accented`) và bỏ dấu (`plain`, đ → d). Hai token khớp khi
// cả hai bên đều có dấu và dạng có dấu bằng nhau, hoặc một bên không dấu và dạng bỏ dấu bằng
// nhau. Nhờ vậy "đều" không bị bắt vì "đểu", còn người gõ không dấu "deu" vẫn bị bắt (D22).

export type Token = { accented: string; plain: string; marked: boolean };

// Ký tự hay bị chèn giữa chữ để lách: "đ.ể.u", "đ-ể-u", "đ_ể_u", "đ*ể*u".
const FILLERS = /[.\-_*]/g;
// Mọi thứ không phải chữ, số, dấu hay ký tự chèn đều là ranh giới token.
const SEPARATORS = /[^\p{L}\p{N}\p{M}.\-_*]+/u;
const MARKS = /[̀-ͯ]/g;
const REPEATS = /(.)\1+/gu;

// Teencode cơ bản. Chữ k chỉ đổi khi không đứng trước h, để "khó" không thành "chó".
const TEENCODE: [RegExp, string][] = [
  [/k(?!h)/g, 'c'],
  [/z/g, 'd'],
  [/j/g, 'gi'],
  [/w/g, 'qu'],
  [/f/g, 'ph'],
];

const isSingleChar = (word: string) => Array.from(word).length === 1;

/** Ghép các token 1 ký tự liền nhau ("đ ụ" → "đụ") để bắt kiểu viết cách chữ. */
function joinSpelledOut(words: string[]) {
  const out: string[] = [];
  let run = '';
  for (const word of words) {
    if (isSingleChar(word)) {
      run += word;
      continue;
    }
    if (run) out.push(run);
    run = '';
    out.push(word);
  }
  if (run) out.push(run);
  return out;
}

function toToken(word: string): Token {
  let accented = word;
  for (const [pattern, replacement] of TEENCODE) accented = accented.replace(pattern, replacement);
  accented = accented.replace(REPEATS, '$1');
  const decomposed = accented.normalize('NFD');
  const plain = decomposed.replace(MARKS, '').replace(/đ/g, 'd').replace(REPEATS, '$1');
  return { accented, plain, marked: decomposed !== decomposed.replace(MARKS, '') };
}

/** Chuẩn hoá câu thành dãy token để so với từ cấm. */
export function normalize(text: string): Token[] {
  const words = text
    .normalize('NFC')
    .toLowerCase()
    .split(SEPARATORS)
    .map((word) => word.replace(FILLERS, ''))
    .filter(Boolean);
  return joinSpelledOut(words).map(toToken);
}

const sameToken = (a: Token, b: Token) =>
  a.marked && b.marked ? a.accented === b.accented : a.plain === b.plain;

/**
 * Dựng hàm kiểm câu có chứa từ cấm. Mỗi từ cấm (có thể là cụm nhiều chữ) khớp khi xuất hiện
 * thành dãy token liền nhau, hoặc viết liền thành một token ("khốnnạn", "c h ó m á").
 */
export function createMatcher(words: string[]) {
  // Gom mẫu theo dạng bỏ dấu của token đầu: hai token khớp thì dạng bỏ dấu luôn bằng nhau.
  const byFirst = new Map<string, Token[][]>();
  const add = (pattern: Token[]) => {
    const key = pattern[0]!.plain;
    byFirst.set(key, [...(byFirst.get(key) ?? []), pattern]);
  };
  for (const word of words) {
    const pattern = normalize(word);
    if (pattern.length === 0) continue;
    add(pattern);
    if (pattern.length > 1) add(normalize(pattern.map((t) => t.accented).join('')));
  }

  return (text: string) => {
    const tokens = normalize(text);
    return tokens.some((token, i) =>
      (byFirst.get(token.plain) ?? []).some(
        (pattern) =>
          i + pattern.length <= tokens.length &&
          pattern.every((p, j) => sameToken(tokens[i + j]!, p)),
      ),
    );
  };
}
