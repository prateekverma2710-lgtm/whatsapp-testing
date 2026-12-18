import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import {
  getOptionalQueryString,
  getParam,
  numericIdSchema,
  paginationQuerySchema,
  qrCodeIdSchema,
} from '../utils/validation';

const listQrCodesQuerySchema = paginationQuerySchema.extend({
  phoneNumberId: numericIdSchema.optional(),
  code: qrCodeIdSchema.optional(),
});

const createOrUpdateQrCodeSchema = z.union([
  z.object({
    phoneNumberId: numericIdSchema.optional(),
    code: qrCodeIdSchema,
    prefilled_message: z.string().min(1).max(140),
  }),
  z.object({
    phoneNumberId: numericIdSchema.optional(),
    prefilled_message: z.string().min(1).max(140),
    generate_qr_image: z.enum(['PNG', 'SVG']).optional(),
  }),
]);

export async function listQrCodes(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listQrCodesQuerySchema.parse(req.query);
    const { phoneNumberId, ...params } = query;
    const result = await metaGraphApi.listQrCodes(params, phoneNumberId);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function createOrUpdateQrCode(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = createOrUpdateQrCodeSchema.parse(req.body);
    const { phoneNumberId, ...payload } = parsed;
    const result = await metaGraphApi.createOrUpdateQrCode(payload, phoneNumberId);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getQrCode(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const codeId = qrCodeIdSchema.parse(getParam(req, 'codeId'));
    const fields = getOptionalQueryString(req, 'fields');
    const phoneNumberId = getOptionalQueryString(req, 'phoneNumberId');
    if (phoneNumberId) numericIdSchema.parse(phoneNumberId);

    const result = await metaGraphApi.getQrCode(codeId, fields, phoneNumberId);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteQrCode(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const codeId = qrCodeIdSchema.parse(getParam(req, 'codeId'));
    const phoneNumberId = getOptionalQueryString(req, 'phoneNumberId');
    if (phoneNumberId) numericIdSchema.parse(phoneNumberId);

    const result = await metaGraphApi.deleteQrCode(codeId, phoneNumberId);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
