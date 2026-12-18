import type { Request } from 'express';
import { z } from 'zod';
import { ValidationError } from './errors';

export const numericIdSchema = z
  .string()
  .trim()
  .regex(/^\d+$/, 'Must be a valid numeric Meta Graph API ID');

export const userIdOrMeSchema = z
  .string()
  .trim()
  .refine((val) => val === 'me' || /^\d+$/.test(val), {
    message: 'Must be "me" or a valid numeric Meta User ID',
  });

export const qrCodeIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{6,64}$/, 'Must be a valid QR code identifier');

export const paginationQuerySchema = z.object({
  fields: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  after: z.string().trim().min(1).optional(),
  before: z.string().trim().min(1).optional(),
});

export function getParam(req: Request, key: string): string {
  const val = req.params[key];
  const raw = Array.isArray(val) ? val[0] : val;
  if (!raw || !raw.trim()) {
    throw new ValidationError(`Missing required path parameter "${key}"`);
  }
  return raw.trim();
}

export function getOptionalQueryString(req: Request, key: string): string | undefined {
  const val = req.query[key];
  if (typeof val === 'string' && val.trim().length > 0) {
    return val.trim();
  }
  return undefined;
}
