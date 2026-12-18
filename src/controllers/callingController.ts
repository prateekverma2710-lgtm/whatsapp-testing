import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import {
  assertRecipientPermitted,
  assertValidPhoneNumber,
} from '../services/recipientPolicy';
import { numericIdSchema } from '../utils/validation';

const callPermissionsQuerySchema = z.object({
  user_wa_id: z.string().min(7),
  phoneNumberId: numericIdSchema.optional(),
});

const manageCallSchema = z.discriminatedUnion('action', [
  z.object({
    phoneNumberId: numericIdSchema.optional(),
    messaging_product: z.literal('whatsapp').default('whatsapp'),
    to: z.string().min(7),
    action: z.literal('connect'),
    session: z.object({
      sdp_type: z.literal('offer'),
      sdp: z.string().min(1),
    }),
    biz_opaque_callback_data: z.string().max(512).optional(),
  }),
  z.object({
    phoneNumberId: numericIdSchema.optional(),
    messaging_product: z.literal('whatsapp').default('whatsapp'),
    to: z.string().min(7),
    action: z.literal('accept'),
    session: z.object({
      sdp_type: z.literal('answer'),
      sdp: z.string().min(1),
    }),
    biz_opaque_callback_data: z.string().max(512).optional(),
  }),
  z.object({
    phoneNumberId: numericIdSchema.optional(),
    messaging_product: z.literal('whatsapp').default('whatsapp'),
    to: z.string().min(7),
    action: z.enum(['pre_accept', 'reject']),
    session: z
      .object({
        sdp_type: z.enum(['offer', 'answer']),
        sdp: z.string().min(1),
      })
      .optional(),
    biz_opaque_callback_data: z.string().max(512).optional(),
  }),
  z.object({
    phoneNumberId: numericIdSchema.optional(),
    messaging_product: z.literal('whatsapp').default('whatsapp'),
    call_id: z.string().min(1),
    action: z.literal('terminate'),
  }),
]);

export async function checkCallPermissions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = callPermissionsQuerySchema.parse(req.query);
    const waId = assertValidPhoneNumber(query.user_wa_id);
    const result = await metaGraphApi.checkCallPermissions(waId, query.phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function manageCall(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = manageCallSchema.parse(req.body);
    const { phoneNumberId, ...payload } = parsed;

    if (payload.action !== 'terminate') {
      payload.to = assertRecipientPermitted(payload.to);
    }

    const result = await metaGraphApi.manageCall(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
