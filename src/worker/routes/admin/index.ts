import { Hono } from 'hono';
import type { AppEnv } from '../../index';
import { requireAdmin } from '../../middleware/require-admin';
import { adminImages } from './images';

// /api/admin/*: chỉ super admin. Không route nào trả device_id (chỉ biệt danh).
export const admin = new Hono<AppEnv>()
  .use('*', requireAdmin)
  .get('/summary', async (c) => {
    const row = await c.env.DB.prepare(
      `SELECT
       (SELECT COUNT(*) FROM notes WHERE image_status = 'pending' AND status = 'visible')
         AS pending_images,
       (SELECT COUNT(*) FROM notes WHERE status = 'hidden_by_reports') AS reported_notes`,
    ).first<{ pending_images: number; reported_notes: number }>();
    return c.json(row);
  })
  .route('/images', adminImages);
