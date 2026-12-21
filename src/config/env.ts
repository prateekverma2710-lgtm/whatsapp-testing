import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanFromEnv = z
  .string()
  .optional()
  .transform((val) => {
    if (val === undefined || val === '') return undefined;
    return val.toLowerCase() === 'true' || val === '1';
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  ADMIN_API_KEY: z.string().default(''),

  META_ACCESS_TOKEN: z.string().default(''),
  META_APP_SECRET: z.string().default(''),
  META_VERIFY_TOKEN: z.string().default(''),
  META_APP_ID: z.string().default(''),
  META_WABA_ID: z.string().default(''),
  META_PHONE_NUMBER_ID: z.string().default(''),
  META_GRAPH_API_VERSION: z.string().default('v22.0'),
  META_API_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  META_API_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  REDIS_URL: z.string().default('redis://localhost:6379'),
  CONVERSATION_TTL_SECONDS: z.coerce.number().int().positive().default(86400),
  DEDUP_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  SESSION_IDLE_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(1800),

  // OTP & Authentication Configuration
  OTP_TEST_MODE: booleanFromEnv.transform((v) => v ?? false),
  OTP_SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  OTP_EXPIRY_MINUTES: z.coerce.number().int().positive().default(5),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().max(10).default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(60),

  // Business & Future PayYantra API Configuration
  BUSINESS_TIMEZONE: z.string().default('Asia/Kolkata'),
  PAYYANTRA_API_BASE_URL: z.string().default(''),
  PAYYANTRA_API_KEY: z.string().default(''),
  PAYYANTRA_API_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

  // Optional Approved Template Fallback when 24h Window is Closed (Error 131047)
  WHATSAPP_REENGAGEMENT_TEMPLATE_NAME: z.string().default(''),
  WHATSAPP_REENGAGEMENT_TEMPLATE_LANG: z.string().default('en_US'),

  ALLOWED_TEST_NUMBERS: z.string().default(''),
  AUTO_REPLY_ENABLED: booleanFromEnv.transform((v) => v ?? true),
  MARK_INCOMING_AS_READ: booleanFromEnv.transform((v) => v ?? true),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function normalizePhoneNumber(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

export function parseAllowedTestNumbers(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(',')
    .map((entry) => normalizePhoneNumber(entry.trim()))
    .filter((entry) => entry.length > 0);
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): EnvConfig {
  return envSchema.parse(source);
}

export const env: EnvConfig = loadEnv();
