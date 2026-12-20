import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { getConnectedClientBusinesses } from './controllers/businessController';
import {
  getBotDetails,
  getMessageHistoryEvents,
} from './controllers/phoneNumberController';
import { getAssignedWabasForUser } from './controllers/wabaController';
import { env } from './config/env';
import { requireAdminAuth } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimiter';
import type { RequestWithRawBody } from './middleware/webhookSignature';
import blockUsersRoutes from './routes/blockUsersRoutes';
import businessProfileRoutes from './routes/businessProfileRoutes';
import businessRoutes from './routes/businessRoutes';
import callingRoutes from './routes/callingRoutes';
import conversationRoutes from './routes/conversationRoutes';
import flowRoutes from './routes/flowRoutes';
import healthRoutes from './routes/healthRoutes';
import mediaRoutes from './routes/mediaRoutes';
import messageRoutes from './routes/messageRoutes';
import phoneNumberRoutes from './routes/phoneNumberRoutes';
import qrCodeRoutes from './routes/qrCodeRoutes';
import templateRoutes from './routes/templateRoutes';
import wabaRoutes from './routes/wabaRoutes';
import webhookRoutes from './routes/webhookRoutes';
import { logger } from './utils/logger';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors());

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        autoLogging: {
          ignore: (req) => req.url === '/api/v1/health',
        },
        serializers: {
          req(req: { url?: string; query?: Record<string, unknown> }) {
            if (typeof req.url === 'string') {
              req.url = req.url.replace(/([?&]hub\.verify_token=)[^&]*/gi, '$1[REDACTED]');
            }
            if (req.query && typeof req.query === 'object' && 'hub.verify_token' in req.query) {
              req.query = {
                ...req.query,
                'hub.verify_token': '[REDACTED]',
              };
            }
            return req;
          },
        },
      })
    );
  }

  app.use(
    express.json({
      limit: '16mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf;
      },
    })
  );

  app.use(express.urlencoded({ extended: true }));

  app.use('/webhook', webhookRoutes);

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1/health', healthRoutes);
  app.use('/api/v1/messages', messageRoutes);
  app.use('/api/v1/templates', templateRoutes);
  app.use('/api/v1/conversations', conversationRoutes);
  app.use('/api/v1/media', mediaRoutes);
  app.use('/api/v1/qr-codes', qrCodeRoutes);
  app.use('/api/v1/business-profile', businessProfileRoutes);
  app.use('/api/v1/phone-numbers', phoneNumberRoutes);
  app.use('/api/v1/waba', wabaRoutes);
  app.use('/api/v1/businesses', businessRoutes);
  app.use('/api/v1/flows', flowRoutes);
  app.use('/api/v1/calls', callingRoutes);
  app.use('/api/v1/block-users', blockUsersRoutes);

  app.get(
    '/api/v1/apps/:appId/connected-client-businesses',
    requireAdminAuth,
    getConnectedClientBusinesses
  );
  app.get(
    '/api/v1/users/:userId/assigned-wabas',
    requireAdminAuth,
    getAssignedWabasForUser
  );
  app.get(
    '/api/v1/message-history/:messageHistoryId/events',
    requireAdminAuth,
    getMessageHistoryEvents
  );
  app.get('/api/v1/bots/:botId', requireAdminAuth, getBotDetails);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
