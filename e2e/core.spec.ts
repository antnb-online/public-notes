import { expect, test } from '@playwright/test';
import { PNG_1X1, RUN, newDevice, noteCard, postNote, postNoteApi, wallNotes } from './helpers';

test('đăng note, thả tim và bình luận giữa hai thiết bị', async ({ browser }) => {
  const text = `${RUN} chào cả nhà`;
  const a = await newDevice(browser);
  await postNote(a.page, text);
  // Chỉ xét phần note thường: D1 local dùng chung có thể có thông báo ghim ở trên.
  await expect(wallNotes(a.page).locator('.note-body').first()).toHaveText(text);

  const b = await newDevice(browser);
  const card = noteCard(b.page, text);
  await card.getByRole('button', { name: 'Thả tim (0)' }).click();
  await expect(card.getByRole('button', { name: 'Thả tim (1)' })).toBeVisible();
  await b.page.reload();
  await expect(card.getByRole('button', { name: 'Thả tim (1)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await card.getByRole('button', { name: /💬/ }).click();
  await card.getByLabel('Viết bình luận').fill(`${RUN} bình luận của B`);
  await card.getByRole('button', { name: 'Gửi' }).click();
  await expect(card.locator('.comment-body')).toHaveText([`${RUN} bình luận của B`]);

  // Chủ note bình luận trên note của chính mình.
  await a.page.reload();
  const own = noteCard(a.page, text);
  await own.getByRole('button', { name: /💬 1/ }).click();
  await own.getByLabel('Viết bình luận').fill(`${RUN} chủ note trả lời`);
  await own.getByRole('button', { name: 'Gửi' }).click();
  await expect(own.locator('.comment-body')).toHaveText([
    `${RUN} bình luận của B`,
    `${RUN} chủ note trả lời`,
  ]);

  await a.context.close();
  await b.context.close();
});

test('nội dung chứa HTML hiện nguyên văn, không chạy script', async ({ browser }) => {
  const marker = `${RUN} xss`;
  const text = `${marker} <img src=x onerror="window.__xss=1"><script>window.__xss=2</script>`;
  const a = await newDevice(browser);
  await postNote(a.page, text);
  await a.page.reload();

  const card = noteCard(a.page, marker);
  await expect(card.locator('.note-body')).toHaveText(text);
  await expect(card.locator('img[src="x"], script')).toHaveCount(0);
  expect(await a.page.evaluate(() => (window as { __xss?: number }).__xss)).toBeUndefined();
  await a.context.close();
});

test('note ẩn danh có ảnh: chủ thấy nhãn chờ duyệt, người khác không thấy', async ({ browser }) => {
  const text = `${RUN} note có ảnh`;
  const a = await newDevice(browser);
  await a.page.getByLabel('Đính ảnh').setInputFiles(PNG_1X1);
  await expect(a.page.getByAltText('Ảnh sắp đính kèm')).toBeVisible();
  await postNote(a.page, text);

  const card = noteCard(a.page, text);
  await expect(card.getByText('Đang chờ duyệt')).toBeVisible();
  await expect(card.getByAltText('Ảnh đính kèm')).toBeVisible();

  const b = await newDevice(browser);
  await expect(b.page.locator('article.note').first()).toBeVisible();
  await expect(noteCard(b.page, text)).toHaveCount(0);
  await a.context.close();
  await b.context.close();
});

test('màn hình 360px không cuộn ngang', async ({ browser }) => {
  const a = await newDevice(browser, { width: 360, height: 800 });
  await postNote(a.page, `${RUN} ${'chữ-dài-không-có-khoảng-trắng'.repeat(8)}`);
  await a.page.reload();
  await expect(a.page.locator('article.note').first()).toBeVisible();

  const overflow = await a.page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(a.page.getByRole('button', { name: 'Dán lên tường' })).toBeInViewport();
  const heart = a.page.locator('article.note .heart').first();
  const box = await heart.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  await a.context.close();
});

test('cuộn xuống cuối tường thì nạp trang tiếp theo', async ({ browser }) => {
  // 31 note mới nhất của tường: note `old` là cũ nhất nên nằm ở trang thứ hai.
  const seeders = await Promise.all([0, 1, 2, 3].map(() => browser.newContext()));
  const texts = [`${RUN}-old`, ...Array.from({ length: 30 }, (_, i) => `${RUN}-seed-${i}`)];
  for (const [i, text] of texts.entries()) {
    await postNoteApi(seeders[Math.floor(i / 8)]!.request, text);
  }

  const reader = await newDevice(browser);
  await expect(noteCard(reader.page, `${RUN}-seed-29`)).toBeVisible();
  await expect(wallNotes(reader.page)).toHaveCount(30);
  await expect(noteCard(reader.page, `${RUN}-old`)).toHaveCount(0);

  await wallNotes(reader.page).last().scrollIntoViewIfNeeded();
  await reader.page.mouse.wheel(0, 100_000);
  await expect(noteCard(reader.page, `${RUN}-old`)).toBeVisible();

  await reader.context.close();
  await Promise.all(seeders.map((c) => c.close()));
});
