import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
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
import { logger, sanitizeUrlForLog } from './utils/logger';

function classifyIncomingRequest(url = ''): { event: string; label: string } {
  const pathOnly = url.split('?')[0] ?? '';
  if (pathOnly === '/webhook') {
    return { event: 'http.webhook_request', label: 'Webhook' };
  }
  if (pathOnly === '/api/v1' || pathOnly.startsWith('/api/v1/')) {
    return { event: 'http.api_request', label: 'API' };
  }
  return { event: 'http.request', label: 'HTTP' };
}

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors());

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req, res) => {
          const headerId = req.headers['x-request-id'];
          const existing =
            typeof headerId === 'string' && headerId.trim().length > 0
              ? headerId.trim().slice(0, 128)
              : undefined;
          const requestId = existing ?? crypto.randomUUID();
          res.setHeader('X-Request-Id', requestId);
          return requestId;
        },
        autoLogging: {
          ignore: (req) => {
            const rawUrl = (req as { originalUrl?: string }).originalUrl ?? req.url ?? '';
            const pathOnly = rawUrl.split('?')[0] ?? '';
            return pathOnly === '/favicon.ico';
          },
        },
        customLogLevel: (_req, res, err) => {
          if (err || res.statusCode >= 500) return 'error';
          if (res.statusCode >= 400) return 'warn';
          return 'info';
        },
        customProps: (req) => {
          const rawUrl = (req as { originalUrl?: string }).originalUrl ?? req.url;
          const { event } = classifyIncomingRequest(rawUrl);
          return {
            event,
            requestId: req.id,
          };
        },
        customSuccessMessage: (req, res, responseTime) => {
          const rawUrl = (req as { originalUrl?: string }).originalUrl ?? req.url ?? '';
          const targetUrl = sanitizeUrlForLog(rawUrl);
          const { label } = classifyIncomingRequest(rawUrl);
          return `${label} ${req.method} ${targetUrl} -> ${res.statusCode} (${responseTime}ms)`;
        },
        customErrorMessage: (req, res, err) => {
          const rawUrl = (req as { originalUrl?: string }).originalUrl ?? req.url ?? '';
          const targetUrl = sanitizeUrlForLog(rawUrl);
          const { label } = classifyIncomingRequest(rawUrl);
          return `${label} ${req.method} ${targetUrl} failed -> ${res.statusCode}: ${err.message}`;
        },
        serializers: {
          req(req: { method?: string; url?: string }) {
            return {
              method: req.method,
              url: typeof req.url === 'string' ? sanitizeUrlForLog(req.url) : req.url,
            };
          },
          res(res: { statusCode?: number }) {
            return {
              statusCode: res.statusCode,
            };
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

  app.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        name: 'WhatsApp Cloud Testing Platform',
        status: 'running',
      },
    });
  });

  app.get('/favicon.ico', (_req, res) => {
    res.sendStatus(204);
  });

  app.get('/assets/payyantra-logo.png', (_req, res) => {
    const logoPath = path.resolve(process.cwd(), 'public', 'payyantra-logo.png');
    if (!fs.existsSync(logoPath)) {
      res.sendStatus(404);
      return;
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/png').sendFile(logoPath);
  });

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
