import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import { getOptionalQueryString, getParam, numericIdSchema } from '../utils/validation';

const businessVerticalEnum = z.enum([
  'OTHER',
  'AUTO',
  'BEAUTY',
  'APPAREL',
  'EDU',
  'ENTERTAIN',
  'EVENT_PLAN',
  'FINANCE',
  'GROCERY',
  'GOVT',
  'HOTEL',
  'HEALTH',
  'NONPROFIT',
  'PROF_SERVICES',
  'RETAIL',
  'TRAVEL',
  'RESTAURANT',
  'ALCOHOL',
  'ONLINE_GAMBLING',
  'PHYSICAL_GAMBLING',
  'OTC_DRUGS',
]);

const updateProfileSchema = z.object({
  phoneNumberId: numericIdSchema.optional(),
  messaging_product: z.literal('whatsapp').default('whatsapp'),
  about: z.string().min(1).max(139).optional(),
  address: z.string().max(256).optional(),
  description: z.string().max(256).optional(),
  email: z.string().email().max(128).optional(),
  profile_picture_handle: z.string().min(1).optional(),
  websites: z.array(z.string().url().max(256)).max(2).optional(),
  vertical: businessVerticalEnum.optional(),
});

export async function getBusinessProfile(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const fields = getOptionalQueryString(req, 'fields');
    const phoneNumberId = getOptionalQueryString(req, 'phoneNumberId');
    if (phoneNumberId) numericIdSchema.parse(phoneNumberId);

    const result = await metaGraphApi.getBusinessProfile(phoneNumberId, fields);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateBusinessProfile(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const { phoneNumberId, ...payload } = parsed;
    const result = await metaGraphApi.updateBusinessProfile(payload, phoneNumberId);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getBusinessProfileById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const profileId = numericIdSchema.parse(getParam(req, 'profileId'));
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getBusinessProfileById(profileId, fields);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateBusinessProfileById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const profileId = numericIdSchema.parse(getParam(req, 'profileId'));
    const parsed = updateProfileSchema.parse(req.body);
    const { phoneNumberId: _ignored, ...payload } = parsed;
    const result = await metaGraphApi.updateBusinessProfileById(profileId, payload);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
