import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimiter';
import type { RequestWithRawBody } from './middleware/webhookSignature';
import conversationRoutes from './routes/conversationRoutes';
import healthRoutes from './routes/healthRoutes';
import messageRoutes from './routes/messageRoutes';
import templateRoutes from './routes/templateRoutes';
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
      })
    );
  }

  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf;
      },
    })
  );

  app.use(express.urlencoded({ extended: true }));

  app.use('/webhooks', webhookRoutes);

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1/health', healthRoutes);
  app.use('/api/v1/messages', messageRoutes);
  app.use('/api/v1/templates', templateRoutes);
  app.use('/api/v1/conversations', conversationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
