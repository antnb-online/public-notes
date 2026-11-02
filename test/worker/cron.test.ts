import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import { runJobs } from '../../src/worker/cron';
import wranglerConfig from '../../wrangler.jsonc?raw';

describe('cron', () => {
  it('chạy tuần tự, job lỗi không chặn job sau', async () => {
    const order: string[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runJobs(
      [
        { name: 'a', run: async () => void order.push('a') },
        { name: 'hong', run: () => Promise.reject(new Error('lỗi thử')) },
        { name: 'b', run: async () => void order.push('b') },
      ],
      env,
    );
    expect(order).toEqual(['a', 'b']);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it('lịch 5 17 * * * có ở mọi môi trường', () => {
    expect(wranglerConfig.match(/"crons": \["5 17 \* \* \*"\]/g)).toHaveLength(3);
  });
});
