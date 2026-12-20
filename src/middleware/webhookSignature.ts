import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError, UnauthorizedError } from '../utils/errors';
import { logger } from '../utils/logger';

export interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

export function computeMetaSignature(rawBody: Buffer, appSecret: string): string {
  const hash = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');
  return `sha256=${hash}`;
}

export function verifyMetaSignature(
  req: RequestWithRawBody,
  _res: Response,
  next: NextFunction
): void {
  if (!env.META_APP_SECRET) {
    logger.error(
      {
        event: 'webhook.signature.config_missing',
        requestId: req.id,
      },
      'Webhook signature verification failed: META_APP_SECRET is not configured'
    );
    next(
      new AppError(
        'META_APP_SECRET is not configured on the server',
        503,
        'META_CONFIG_MISSING'
      )
    );
    return;
  }

  const signatureHeader = req.header('x-hub-signature-256');
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    logger.warn(
      {
        event: 'webhook.signature.invalid',
        requestId: req.id,
        reason: 'missing_or_malformed_header',
      },
      'Webhook signature verification failed'
    );
    next(new UnauthorizedError('Missing or malformed X-Hub-Signature-256 header'));
    return;
  }

  if (!req.rawBody) {
    logger.warn(
      {
        event: 'webhook.signature.invalid',
        requestId: req.id,
        reason: 'missing_raw_body',
      },
      'Webhook signature verification failed'
    );
    next(new UnauthorizedError('Missing raw request body for signature verification'));
    return;
  }

  const expectedSignature = computeMetaSignature(req.rawBody, env.META_APP_SECRET);
  const actualBuf = Buffer.from(signatureHeader);
  const expectedBuf = Buffer.from(expectedSignature);

  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    logger.warn(
      {
        event: 'webhook.signature.invalid',
        requestId: req.id,
        reason: 'signature_mismatch',
      },
      'Webhook signature verification failed'
    );
    next(new UnauthorizedError('Invalid X-Hub-Signature-256 signature'));
    return;
  }

  logger.debug(
    {
      event: 'webhook.signature.verified',
      requestId: req.id,
    },
    'Webhook signature verified'
  );
  next();
}
