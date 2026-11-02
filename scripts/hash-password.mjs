// Băm mật khẩu chung để đặt secret SHARED_PASSWORD_HASH (D14). Không in hay lưu mật khẩu.
// Dùng: node scripts/hash-password.mjs, rồi dán kết quả vào
//   npx wrangler secret put SHARED_PASSWORD_HASH --env dev   (hoặc --env prod)
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => {
      // Chỉ hiện câu hỏi và xuống dòng, che ký tự gõ vào.
      if (text.includes(question) || text === '\r\n' || text === '\n') process.stdout.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

const password = await askHidden('Mật khẩu chung mới: ');
const again = await askHidden('Nhập lại: ');
if (password !== again) {
  console.error('Hai lần nhập không khớp.');
  process.exit(1);
}
if ([...password].length < 12) {
  console.error('Mật khẩu quá ngắn — dùng cụm từ ít nhất 12 ký tự (ví dụ 4 từ).');
  process.exit(1);
}

const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 100_000, 32, 'sha256');
console.log(`pbkdf2-sha256$100000$${salt.toString('base64url')}$${hash.toString('base64url')}`);
