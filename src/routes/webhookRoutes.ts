import { Router, type Request, type Response } from 'express';
import { env } from '../config/env';
import { webhookRateLimiter } from '../middleware/rateLimiter';
import { verifyMetaSignature } from '../middleware/webhookSignature';
import { processWebhookPayload } from '../services/webhookProcessor';
import type { WebhookPayload } from '../types/whatsapp';
import { logger } from '../utils/logger';

const router = Router();

router.get('/meta/whatsapp', webhookRateLimiter, (req: Request, res: Response) => {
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
    logger.info('Meta webhook verification succeeded');
    res.status(200).type('text/plain').send(challenge);
    return;
  }

  logger.warn({ mode }, 'Meta webhook verification failed');
  res.sendStatus(403);
});

router.post(
  '/meta/whatsapp',
  webhookRateLimiter,
  verifyMetaSignature,
  (req: Request, res: Response) => {
    const payload = req.body as WebhookPayload;

    // Acknowledge immediately with HTTP 200 and process asynchronously
    res.status(200).type('text/plain').send('EVENT_RECEIVED');

    setImmediate(() => {
      processWebhookPayload(payload).catch((err) => {
        logger.error(
          { err: err instanceof Error ? err.message : err },
          'Async webhook processing failed'
        );
      });
    });
  }
);

export default router;
