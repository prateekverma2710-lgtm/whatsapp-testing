import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError, UnauthorizedError } from '../utils/errors';
import { logger, sanitizeUrlForLog } from '../utils/logger';

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function requireAdminAuth(req: Request, _res: Response, next: NextFunction): void {
  const validTokens = [env.META_ACCESS_TOKEN, env.ADMIN_API_KEY].filter(
    (t) => t.length > 0
  );

  if (validTokens.length === 0) {
    logger.error(
      {
        event: 'auth.unconfigured',
        requestId: req.id,
        method: req.method,
        path: sanitizeUrlForLog(req.path),
      },
      'Admin authentication failed: no server tokens configured'
    );
    next(
      new AppError(
        'Neither META_ACCESS_TOKEN nor ADMIN_API_KEY is configured on the server',
        503,
        'AUTH_UNCONFIGURED'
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

  const isAuthorized =
    providedKey !== undefined &&
    validTokens.some((token) => timingSafeEqualString(providedKey, token));

  if (!isAuthorized) {
    logger.warn(
      {
        event: 'auth.failed',
        requestId: req.id,
        method: req.method,
        path: sanitizeUrlForLog(req.path),
        reason: providedKey ? 'invalid_token' : 'missing_token',
      },
      'PayYantra API authentication failed'
    );
    next(new UnauthorizedError('Invalid or missing API token'));
    return;
  }

  next();
}
