import pino from 'pino';
import { env } from '../config/env';

const isDevelopment = env.NODE_ENV === 'development';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  base: {
    service: 'whatsapp-cloud-testing-platform',
    env: env.NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  ...(isDevelopment
    ? {}
    : {
      formatters: {
        level: (label: string) => ({ level: label }),
      },
    }),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'req.headers["x-hub-signature-256"]',
      'req.headers.cookie',
      'req.query["hub.verify_token"]',
      'accessToken',
      '*.accessToken',
      'appSecret',
      '*.appSecret',
      'verifyToken',
      '*.verifyToken',
      'apiKey',
      '*.apiKey',
      'META_ACCESS_TOKEN',
      'META_APP_SECRET',
      'META_VERIFY_TOKEN',
      'ADMIN_API_KEY',
      'REDIS_URL',
      'PAYYANTRA_API_KEY',
      'otp',
      '*.otp',
      'otpCode',
      '*.otpCode',
      'enteredOtp',
      '*.enteredOtp',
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
      '*.authorization',
      '*.api_key',
    ],
    censor: '[REDACTED]',
  },
  transport: isDevelopment
    ? {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l',
        ignore: 'pid,hostname',
        singleLine: false,
      },
    }
    : undefined,
});

export function maskPhoneNumber(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const trimmed = phone.trim();
  if (!trimmed) return undefined;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^\d]/g, '');
  if (!digits) return '***';

  const prefix = hasPlus ? '+' : '';
  if (digits.length <= 4) {
    return `${prefix}${'*'.repeat(digits.length)}`;
  }
  if (digits.length <= 6) {
    return `${prefix}${'*'.repeat(digits.length - 2)}${digits.slice(-2)}`;
  }
  const maskedLen = digits.length - 6;
  return `${prefix}${digits.slice(0, 2)}${'*'.repeat(maskedLen)}${digits.slice(-4)}`;
}

export function sanitizeUrlForLog(rawUrl: string): string {
  return rawUrl
    .replace(
      /([?&](?:hub\.verify_token|access_token|verify_token|api_key|token|secret)=)[^&]*/gi,
      '$1[REDACTED]'
    )
    .replace(
      /(\/api\/v1\/conversations\/)(\+?\d+)/gi,
      (_match, prefix: string, phone: string) =>
        `${prefix}${maskPhoneNumber(phone) ?? '[MASKED]'}`
    );
}

export function formatErrorForLog(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    const errRecord = error as Error & {
      code?: string | number;
      statusCode?: number;
      metaErrorCode?: number;
      metaErrorSubcode?: number;
      fbtraceId?: string;
      isTransient?: boolean;
    };

    return {
      name: errRecord.name,
      message: errRecord.message,
      ...(errRecord.code !== undefined ? { errorCode: errRecord.code } : {}),
      ...(errRecord.statusCode !== undefined ? { statusCode: errRecord.statusCode } : {}),
      ...(errRecord.metaErrorCode !== undefined ? { metaErrorCode: errRecord.metaErrorCode } : {}),
      ...(errRecord.metaErrorSubcode !== undefined
        ? { metaErrorSubcode: errRecord.metaErrorSubcode }
        : {}),
      ...(errRecord.fbtraceId !== undefined ? { fbtraceId: errRecord.fbtraceId } : {}),
      ...(errRecord.isTransient !== undefined ? { isTransient: errRecord.isTransient } : {}),
      ...(isDevelopment && errRecord.stack ? { stack: errRecord.stack } : {}),
    };
  }

  return {
    message: typeof error === 'string' ? error : 'Unknown error',
  };
}
