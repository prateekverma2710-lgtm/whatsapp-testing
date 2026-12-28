import { env } from '../config/env';
import type {
  CollectionPeriodId,
  DateRangeSelection,
  SupportedLanguage,
} from '../types/whatsapp';
import { logger, maskPhoneNumber } from '../utils/logger';

export const TEST_OTP_CODE = '2026';

let securityWarningLogged = false;

export function warnIfOtpTestModeInProduction(): void {
  if (env.NODE_ENV === 'production' && env.OTP_TEST_MODE && !securityWarningLogged) {
    securityWarningLogged = true;
    logger.warn(
      {
        event: 'security.otp_test_mode_enabled',
        env: env.NODE_ENV,
        otpTestMode: true,
      },
      'SECURITY WARNING: OTP_TEST_MODE is enabled in production! Fixed test OTP is NOT production authentication.'
    );
  }
}

export interface PayYantraClientConfig {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
}

export function getPayYantraClientConfig(): PayYantraClientConfig {
  return {
    baseUrl: env.PAYYANTRA_API_BASE_URL.trim(),
    apiKey: env.PAYYANTRA_API_KEY.trim(),
    timeoutMs: env.PAYYANTRA_API_TIMEOUT_MS,
  };
}

export function isPayYantraApiConfigured(config = getPayYantraClientConfig()): boolean {
  return config.baseUrl.length > 0 && config.apiKey.length > 0;
}

// ============================================================================
// A. Customer Service Contract
// ============================================================================

export interface PayYantraMerchantProfile {
  merchantId: string;
  businessName?: string;
  registeredPhone: string;
  active: boolean;
}

export interface PayYantraCustomerService {
  lookupMerchantByPhone(
    phone: string,
    requestId?: string
  ): Promise<{ available: boolean; merchant?: PayYantraMerchantProfile; reason?: string }>;
}

// ============================================================================
// B. OTP Service Contract & Controlled Test Implementation
// ============================================================================

export interface OtpDispatchResult {
  available: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  expiresAtIso: string;
  testOtpDisplay?: string;
  reason?: string;
}

export interface OtpVerifyResult {
  valid: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  reason?: 'invalid_otp' | 'provider_unconfigured';
}

export interface PayYantraOtpService {
  requestOtp(params: {
    phone: string;
    sessionId: string;
    requestId?: string;
  }): Promise<OtpDispatchResult>;
  verifyOtp(params: {
    phone: string;
    sessionId: string;
    enteredOtp: string;
    requestId?: string;
  }): Promise<OtpVerifyResult>;
}

export class ControlledPayYantraOtpService implements PayYantraOtpService {
  public async requestOtp(params: {
    phone: string;
    sessionId: string;
    requestId?: string;
  }): Promise<OtpDispatchResult> {
    const expiresAtIso = new Date(
      Date.now() + env.OTP_EXPIRY_MINUTES * 60 * 1000
    ).toISOString();

    if (env.OTP_TEST_MODE) {
      warnIfOtpTestModeInProduction();
      return {
        available: true,
        mode: 'test',
        expiresAtIso,
        testOtpDisplay: TEST_OTP_CODE,
      };
    }

    logger.warn(
      {
        event: 'payyantra.otp.provider_unconfigured',
        requestId: params.requestId,
        sessionId: params.sessionId,
        phone: maskPhoneNumber(params.phone),
      },
      'OTP_TEST_MODE is disabled and no live PayYantra OTP provider is integrated'
    );

    return {
      available: false,
      mode: 'unconfigured',
      expiresAtIso,
      reason: 'OTP_PROVIDER_NOT_CONFIGURED',
    };
  }

  public async verifyOtp(params: {
    phone: string;
    sessionId: string;
    enteredOtp: string;
    requestId?: string;
  }): Promise<OtpVerifyResult> {
    if (!env.OTP_TEST_MODE) {
      logger.warn(
        {
          event: 'payyantra.otp.verification_blocked',
          requestId: params.requestId,
          sessionId: params.sessionId,
          phone: maskPhoneNumber(params.phone),
        },
        'Rejected OTP verification: OTP_TEST_MODE is false and no live OTP provider is configured'
      );
      return {
        valid: false,
        mode: 'unconfigured',
        reason: 'provider_unconfigured',
      };
    }

    warnIfOtpTestModeInProduction();
    const normalized = params.enteredOtp.trim();
    return {
      valid: normalized === TEST_OTP_CODE,
      mode: 'test',
      ...(normalized === TEST_OTP_CODE ? {} : { reason: 'invalid_otp' as const }),
    };
  }
}

// ============================================================================
// C. Collection Service Contract
// ============================================================================

export interface CollectionSummaryRequest {
  phone: string;
  sessionId: string;
  period: CollectionPeriodId;
  dateRange: DateRangeSelection;
  language: SupportedLanguage;
  requestId?: string;
}

export interface CollectionSummaryData {
  totalVolume: number;
  successfulTransactions: number;
  totalReceivable: number;
  currency: string;
}

