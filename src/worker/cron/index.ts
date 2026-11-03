import { archiveJob } from './archive';
import { unpinJob } from './unpin';

// Việc chạy theo lịch (cron "5 17 * * *" = 00:05 giờ VN, D08).
// Mỗi job chạy tuần tự, lỗi của job này không chặn job sau.

export type CronJob = { name: string; run: (env: Env) => Promise<void> };

// Đăng ký job ở đây (dọn ảnh mồ côi… thêm ở các ticket sau).
// Gỡ ghim trước để note hết hạn ghim vào lưu trữ ngay trong lần chạy này.
export const jobs: CronJob[] = [unpinJob, archiveJob];

export async function runJobs(list: CronJob[], env: Env) {
  if (list.length === 0) console.log('cron: chưa có job nào');
  for (const job of list) {
    try {
      await job.run(env);
      console.log(`cron: ${job.name} xong`);
    } catch (err) {
      console.error(`cron: ${job.name} lỗi`, err);
    }
  }
}

export const scheduled: ExportedHandlerScheduledHandler<Env> = (_controller, env, ctx) => {
  ctx.waitUntil(runJobs(jobs, env));
};
