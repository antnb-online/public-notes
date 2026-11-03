import { type APIRequestContext, type Browser, type Page, expect } from '@playwright/test';

/** Mã riêng của lần chạy: assert chỉ tìm theo mã này nên dữ liệu cũ trong D1 local không ảnh hưởng. */
export const RUN = `e2e-${Date.now().toString(36)}`;

export const ORIGIN = 'http://localhost:5173';

/** PNG 1×1 hợp lệ để đính ảnh (đường dẫn tính từ gốc dự án, nơi chạy `npm run e2e`). */
export const PNG_1X1 = 'e2e/fixtures/cham.png';

/** Mỗi context là một thiết bị mới (cookie `did` riêng). */
export async function newDevice(browser: Browser, viewport?: { width: number; height: number }) {
  const context = await browser.newContext(viewport ? { viewport } : {});
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByLabel('Nội dung note')).toBeVisible();
  return { context, page };
}

/** Thẻ note chứa đoạn chữ `text`. */
export const noteCard = (page: Page, text: string) =>
  page.locator('article.note', { has: page.locator('.note-body', { hasText: text }) });

export async function postNote(page: Page, text: string) {
  await page.getByLabel('Nội dung note').fill(text);
  await page.getByRole('button', { name: 'Dán lên tường' }).click();
  await expect(page.getByLabel('Nội dung note')).toHaveValue('');
}

/** Đăng thẳng qua API để seed nhanh (mỗi thiết bị tối đa 10 note/giờ). */
export async function postNoteApi(request: APIRequestContext, body: string) {
  const res = await request.post('/api/notes', {
    headers: { Origin: ORIGIN },
    data: { body, color: 'yellow' },
  });
  expect(res.status(), await res.text()).toBe(201);
}

/** Thẻ note thường trên tường (không gồm thông báo ghim). */
export const wallNotes = (page: Page) =>
  page.getByRole('region', { name: 'Tường note' }).locator('article.note');
