import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import {
  getOptionalQueryString,
  getParam,
  numericIdSchema,
  paginationQuerySchema,
  userIdOrMeSchema,
} from '../utils/validation';

const updateWabaSchema = z
  .object({
    wabaId: numericIdSchema.optional(),
    name: z.string().trim().min(1).max(255).optional(),
    timezone_id: z.string().trim().min(1).optional(),
  })
  .refine((v) => v.name !== undefined || v.timezone_id !== undefined, {
    message: 'Provide at least "name" or "timezone_id"',
  });

const activitiesQuerySchema = paginationQuerySchema.extend({
  wabaId: numericIdSchema.optional(),
  since: z.string().trim().min(1).optional(),
  until: z.string().trim().min(1).optional(),
  activity_type: z.string().trim().min(1).optional(),
});

const subscribeWebhookSchema = z.object({
  wabaId: numericIdSchema.optional(),
  override_callback_uri: z.string().url().optional(),
  verify_token: z.string().min(1).optional(),
});

const listAssignedUsersQuerySchema = paginationQuerySchema.extend({
  wabaId: numericIdSchema.optional(),
  business: numericIdSchema,
});

const wabaPermissionTaskEnum = z.enum([
  'MANAGE',
  'DEVELOP',
  'MANAGE_TEMPLATES',
  'MANAGE_PHONE',
  'VIEW_COST',
  'MANAGE_EXTENSIONS',
  'VIEW_PHONE_ASSETS',
  'MANAGE_PHONE_ASSETS',
  'VIEW_TEMPLATES',
  'VIEW_INSIGHTS',
  'RECEIVE_INCOMING_MESSAGES',
  'MANAGE_BILLING',
  'MANAGE_USERS',
  'MESSAGING',
  'FULL_CONTROL',
]);

const addAssignedUserSchema = z.object({
  wabaId: numericIdSchema.optional(),
  user: numericIdSchema,
  tasks: z.array(wabaPermissionTaskEnum).min(1),
});

const removeAssignedUserSchema = z.object({
  wabaId: numericIdSchema.optional(),
  user: numericIdSchema,
});

export async function getWabaDetails(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const wabaId = getOptionalQueryString(req, 'wabaId');
    if (wabaId) numericIdSchema.parse(wabaId);
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getWabaDetails(wabaId, fields);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateWaba(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = updateWabaSchema.parse(req.body);
    const { wabaId, ...payload } = parsed;
    const result = await metaGraphApi.updateWaba(payload, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getWabaActivities(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = activitiesQuerySchema.parse(req.query);
    const { wabaId, ...params } = query;
    const result = await metaGraphApi.getWabaActivities(params, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function listSubscribedApps(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const wabaId = getOptionalQueryString(req, 'wabaId');
    if (wabaId) numericIdSchema.parse(wabaId);
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.listSubscribedApps(wabaId, fields);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function subscribeToWabaWebhooks(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = subscribeWebhookSchema.parse(req.body ?? {});
    const { wabaId, ...payload } = parsed;
    const result = await metaGraphApi.subscribeToWabaWebhooks(payload, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function unsubscribeFromWabaWebhooks(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const wabaId = getOptionalQueryString(req, 'wabaId');
    if (wabaId) numericIdSchema.parse(wabaId);
    const result = await metaGraphApi.unsubscribeFromWabaWebhooks(wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function listAssignedUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listAssignedUsersQuerySchema.parse(req.query);
    const { wabaId, business, ...params } = query;
    const result = await metaGraphApi.listAssignedUsers(business, params, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function addAssignedUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = addAssignedUserSchema.parse(req.body);
    const { wabaId, ...payload } = parsed;
    const result = await metaGraphApi.addAssignedUser(payload, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function removeAssignedUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = removeAssignedUserSchema.parse(req.body);
    const { wabaId, ...payload } = parsed;
    const result = await metaGraphApi.removeAssignedUser(payload, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getAssignedWabasForUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = userIdOrMeSchema.parse(getParam(req, 'userId'));
    const params = paginationQuerySchema.parse(req.query);
    const result = await metaGraphApi.getAssignedWabasForUser(userId, params);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
