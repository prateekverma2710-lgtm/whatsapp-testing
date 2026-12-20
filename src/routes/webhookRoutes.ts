import { Router, type Request, type Response } from 'express';
import { env } from '../config/env';
import { webhookRateLimiter } from '../middleware/rateLimiter';
import { verifyMetaSignature } from '../middleware/webhookSignature';
import { processWebhookPayload } from '../services/webhookProcessor';
import type { WebhookPayload } from '../types/whatsapp';
import { formatErrorForLog, logger } from '../utils/logger';

const router = Router();

router.get('/', webhookRateLimiter, (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (
    mode === 'subscribe' &&
    typeof token === 'string' &&
    env.META_VERIFY_TOKEN.length > 0 &&
    token === env.META_VERIFY_TOKEN &&
    typeof challenge === 'string'
  ) {
    logger.info(
      {
        event: 'webhook.verification.succeeded',
        requestId: req.id,
      },
      'Meta webhook verification succeeded'
    );
    res.status(200).type('text/plain').send(challenge);
    return;
  }

  logger.warn(
    {
      event: 'webhook.verification.failed',
      requestId: req.id,
      mode: typeof mode === 'string' ? mode : undefined,
      hasToken: typeof token === 'string' && token.length > 0,
      hasChallenge: typeof challenge === 'string',
    },
    'Meta webhook verification failed'
  );
  res.sendStatus(403);
});

router.post(
  '/',
  webhookRateLimiter,
  verifyMetaSignature,
  (req: Request, res: Response) => {
    const payload = req.body as WebhookPayload;
    const requestId = req.id !== undefined ? String(req.id) : undefined;

    // Acknowledge immediately with HTTP 200 and process asynchronously
    res.status(200).type('text/plain').send('EVENT_RECEIVED');

    setImmediate(() => {
      processWebhookPayload(payload, { requestId }).catch((err) => {
        logger.error(
          {
            event: 'webhook.processing.failed',
            requestId,
            error: formatErrorForLog(err),
          },
          'Async webhook processing failed'
        );
      });
    });
  }
);

export default router;
