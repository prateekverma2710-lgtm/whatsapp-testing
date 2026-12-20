import pino from 'pino';
import { env } from '../config/env';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'req.headers["x-hub-signature-256"]',
      'req.query["hub.verify_token"]',
      'accessToken',
      'appSecret',
      'verifyToken',
      'META_ACCESS_TOKEN',
      'META_APP_SECRET',
      'META_VERIFY_TOKEN',
      'ADMIN_API_KEY',
      'pin',
      '*.pin',
      'password',
      '*.password',
      'backup',
      '*.backup',
      'access_token',
      '*.access_token',
      'business_public_key',
      '*.business_public_key',
      '*.token',
      '*.secret',
    ],
    censor: '[REDACTED]',
  },
  transport:
    env.NODE_ENV === 'development'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        }
      : undefined,
});