export interface CollectionSummaryResponse {
  available: boolean;
  data?: CollectionSummaryData;
  reason?: string;
}

export interface PayYantraCollectionService {
  fetchCollectionSummary(
    request: CollectionSummaryRequest
  ): Promise<CollectionSummaryResponse>;
}

export class UnconfiguredPayYantraCollectionService implements PayYantraCollectionService {
  public async fetchCollectionSummary(
    request: CollectionSummaryRequest
  ): Promise<CollectionSummaryResponse> {
    const config = getPayYantraClientConfig();
    logger.warn(
      {
        event: 'whatsapp.collection.fetch.unavailable',
        requestId: request.requestId,
        sessionId: request.sessionId,
        phone: maskPhoneNumber(request.phone),
        period: request.period,
        startDate: request.dateRange.startDate,
        endDate: request.dateRange.endDate,
        timezone: request.dateRange.timezone,
        hasBaseUrl: config.baseUrl.length > 0,
        hasApiKey: config.apiKey.length > 0,
      },
      'PayYantra collection API integration is not yet connected'
    );

    return {
      available: false,
      reason: 'PAYYANTRA_COLLECTION_API_NOT_CONFIGURED',
    };
  }
}

// ============================================================================
// D. Settlement Service Contract (Separate from Collection)
// ============================================================================

export interface SettlementSummaryRequest {
  phone: string;
  sessionId: string;
  period: CollectionPeriodId;
  dateRange: DateRangeSelection;
  language: SupportedLanguage;
  requestId?: string;
}

export interface SettlementSummaryResponse {
  available: boolean;
  summaryText?: string;
  reason?: string;
}

export interface PayYantraSettlementService {
  fetchSettlementSummary(
    request: SettlementSummaryRequest
  ): Promise<SettlementSummaryResponse>;
}

export class UnconfiguredPayYantraSettlementService implements PayYantraSettlementService {
  public async fetchSettlementSummary(
    request: SettlementSummaryRequest
  ): Promise<SettlementSummaryResponse> {
    const config = getPayYantraClientConfig();
    logger.warn(
      {
        event: 'whatsapp.settlement.fetch.unavailable',
        requestId: request.requestId,
        sessionId: request.sessionId,
        phone: maskPhoneNumber(request.phone),
        period: request.period,
        startDate: request.dateRange.startDate,
        endDate: request.dateRange.endDate,
        timezone: request.dateRange.timezone,
        hasBaseUrl: config.baseUrl.length > 0,
        hasApiKey: config.apiKey.length > 0,
      },
      'PayYantra settlement API integration is not yet connected'
    );

    return {
      available: false,
      reason: 'PAYYANTRA_SETTLEMENT_API_NOT_CONFIGURED',
    };
  }
}

// ============================================================================
// E. Unconfigured Customer Lookup + Existing Icebreaker Prompt Contract
// ============================================================================

export class UnconfiguredPayYantraCustomerService implements PayYantraCustomerService {
  public async lookupMerchantByPhone(
    phone: string,
    requestId?: string
  ): Promise<{ available: boolean; merchant?: PayYantraMerchantProfile; reason?: string }> {
    logger.debug(
      {
        event: 'payyantra.customer.lookup_skipped',
        requestId,
        phone: maskPhoneNumber(phone),
      },
      'PayYantra customer lookup is not connected in this development phase'
    );
    return {
      available: false,
      reason: 'PAYYANTRA_CUSTOMER_API_NOT_CONFIGURED',
    };
  }
}

export function formatCurrencyAmount(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatTransactionCount(count: number): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(count);
}

export interface PayYantraIntentContext {
  customerPhone: string;
  customerName?: string;
  messageId: string;
  prompt: string;
  promptId?: string;
  selectedOptionId?: string;
  selectedOptionTitle?: string;
  rawText?: string;
  requestId?: string;
}

export interface PayYantraResponseResult {
  replyText: string;
  source: 'static' | 'api';
}

export interface PayYantraService {
  resolveOptionResponse(context: PayYantraIntentContext): Promise<PayYantraResponseResult>;
}

export class StaticPayYantraService implements PayYantraService {
  public async resolveOptionResponse(
    context: PayYantraIntentContext
  ): Promise<PayYantraResponseResult> {
    return {
      replyText: `Thank you for selecting "${context.prompt}". PayYantra Innovations Pvt Ltd has received your request and will assist you shortly.`,
      source: 'static',
    };
  }
}

export const payyantraCustomerService: PayYantraCustomerService =
  new UnconfiguredPayYantraCustomerService();
export const payyantraOtpService: PayYantraOtpService =
  new ControlledPayYantraOtpService();
export const payyantraCollectionService: PayYantraCollectionService =
  new UnconfiguredPayYantraCollectionService();
export const payyantraSettlementService: PayYantraSettlementService =
  new UnconfiguredPayYantraSettlementService();
export const payyantraService: PayYantraService = new StaticPayYantraService();
