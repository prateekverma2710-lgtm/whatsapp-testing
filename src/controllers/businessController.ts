import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import {
  getOptionalQueryString,
  getParam,
  numericIdSchema,
  paginationQuerySchema,
} from '../utils/validation';

const businessWabaQuerySchema = paginationQuerySchema.extend({
  business_type: z
    .union([
      z.enum(['STANDARD', 'PREMIUM', 'ENTERPRISE', 'SMB']),
      z.array(z.enum(['STANDARD', 'PREMIUM', 'ENTERPRISE', 'SMB'])),
    ])
    .optional(),
  find: z.string().trim().min(1).optional(),
  first: z.coerce.number().int().min(1).max(1000).optional(),
  last: z.coerce.number().int().min(1).max(1000).optional(),
});

export async function getBusinessPortfolio(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const businessId = numericIdSchema.parse(getParam(req, 'businessId'));
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getBusinessPortfolio(businessId, fields);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getOwnedWabas(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const businessId = numericIdSchema.parse(getParam(req, 'businessId'));
    const query = businessWabaQuerySchema.parse(req.query);
    const businessType = query.business_type
      ? Array.isArray(query.business_type)
        ? query.business_type
        : [query.business_type]
      : undefined;

    const result = await metaGraphApi.getOwnedWabas(businessId, {
      ...query,
      business_type: businessType,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getClientWabas(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const businessId = numericIdSchema.parse(getParam(req, 'businessId'));
    const query = businessWabaQuerySchema.parse(req.query);
    const businessType = query.business_type
      ? Array.isArray(query.business_type)
        ? query.business_type
        : [query.business_type]
      : undefined;

    const result = await metaGraphApi.getClientWabas(businessId, {
      ...query,
      business_type: businessType,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getCreditLines(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const businessId = numericIdSchema.parse(getParam(req, 'businessId'));
    const result = await metaGraphApi.getCreditLines(businessId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getConnectedClientBusinesses(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const appId = numericIdSchema.parse(getParam(req, 'appId'));
    const params = paginationQuerySchema.parse(req.query);
    const result = await metaGraphApi.getConnectedClientBusinesses(appId, params);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
