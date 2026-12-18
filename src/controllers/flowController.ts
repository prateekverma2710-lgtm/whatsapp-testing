import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import {
  getOptionalQueryString,
  getParam,
  numericIdSchema,
  paginationQuerySchema,
} from '../utils/validation';

const flowCategoryEnum = z.enum([
  'SIGN_UP',
  'SIGN_IN',
  'APPOINTMENT_BOOKING',
  'LEAD_GENERATION',
  'CONTACT_US',
  'CUSTOMER_SUPPORT',
  'SURVEY',
  'OTHER',
]);

const listFlowsQuerySchema = paginationQuerySchema.extend({
  wabaId: numericIdSchema.optional(),
});

const createFlowSchema = z.object({
  wabaId: numericIdSchema.optional(),
  name: z.string().trim().min(1).max(200),
  categories: z.array(flowCategoryEnum).min(1),
  endpoint_uri: z.string().url().optional(),
  clone_flow_id: numericIdSchema.optional(),
  flow_json: z.string().min(2).optional(),
  publish: z.boolean().optional(),
});

const migrateFlowsSchema = z.object({
  wabaId: numericIdSchema.optional(),
  source_waba_id: numericIdSchema,
  source_flow_names: z.array(z.string().min(1)).optional(),
});

const updateFlowMetadataSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    categories: z.array(flowCategoryEnum).min(1).optional(),
    endpoint_uri: z.string().url().optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.categories !== undefined ||
      v.endpoint_uri !== undefined,
    { message: 'Provide name, categories, or endpoint_uri' }
  );

const updateFlowJsonSchema = z.object({
  name: z.string().trim().min(1).max(128).optional().default('flow.json'),
  flow_json: z.union([z.string().min(2), z.record(z.unknown())]),
});

export async function listFlows(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listFlowsQuerySchema.parse(req.query);
    const { wabaId, ...params } = query;
    const result = await metaGraphApi.listFlows(params, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function createFlow(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = createFlowSchema.parse(req.body);
    const { wabaId, ...payload } = parsed;
    const result = await metaGraphApi.createFlow(payload, wabaId);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function migrateFlows(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = migrateFlowsSchema.parse(req.body);
    const { wabaId, ...payload } = parsed;
    const result = await metaGraphApi.migrateFlows(payload, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getFlow(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const flowId = numericIdSchema.parse(getParam(req, 'flowId'));
    const fields = getOptionalQueryString(req, 'fields');
    const dateFormat = getOptionalQueryString(req, 'date_format');
    const result = await metaGraphApi.getFlow(flowId, {
      ...(fields ? { fields } : {}),
      ...(dateFormat ? { date_format: dateFormat } : {}),
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateFlowMetadata(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const flowId = numericIdSchema.parse(getParam(req, 'flowId'));
    const payload = updateFlowMetadataSchema.parse(req.body);
    const result = await metaGraphApi.updateFlowMetadata(flowId, payload);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function deleteFlow(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const flowId = numericIdSchema.parse(getParam(req, 'flowId'));
    const result = await metaGraphApi.deleteFlow(flowId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function listFlowAssets(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const flowId = numericIdSchema.parse(getParam(req, 'flowId'));
    const result = await metaGraphApi.listFlowAssets(flowId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateFlowJson(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const flowId = numericIdSchema.parse(getParam(req, 'flowId'));
    const parsed = updateFlowJsonSchema.parse(req.body);
    const result = await metaGraphApi.updateFlowJson(
      flowId,
      parsed.flow_json,
      parsed.name
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function publishFlow(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const flowId = numericIdSchema.parse(getParam(req, 'flowId'));
    const result = await metaGraphApi.publishFlow(flowId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function deprecateFlow(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const flowId = numericIdSchema.parse(getParam(req, 'flowId'));
    const result = await metaGraphApi.deprecateFlow(flowId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
