import { Hono } from 'hono';
import type { AppEnv } from '../../index';
import { requireAdmin } from '../../middleware/require-admin';
import { adminAccounts } from './accounts';
import { adminImages } from './images';
import { adminModeration } from './moderation';
import { REPORT_QUEUE_SQL, adminReports } from './reports';
import { adminPrompt, adminWords } from './words';

// /api/admin/*: chỉ super admin. Không route nào trả device_id (chỉ biệt danh).
export const admin = new Hono<AppEnv>()
  .use('*', requireAdmin)
  .get('/summary', async (c) => {
    const row = await c.env.DB.prepare(
      `SELECT
       (SELECT COUNT(*) FROM notes WHERE image_status = 'pending' AND status = 'visible')
         AS pending_images,
       (SELECT COUNT(*) FROM notes n WHERE ${REPORT_QUEUE_SQL}) AS reported_notes`,
    )
      .bind(Date.now())
      .first<{ pending_images: number; reported_notes: number }>();
    return c.json(row);
  })
  .route('/images', adminImages)
  .route('/reports', adminReports)
  .route('/accounts', adminAccounts)
  .route('/words', adminWords)
  .route('/prompt', adminPrompt)
  .route('/', adminModeration);
