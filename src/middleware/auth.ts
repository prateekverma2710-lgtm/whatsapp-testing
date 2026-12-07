import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError, UnauthorizedError } from '../utils/errors';

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function requireAdminAuth(req: Request, _res: Response, next: NextFunction): void {
  const configuredKey = env.ADMIN_API_KEY;
  if (!configuredKey) {
    next(
      new AppError(
        'ADMIN_API_KEY is not configured on the server',
        503,
        'ADMIN_AUTH_UNCONFIGURED'
      )
    );
    return;
  }

  const authHeader = req.header('authorization');
  const apiKeyHeader = req.header('x-api-key');

  let providedKey: string | undefined;
  if (authHeader?.startsWith('Bearer ')) {
    providedKey = authHeader.slice('Bearer '.length).trim();
  } else if (apiKeyHeader) {
    providedKey = apiKeyHeader.trim();
  }

  if (!providedKey || !timingSafeEqualString(providedKey, configuredKey)) {
    next(new UnauthorizedError('Invalid or missing administrative API credentials'));
    return;
  }

  next();
}
