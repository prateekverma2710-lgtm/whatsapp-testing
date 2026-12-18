import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import { numericIdSchema, paginationQuerySchema } from '../utils/validation';

const listBlockedUsersQuerySchema = paginationQuerySchema.extend({
  phoneNumberId: numericIdSchema.optional(),
});

const blockUsersBodySchema = z.object({
  phoneNumberId: numericIdSchema.optional(),
  messaging_product: z.literal('whatsapp').default('whatsapp'),
  block_users: z
    .array(
      z.object({
        user: z.string().trim().min(7).max(20),
      })
    )
    .min(1)
    .max(50),
});

export async function getBlockedUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listBlockedUsersQuerySchema.parse(req.query);
    const { phoneNumberId, ...params } = query;
    const result = await metaGraphApi.getBlockedUsers(params, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function blockUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = blockUsersBodySchema.parse(req.body);
    const { phoneNumberId, ...payload } = parsed;
    const result = await metaGraphApi.blockUsers(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function unblockUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = blockUsersBodySchema.parse(req.body);
    const { phoneNumberId, ...payload } = parsed;
    const result = await metaGraphApi.unblockUsers(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
