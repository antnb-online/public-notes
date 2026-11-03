// Nhập danh sách từ cấm từ file vào D1 (T33). Từ đã có thì bỏ qua; chạy lại nhiều lần không sao.
// Dùng: node scripts/import-banned-words.mjs <file> [--env dev|prod]
//   không có --env → D1 local (dùng cho `npm run dev`).
// File: mỗi dòng một từ/cụm từ, dòng trống và dòng bắt đầu bằng # bị bỏ qua.
// Danh sách thật không commit (seed/banned-words.txt nằm trong .gitignore).
// Isolate đang chạy dùng danh sách mới sau tối đa 5 phút (cache bộ lọc).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WORD_MAX } from '../src/shared/constants.ts';
import { graphemeLength, normalizeWord } from '../src/shared/text.ts';

const args = process.argv.slice(2);
const envIndex = args.indexOf('--env');
const env = envIndex === -1 ? null : args.splice(envIndex, 2)[1];
const [path] = args;

if (!path || (env !== null && env !== 'dev' && env !== 'prod')) {
  console.error('Dùng: node scripts/import-banned-words.mjs <file> [--env dev|prod]');
  process.exit(1);
}

const lines = readFileSync(path, 'utf8')
  .split(/\r?\n/)
  .filter((line) => !line.trimStart().startsWith('#'));
// Chuẩn hoá giống trang admin (/admin/tu-cam), bỏ dòng trống và từ trùng.
const words = [...new Set(lines.map(normalizeWord).filter(Boolean))];
if (words.length === 0) {
  console.error('File không có từ nào.');
  process.exit(1);
}
const tooLong = words.filter((w) => graphemeLength(w) > WORD_MAX);
if (tooLong.length > 0) {
  console.error(`Mỗi từ tối đa ${WORD_MAX} ký tự. Quá dài: ${tooLong.join(' | ')}`);
  process.exit(1);
}

const target = env ? ['--remote', '--env', env] : ['--local'];
const wrangler = (...args) => {
  // Gọi thẳng wrangler bằng node (không qua shell) để tham số không bị shell diễn giải.
  const result = spawnSync(
    process.execPath,
    ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB', ...target, '--json', ...args],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
  return JSON.parse(result.stdout.slice(result.stdout.indexOf('[')));
};
const count = () => wrangler('--command', 'SELECT COUNT(*) AS n FROM banned_words')[0].results[0].n;

// wrangler d1 execute không bind tham số được → nhân đôi dấu nháy đơn.
const quote = (text) => `'${text.replaceAll("'", "''")}'`;
const CHUNK = 100;
const statements = [];
for (let i = 0; i < words.length; i += CHUNK) {
  const values = words.slice(i, i + CHUNK).map((w) => `(${quote(w)})`);
  statements.push(`INSERT OR IGNORE INTO banned_words (word) VALUES ${values.join(', ')};`);
}

const before = count();
const dir = mkdtempSync(join(tmpdir(), 'banned-words-'));
const file = join(dir, 'insert.sql');
writeFileSync(file, statements.join('\n'));
try {
  wrangler('--file', file);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const added = count() - before;
console.log(
  `Đã nhập ${added} từ mới, bỏ qua ${words.length - added} từ đã có (${env ?? 'local'}).`,
);
