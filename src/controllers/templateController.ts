import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import { redisService } from '../services/redis';
import type { WabaTemplate } from '../types/whatsapp';
import { getOptionalQueryString, getParam, numericIdSchema } from '../utils/validation';

const createTemplateSchema = z.object({
  wabaId: numericIdSchema.optional(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .regex(/^[a-z0-9_]+$/, 'Template name must be lowercase alphanumeric with underscores'),
  language: z.string().trim().min(2).max(16),
  category: z.enum(['AUTHENTICATION', 'MARKETING', 'UTILITY']),
  components: z.array(z.record(z.unknown())).min(1),
  allow_category_change: z.boolean().optional(),
  parameter_format: z.enum(['POSITIONAL', 'NAMED']).optional(),
});

const editTemplateSchema = z
  .object({
    category: z.enum(['AUTHENTICATION', 'MARKETING', 'UTILITY']).optional(),
    components: z.array(z.record(z.unknown())).min(1).optional(),
  })
  .refine((v) => v.category !== undefined || v.components !== undefined, {
    message: 'Provide at least "category" or "components" to update',
  });

const deleteTemplateQuerySchema = z.object({
  name: z.string().trim().min(1),
  hsm_id: numericIdSchema.optional(),
  wabaId: numericIdSchema.optional(),
});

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

function mapTemplate(t: WabaTemplate) {
  return {
    id: t.id,
    name: t.name,
    language: t.language,
    category: t.category,
    status: t.status,
    rejectedReason: t.rejected_reason,
    components: t.components,
  };
}

export async function listTemplates(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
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
        templates: filtered.map(mapTemplate),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function syncTemplates(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templates = await metaGraphApi.fetchTemplates();
    await redisService.cacheTemplates(templates).catch(() => undefined);

    res.status(200).json({
      success: true,
      data: {
        syncedAt: new Date().toISOString(),
        summary: summarizeTemplates(templates),
        templates: templates.map(mapTemplate),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getTemplateById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = numericIdSchema.parse(getParam(req, 'templateId'));
    const fields = getOptionalQueryString(req, 'fields');
    const template = await metaGraphApi.getTemplateById(templateId, fields);

    res.status(200).json({
      success: true,
      data: template,
    });
  } catch (error) {
    next(error);
  }
}

export async function createTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = createTemplateSchema.parse(req.body);
    const { wabaId, ...payload } = parsed;
    const created = await metaGraphApi.createTemplate(payload, wabaId);

    res.status(201).json({
      success: true,
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function editTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = numericIdSchema.parse(getParam(req, 'templateId'));
    const parsed = editTemplateSchema.parse(req.body);
    const result = await metaGraphApi.editTemplate(templateId, parsed);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = deleteTemplateQuerySchema.parse(req.query);
    const result = await metaGraphApi.deleteTemplate(
      { name: parsed.name, hsm_id: parsed.hsm_id },
      parsed.wabaId
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
