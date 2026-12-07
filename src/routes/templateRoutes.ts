import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAdminAuth } from '../middleware/auth';
import { metaGraphApi } from '../services/metaGraphApi';
import { redisService } from '../services/redis';
import type { WabaTemplate } from '../types/whatsapp';

const router = Router();

function summarizeTemplates(templates: WabaTemplate[]) {
  const byStatus: Record<string, number> = {};
  for (const tpl of templates) {
    byStatus[tpl.status] = (byStatus[tpl.status] ?? 0) + 1;
  }
  return {
    total: templates.length,
    byStatus,
  };
}

router.get(
  '/',
  requireAdminAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const statusFilter =
        typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;

      let templates = await redisService.getCachedTemplates().catch(() => null);
      let source: 'cache' | 'meta' = 'cache';

      if (!templates) {
        templates = await metaGraphApi.fetchTemplates();
        source = 'meta';
        await redisService.cacheTemplates(templates).catch(() => undefined);
      }

      const filtered = statusFilter
        ? templates.filter((t) => t.status.toUpperCase() === statusFilter)
        : templates;

      res.status(200).json({
        success: true,
        data: {
          source,
          summary: summarizeTemplates(filtered),
          templates: filtered.map((t) => ({
            id: t.id,
            name: t.name,
            language: t.language,
            category: t.category,
            status: t.status,
            rejectedReason: t.rejected_reason,
            components: t.components,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/sync',
  requireAdminAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const templates = await metaGraphApi.fetchTemplates();
      await redisService.cacheTemplates(templates).catch(() => undefined);

      res.status(200).json({
        success: true,
        data: {
          syncedAt: new Date().toISOString(),
          summary: summarizeTemplates(templates),
          templates: templates.map((t) => ({
            id: t.id,
            name: t.name,
            language: t.language,
            category: t.category,
            status: t.status,
            rejectedReason: t.rejected_reason,
            components: t.components,
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
