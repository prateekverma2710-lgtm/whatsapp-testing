import axios, { AxiosError, AxiosInstance, type AxiosRequestConfig } from 'axios';
import { env, normalizePhoneNumber } from '../config/env';
import type {
  AddAssignedUserRequest,
  AssignedUser,
  AssignedWhatsAppBusinessAccount,
  BlockUsersMutationResponse,
  BlockUsersRequest,
  BlockedUser,
  BusinessComplianceInfo,
  BusinessEncryptionInfo,
  BusinessPortfolio,
  BusinessWabaQueryParams,
  CallPermissionResponse,
  CommerceSettingsItem,
  ConnectedClientBusiness,
  ConversationalAutomationRequest,
  ConversationalAutomationSettings,
  CreateFlowRequest,
  CreatePhoneNumberRequest,
  CreatePhoneNumberResponse,
  CreateQrCodeRequest,
  CreateTemplateRequest,
  CreateTemplateResponse,
  CursorPagedResponse,
  DownloadedMediaResult,
  EditTemplateRequest,
  ExtendedCreditLine,
  ExtendedOutgoingMessage,
  FlowAsset,
  ListPhoneNumbersParams,
  ListQrCodesParams,
  ManageCallRequest,
  ManageCallResponse,
  MarketingMessageRequest,
  MarketingMessageResponse,
  MediaMetadataResponse,
  MessageDeliveryStatusEvent,
  MessageHistoryEntry,
  MetaSuccessResponse,
  MigrateFlowsRequest,
  MigrateFlowsResponse,
  OfficialBusinessAccountStatus,
  OfficialBusinessAccountUpdateResponse,
  PaginationParams,
  PhoneNumberConversationalAutomationResponse,
  PhoneNumberSettingsResponse,
  QrCodeDetails,
  RegisterPhoneNumberRequest,
  RemoveAssignedUserRequest,
  RequestVerificationCodeRequest,
  SubscribeWabaWebhookRequest,
  SubscribedApp,
  UpdateBusinessComplianceRequest,
  UpdateBusinessProfileRequest,
  UpdateCommerceSettingsRequest,
  UpdateFlowJsonResponse,
  UpdateFlowMetadataRequest,
  UpdateOfficialBusinessAccountRequest,
  UpdatePhoneNumberRequest,
  UpdatePhoneNumberSettingsRequest,
  UpdateQrCodeRequest,
  UpdateWabaRequest,
  UploadMediaResponse,
  VerifyPhoneNumberCodeRequest,
  VerifyPhoneNumberCodeResponse,
  WabaActivitiesParams,
  WabaActivity,
  WabaSubscriptionMutationResponse,
  WhatsAppBusinessAccount,
  WhatsAppBusinessBot,
  WhatsAppBusinessProfile,
  WhatsAppBusinessProfileResponse,
  WhatsAppFlow,
  WhatsAppPhoneNumber,
} from '../types/metaApi';
import type {
  InteractiveListSection,
  MetaApiErrorDetail,
  OutgoingMessagePayload,
  SendMessageResponse,
  TemplateComponentPayload,
  WabaTemplate,
} from '../types/whatsapp';
import { AppError, MetaApiError, ValidationError } from '../utils/errors';
import { logger, sanitizeUrlForLog } from '../utils/logger';

const META_RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80007, 130429, 131048, 131056]);
const RETRYABLE_HTTP_STATUSES = new Set([500, 502, 503, 504]);
const ALLOWED_MEDIA_HOST_SUFFIXES = [
  '.fbsbx.com',
  'fbsbx.com',
  '.whatsapp.net',
  '.fbcdn.net',
  'graph.facebook.com',
];

export interface MetaPhoneHealthInfo {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
}

export interface MetaRequestOptions {
  operation: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryIdempotentNetworkErrors?: boolean;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_MEDIA_HOST_SUFFIXES.some((suffix) =>
      suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix
    );
  } catch {
    return false;
  }
}

export class MetaGraphApiService {
  private readonly client: AxiosInstance;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(client?: AxiosInstance, sleepFn: (ms: number) => Promise<void> = defaultSleep) {
    this.client =
      client ??
      axios.create({
        baseURL: `https://graph.facebook.com/${env.META_GRAPH_API_VERSION}`,
        timeout: env.META_API_TIMEOUT_MS,
        headers: {
          'Content-Type': 'application/json',
        },
      });
    this.sleepFn = sleepFn;
  }

  private getAccessToken(): string {
    if (!env.META_ACCESS_TOKEN) {
      throw new AppError('META_ACCESS_TOKEN is not configured', 503, 'META_CONFIG_MISSING');
    }
    return env.META_ACCESS_TOKEN;
  }

  private getPhoneNumberId(override?: string): string {
    const id = override || env.META_PHONE_NUMBER_ID;
    if (!id) {
      throw new AppError('META_PHONE_NUMBER_ID is not configured', 503, 'META_CONFIG_MISSING');
    }
    return id;
  }

  private getWabaId(override?: string): string {
    const id = override || env.META_WABA_ID;
    if (!id) {
      throw new AppError('META_WABA_ID is not configured', 503, 'META_CONFIG_MISSING');
    }
    return id;
  }

  private getAppId(override?: string): string {
    const id = override || env.META_APP_ID;
    if (!id) {
      throw new AppError('META_APP_ID is not configured', 503, 'META_CONFIG_MISSING');
    }
    return id;
  }

  private parseRetryAfter(axiosErr: AxiosError): number | undefined {
    const raw = axiosErr.response?.headers?.['retry-after'];
    if (typeof raw === 'string') {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return raw;
    }
    return undefined;
  }

  private shouldRetryError(
    error: unknown,
    attempt: number,
    maxRetries: number,
    isIdempotentMethod: boolean
  ): { retry: boolean; delayMs: number } {
    if (attempt >= maxRetries || !axios.isAxiosError(error)) {
      return { retry: false, delayMs: 0 };
    }

    const axiosErr = error as AxiosError<{ error?: MetaApiErrorDetail }>;
    const httpStatus = axiosErr.response?.status;
    const metaErr = axiosErr.response?.data?.error;

    const isTransientMeta = metaErr?.is_transient === true;
    const isRetryableHttp = httpStatus !== undefined && RETRYABLE_HTTP_STATUSES.has(httpStatus);
    const isNetworkOrTimeout = !axiosErr.response && isIdempotentMethod;

    if (!isTransientMeta && !isRetryableHttp && !isNetworkOrTimeout) {
      return { retry: false, delayMs: 0 };
    }

    const retryAfterSec = this.parseRetryAfter(axiosErr);
    if (retryAfterSec !== undefined && retryAfterSec <= 5) {
      return { retry: true, delayMs: retryAfterSec * 1000 };
    }

    const baseDelay = 250 * Math.pow(2, attempt);
    const jitter = Math.floor(Math.random() * 100);
    return { retry: true, delayMs: Math.min(baseDelay + jitter, 5000) };
  }

  private handleAxiosError(error: unknown, operation: string): never {
    if (axios.isAxiosError(error)) {
      const axiosErr = error as AxiosError<{ error?: MetaApiErrorDetail }>;
      const httpStatus = axiosErr.response?.status;
      const metaErr = axiosErr.response?.data?.error;
      const retryAfterSeconds = this.parseRetryAfter(axiosErr);

      const isRateLimit =
        httpStatus === 429 ||
        (metaErr?.code !== undefined && META_RATE_LIMIT_CODES.has(metaErr.code));

      const statusCode = isRateLimit
        ? 429
        : httpStatus && httpStatus >= 400 && httpStatus < 500
          ? httpStatus
          : 502;

      const message =
        metaErr?.message || axiosErr.message || `Meta Graph API ${operation} failed`;

      logger.error(
        {
          event: 'meta.api.request_failed',
          operation,
          httpStatus,
          errorCode: statusCode === 429 ? 'META_RATE_LIMIT' : 'META_API_ERROR',
          metaErrorCode: metaErr?.code,
          metaErrorSubcode: metaErr?.error_subcode,
          fbtraceId: metaErr?.fbtrace_id,
          isTransient: metaErr?.is_transient,
          isRateLimit,
          retryAfterSeconds,
          errorMessage: message,
        },
        'Meta Graph API request failed'
      );

      throw new MetaApiError(message, statusCode, {
        httpStatus,
        metaErrorCode: metaErr?.code,
        metaErrorSubcode: metaErr?.error_subcode,
        fbtraceId: metaErr?.fbtrace_id,
        type: metaErr?.type,
        isTransient: metaErr?.is_transient,
        errorUserTitle: metaErr?.error_user_title,
        errorUserMsg: metaErr?.error_user_msg,
        retryAfterSeconds,
        errorData: metaErr?.error_data,
      });
    }

    throw error;
  }

  private async request<T>(
    config: AxiosRequestConfig,
    options: MetaRequestOptions
  ): Promise<{ data: T; headers: Record<string, unknown> }> {
    const token = this.getAccessToken();
    const maxRetries = options.maxRetries ?? env.META_API_MAX_RETRIES;
    const method = (config.method ?? 'GET').toUpperCase();
    const isIdempotent =
      options.retryIdempotentNetworkErrors ?? (method === 'GET' || method === 'DELETE');

    let attempt = 0;
    while (true) {
      const startedAt = Date.now();
      try {
        const response = await this.client.request<T>({
          ...config,
          timeout: options.timeoutMs ?? config.timeout ?? env.META_API_TIMEOUT_MS,
          headers: {
            ...config.headers,
            Authorization: `Bearer ${token}`,
          },
        });

        const responseHeaders = (response.headers ?? {}) as Record<string, unknown>;
        logger.info(
          {
            event: 'meta.api.request_succeeded',
            operation: options.operation,
            method,
            endpoint: sanitizeUrlForLog(config.url ?? ''),
            status: response.status,
            durationMs: Date.now() - startedAt,
            ...(attempt > 0 ? { attempt } : {}),
            ...(typeof responseHeaders['x-fb-trace-id'] === 'string'
              ? { fbtraceId: responseHeaders['x-fb-trace-id'] }
              : {}),
          },
          'Meta Graph API request succeeded'
        );

        return {
          data: response.data,
          headers: responseHeaders,
        };
      } catch (error) {
        const { retry, delayMs } = this.shouldRetryError(
          error,
          attempt,
          maxRetries,
          isIdempotent
        );
        if (retry) {
          logger.warn(
            {
              event: 'meta.api.request_retry',
              operation: options.operation,
              method,
              endpoint: sanitizeUrlForLog(config.url ?? ''),
              attempt: attempt + 1,
              delayMs,
            },
            'Retrying transient Meta Graph API error'
          );
          attempt += 1;
          await this.sleepFn(delayMs);
          continue;
        }
        this.handleAxiosError(error, options.operation);
      }
    }
  }

  public async fetchAllPages<T>(
    path: string,
    params: Record<string, unknown>,
    operation: string,
    maxPages = 20
  ): Promise<{ data: T[]; paging?: CursorPagedResponse<T>['paging'] }> {
    const collected: T[] = [];
    let after: string | undefined =
      typeof params.after === 'string' ? params.after : undefined;
    let lastPaging: CursorPagedResponse<T>['paging'];

    for (let page = 0; page < maxPages; page += 1) {
      const { data: res } = await this.request<CursorPagedResponse<T>>(
        {
          method: 'GET',
          url: path,
          params: {
            ...params,
            ...(after ? { after } : {}),
          },
        },
        { operation }
      );

      if (Array.isArray(res.data)) {
        collected.push(...res.data);
      }
      lastPaging = res.paging;

      const nextCursor = res.paging?.cursors?.after;
      if (!res.paging?.next || !nextCursor || nextCursor === after) {
        break;
      }
      after = nextCursor;
    }

    return { data: collected, paging: lastPaging };
  }

  // ==========================================================================
  // Existing Messaging & Health Methods (Preserved)
  // ==========================================================================

  private async postMessage(
    payload: Record<string, unknown>,
    phoneNumberId?: string
  ): Promise<SendMessageResponse> {
    const senderId = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<SendMessageResponse>(
      {
        method: 'POST',
        url: `/${senderId}/messages`,
        data: payload,
      },
      { operation: 'postMessage', retryIdempotentNetworkErrors: false }
    );

    return data;
  }

  public async sendRawPayload(
    payload: OutgoingMessagePayload | ExtendedOutgoingMessage,
    phoneNumberId?: string
  ): Promise<SendMessageResponse> {
    return this.postMessage(payload as unknown as Record<string, unknown>, phoneNumberId);
  }

  public async sendTextMessage(
    to: string,
    body: string,
    options?: { previewUrl?: boolean; phoneNumberId?: string; contextMessageId?: string }
  ): Promise<SendMessageResponse> {
    const payload: ExtendedOutgoingMessage = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizePhoneNumber(to),
      type: 'text',
      ...(options?.contextMessageId ? { context: { message_id: options.contextMessageId } } : {}),
      text: {
        preview_url: options?.previewUrl ?? false,
        body,
      },
    };
    return this.sendRawPayload(payload, options?.phoneNumberId);
  }

  public async sendImageMessage(
    to: string,
    image: { link?: string; id?: string; caption?: string },
    phoneNumberId?: string
  ): Promise<SendMessageResponse> {
    const payload: ExtendedOutgoingMessage = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizePhoneNumber(to),
      type: 'image',
      image,
    };
    return this.sendRawPayload(payload, phoneNumberId);
  }

  public async sendInteractiveButtons(
    to: string,
    bodyText: string,
    buttons: Array<{ id: string; title: string }>,
    options?: {
      headerText?: string;
      headerImage?: { link?: string; id?: string };
      footerText?: string;
      phoneNumberId?: string;
    }
  ): Promise<SendMessageResponse> {
    const header = options?.headerImage
      ? { type: 'image' as const, image: options.headerImage }
      : options?.headerText
        ? { type: 'text' as const, text: options.headerText }
        : undefined;

    const payload: OutgoingMessagePayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizePhoneNumber(to),
      type: 'interactive',
      interactive: {
        type: 'button',
        ...(header ? { header } : {}),
        body: { text: bodyText },
        ...(options?.footerText ? { footer: { text: options.footerText } } : {}),
        action: {
          buttons: buttons.map((btn) => ({
            type: 'reply',
            reply: {
              id: btn.id,
              title: btn.title,
            },
          })),
        },
      },
    };
    return this.sendRawPayload(payload, options?.phoneNumberId);
  }

  public async sendInteractiveList(
    to: string,
    bodyText: string,
    buttonLabel: string,
    sections: InteractiveListSection[],
    options?: { headerText?: string; footerText?: string; phoneNumberId?: string }
  ): Promise<SendMessageResponse> {
    const payload: OutgoingMessagePayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizePhoneNumber(to),
      type: 'interactive',
      interactive: {
        type: 'list',
        ...(options?.headerText
          ? { header: { type: 'text', text: options.headerText } }
          : {}),
        body: { text: bodyText },
        ...(options?.footerText ? { footer: { text: options.footerText } } : {}),
        action: {
          button: buttonLabel,
          sections,
        },
      },
    };
    return this.sendRawPayload(payload, options?.phoneNumberId);
  }

  public async sendTemplateMessage(
    to: string,
    templateName: string,
    languageCode: string,
    components?: TemplateComponentPayload[],
    phoneNumberId?: string
  ): Promise<SendMessageResponse> {
    const payload: OutgoingMessagePayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizePhoneNumber(to),
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode },
        ...(components && components.length > 0 ? { components } : {}),
      },
    };
    return this.sendRawPayload(payload, phoneNumberId);
  }

  public async sendMarketingMessage(
    payload: MarketingMessageRequest,
    phoneNumberId?: string
  ): Promise<MarketingMessageResponse> {
    const senderId = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MarketingMessageResponse>(
      {
        method: 'POST',
        url: `/${senderId}/marketing_messages`,
        data: {
          ...payload,
          to: normalizePhoneNumber(payload.to),
        },
      },
      { operation: 'sendMarketingMessage', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async markMessageAsRead(
    messageId: string,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const senderId = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${senderId}/messages`,
        data: {
          messaging_product: 'whatsapp',
          status: 'read',
          message_id: messageId,
        },
      },
      { operation: 'markMessageAsRead', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async fetchTemplates(options?: {
    limit?: number;
    status?: string;
    name?: string;
    fields?: string;
    after?: string;
    before?: string;
    wabaId?: string;
  }): Promise<WabaTemplate[]> {
    const wabaId = this.getWabaId(options?.wabaId);
    const { data } = await this.request<CursorPagedResponse<WabaTemplate>>(
      {
        method: 'GET',
        url: `/${wabaId}/message_templates`,
        params: {
          fields:
            options?.fields ?? 'id,name,language,category,status,components,rejected_reason',
          limit: options?.limit ?? 100,
          ...(options?.status ? { status: options.status } : {}),
          ...(options?.name ? { name: options.name } : {}),
          ...(options?.after ? { after: options.after } : {}),
          ...(options?.before ? { before: options.before } : {}),
        },
      },
      { operation: 'fetchTemplates' }
    );
    return data.data ?? [];
  }

  public async checkHealth(): Promise<MetaPhoneHealthInfo> {
    const phoneNumberId = this.getPhoneNumberId();
    const { data } = await this.request<MetaPhoneHealthInfo>(
      {
        method: 'GET',
        url: `/${phoneNumberId}`,
        params: {
          fields: 'id,display_phone_number,verified_name,quality_rating',
        },
      },
      { operation: 'checkHealth' }
    );
    return data;
  }

  // ==========================================================================
  // Module 1: WhatsApp Business Account Management
  // ==========================================================================

  public async getWabaDetails(
    wabaId?: string,
    fields?: string
  ): Promise<WhatsAppBusinessAccount> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<WhatsAppBusinessAccount>(
      {
        method: 'GET',
        url: `/${id}`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getWabaDetails' }
    );
    return data;
  }

  public async updateWaba(
    payload: UpdateWabaRequest,
    wabaId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}`,
        data: payload,
      },
      { operation: 'updateWaba', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getWabaActivities(
    params: WabaActivitiesParams = {},
    wabaId?: string
  ): Promise<CursorPagedResponse<WabaActivity>> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<CursorPagedResponse<WabaActivity>>(
      {
        method: 'GET',
        url: `/${id}/activities`,
        params,
      },
      { operation: 'getWabaActivities' }
    );
    return data;
  }

  // ==========================================================================
  // Module 2: Business Management & Client Accounts
  // ==========================================================================

  public async getBusinessPortfolio(
    businessId: string,
    fields?: string
  ): Promise<BusinessPortfolio> {
    const { data } = await this.request<BusinessPortfolio>(
      {
        method: 'GET',
        url: `/${businessId}`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getBusinessPortfolio' }
    );
    return data;
  }

  public async getOwnedWabas(
    businessId: string,
    params: BusinessWabaQueryParams = {}
  ): Promise<CursorPagedResponse<WhatsAppBusinessAccount>> {
    const { data } = await this.request<CursorPagedResponse<WhatsAppBusinessAccount>>(
      {
        method: 'GET',
        url: `/${businessId}/owned_whatsapp_business_accounts`,
        params: {
          ...params,
          ...(params.business_type
            ? { business_type: JSON.stringify(params.business_type) }
            : {}),
        },
      },
      { operation: 'getOwnedWabas' }
    );
    return data;
  }

  public async getClientWabas(
    businessId: string,
    params: BusinessWabaQueryParams = {}
  ): Promise<CursorPagedResponse<WhatsAppBusinessAccount>> {
    const { data } = await this.request<CursorPagedResponse<WhatsAppBusinessAccount>>(
      {
        method: 'GET',
        url: `/${businessId}/client_whatsapp_business_accounts`,
        params: {
          ...params,
          ...(params.business_type
            ? { business_type: JSON.stringify(params.business_type) }
            : {}),
        },
      },
      { operation: 'getClientWabas' }
    );
    return data;
  }

  public async getConnectedClientBusinesses(
    appId?: string,
    params: PaginationParams = {}
  ): Promise<CursorPagedResponse<ConnectedClientBusiness>> {
    const targetAppId = this.getAppId(appId);
    const { data } = await this.request<CursorPagedResponse<ConnectedClientBusiness>>(
      {
        method: 'GET',
        url: `/${targetAppId}/connected_client_businesses`,
        params,
      },
      { operation: 'getConnectedClientBusinesses' }
    );
    return data;
  }

  public async getCreditLines(
    businessId: string
  ): Promise<CursorPagedResponse<ExtendedCreditLine>> {
    const { data } = await this.request<CursorPagedResponse<ExtendedCreditLine>>(
      {
        method: 'GET',
        url: `/${businessId}/extendedcredits`,
      },
      { operation: 'getCreditLines' }
    );
    return data;
  }

  // ==========================================================================
  // Module 3 & 4: Phone Numbers, Registration, Verification & Settings
  // ==========================================================================

  public async listWabaPhoneNumbers(
    params: ListPhoneNumbersParams = {},
    wabaId?: string
  ): Promise<CursorPagedResponse<WhatsAppPhoneNumber>> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<CursorPagedResponse<WhatsAppPhoneNumber>>(
      {
        method: 'GET',
        url: `/${id}/phone_numbers`,
        params,
      },
      { operation: 'listWabaPhoneNumbers' }
    );
    return data;
  }

  public async createWabaPhoneNumber(
    payload: CreatePhoneNumberRequest,
    wabaId?: string
  ): Promise<CreatePhoneNumberResponse> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<CreatePhoneNumberResponse>(
      {
        method: 'POST',
        url: `/${id}/phone_numbers`,
        data: payload,
      },
      { operation: 'createWabaPhoneNumber', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getPhoneNumberById(
    phoneNumberId?: string,
    fields?: string
  ): Promise<WhatsAppPhoneNumber> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<WhatsAppPhoneNumber>(
      {
        method: 'GET',
        url: `/${id}`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getPhoneNumberById' }
    );
    return data;
  }

  public async updatePhoneNumber(
    payload: UpdatePhoneNumberRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}`,
        data: payload,
      },
      { operation: 'updatePhoneNumber', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async registerPhoneNumber(
    payload: RegisterPhoneNumberRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/register`,
        data: payload,
      },
      { operation: 'registerPhoneNumber', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async deregisterPhoneNumber(phoneNumberId?: string): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/deregister`,
        data: {},
      },
      { operation: 'deregisterPhoneNumber', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async requestVerificationCode(
    payload: RequestVerificationCodeRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/request_code`,
        data: payload,
      },
      { operation: 'requestVerificationCode', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async verifyPhoneNumberCode(
    payload: VerifyPhoneNumberCodeRequest,
    phoneNumberId?: string
  ): Promise<VerifyPhoneNumberCodeResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<VerifyPhoneNumberCodeResponse>(
      {
        method: 'POST',
        url: `/${id}/verify_code`,
        data: payload,
      },
      { operation: 'verifyPhoneNumberCode', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getPhoneNumberSettings(
    phoneNumberId?: string,
    includeSipCredentials?: boolean
  ): Promise<PhoneNumberSettingsResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<PhoneNumberSettingsResponse>(
      {
        method: 'GET',
        url: `/${id}/settings`,
        params:
          includeSipCredentials !== undefined
            ? { include_sip_credentials: includeSipCredentials }
            : undefined,
      },
      { operation: 'getPhoneNumberSettings' }
    );
    return data;
  }

  public async updatePhoneNumberSettings(
    payload: UpdatePhoneNumberSettingsRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/settings`,
        data: payload,
      },
      { operation: 'updatePhoneNumberSettings', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  // ==========================================================================
  // Module 5: Business Profile Management
  // ==========================================================================

  public async getBusinessProfile(
    phoneNumberId?: string,
    fields?: string
  ): Promise<WhatsAppBusinessProfileResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<WhatsAppBusinessProfileResponse>(
      {
        method: 'GET',
        url: `/${id}/whatsapp_business_profile`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getBusinessProfile' }
    );
    return data;
  }

  public async updateBusinessProfile(
    payload: UpdateBusinessProfileRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/whatsapp_business_profile`,
        data: payload,
      },
      { operation: 'updateBusinessProfile', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getBusinessProfileById(
    profileId: string,
    fields?: string
  ): Promise<WhatsAppBusinessProfile> {
    const { data } = await this.request<WhatsAppBusinessProfile>(
      {
        method: 'GET',
        url: `/${profileId}`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getBusinessProfileById' }
    );
    return data;
  }

  public async updateBusinessProfileById(
    profileId: string,
    payload: UpdateBusinessProfileRequest
  ): Promise<MetaSuccessResponse> {
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${profileId}`,
        data: payload,
      },
      { operation: 'updateBusinessProfileById', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  // ==========================================================================
  // Module 7: Message Template Management
  // ==========================================================================

  public async getTemplateById(
    templateId: string,
    fields?: string
  ): Promise<WabaTemplate> {
    const { data } = await this.request<WabaTemplate>(
      {
        method: 'GET',
        url: `/${templateId}`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getTemplateById' }
    );
    return data;
  }

  public async createTemplate(
    payload: CreateTemplateRequest,
    wabaId?: string
  ): Promise<CreateTemplateResponse> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<CreateTemplateResponse>(
      {
        method: 'POST',
        url: `/${id}/message_templates`,
        data: payload,
      },
      { operation: 'createTemplate', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async editTemplate(
    templateId: string,
    payload: EditTemplateRequest
  ): Promise<MetaSuccessResponse> {
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${templateId}`,
        data: payload,
      },
      { operation: 'editTemplate', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async deleteTemplate(
    options: { name: string; hsm_id?: string },
    wabaId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'DELETE',
        url: `/${id}/message_templates`,
        params: {
          name: options.name,
          ...(options.hsm_id ? { hsm_id: options.hsm_id } : {}),
        },
      },
      { operation: 'deleteTemplate' }
    );
    return data;
  }

  // ==========================================================================
  // Module 8: Media Management
  // ==========================================================================

  public async uploadMedia(
    fileBuffer: Buffer,
    mimeType: string,
    fileName: string,
    phoneNumberId?: string
  ): Promise<UploadMediaResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const formData = new FormData();
    formData.append('messaging_product', 'whatsapp');
    formData.append('type', mimeType);
    const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
    formData.append('file', blob, fileName);

    const { data } = await this.request<UploadMediaResponse>(
      {
        method: 'POST',
        url: `/${id}/media`,
        data: formData,
        headers: {
          'Content-Type': undefined,
        },
      },
      {
        operation: 'uploadMedia',
        timeoutMs: Math.max(env.META_API_TIMEOUT_MS, 30_000),
        retryIdempotentNetworkErrors: false,
      }
    );
    return data;
  }

  public async retrieveMediaUrl(
    mediaId: string,
    phoneNumberId?: string
  ): Promise<MediaMetadataResponse> {
    const { data } = await this.request<MediaMetadataResponse>(
      {
        method: 'GET',
        url: `/${mediaId}`,
        params: phoneNumberId ? { phone_number_id: phoneNumberId } : undefined,
      },
      { operation: 'retrieveMediaUrl' }
    );
    return data;
  }

  public async downloadMedia(
    mediaId: string,
    phoneNumberId?: string
  ): Promise<DownloadedMediaResult> {
    const metadata = await this.retrieveMediaUrl(mediaId, phoneNumberId);
    if (!metadata.url || !isAllowedMediaUrl(metadata.url)) {
      throw new ValidationError('Meta returned an invalid or untrusted media download URL');
    }

    const { data, headers } = await this.request<ArrayBuffer>(
      {
        method: 'GET',
        url: metadata.url,
        responseType: 'arraybuffer',
      },
      {
        operation: 'downloadMedia',
        timeoutMs: Math.max(env.META_API_TIMEOUT_MS, 30_000),
      }
    );

    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const headerContentType =
      typeof headers['content-type'] === 'string'
        ? headers['content-type']
        : undefined;
    const headerContentLength =
      typeof headers['content-length'] === 'string'
        ? Number(headers['content-length'])
        : undefined;

    return {
      buffer,
      contentType: headerContentType || metadata.mime_type || 'application/octet-stream',
      contentLength: Number.isFinite(headerContentLength)
        ? headerContentLength
        : buffer.length,
      metadata,
    };
  }

  public async deleteMedia(
    mediaId: string,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'DELETE',
        url: `/${mediaId}`,
        params: phoneNumberId ? { phone_number_id: phoneNumberId } : undefined,
      },
      { operation: 'deleteMedia' }
    );
    return data;
  }

  // ==========================================================================
  // Module 9: Webhook Subscriptions
  // ==========================================================================

  public async listSubscribedApps(
    wabaId?: string,
    fields?: string
  ): Promise<CursorPagedResponse<SubscribedApp>> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<CursorPagedResponse<SubscribedApp>>(
      {
        method: 'GET',
        url: `/${id}/subscribed_apps`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'listSubscribedApps' }
    );
    return data;
  }

  public async subscribeToWabaWebhooks(
    payload: SubscribeWabaWebhookRequest = {},
    wabaId?: string
  ): Promise<WabaSubscriptionMutationResponse> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<WabaSubscriptionMutationResponse>(
      {
        method: 'POST',
        url: `/${id}/subscribed_apps`,
        data: payload,
      },
      { operation: 'subscribeToWabaWebhooks', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async unsubscribeFromWabaWebhooks(
    wabaId?: string
  ): Promise<WabaSubscriptionMutationResponse> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<WabaSubscriptionMutationResponse>(
      {
        method: 'DELETE',
        url: `/${id}/subscribed_apps`,
      },
      { operation: 'unsubscribeFromWabaWebhooks' }
    );
    return data;
  }

  // ==========================================================================
  // Module 10: QR Code Management
  // ==========================================================================

  public async listQrCodes(
    params: ListQrCodesParams = {},
    phoneNumberId?: string
  ): Promise<CursorPagedResponse<QrCodeDetails>> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<CursorPagedResponse<QrCodeDetails>>(
      {
        method: 'GET',
        url: `/${id}/message_qrdls`,
        params,
      },
      { operation: 'listQrCodes' }
    );
    return data;
  }

  public async createOrUpdateQrCode(
    payload: CreateQrCodeRequest | UpdateQrCodeRequest,
    phoneNumberId?: string
  ): Promise<QrCodeDetails> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<QrCodeDetails>(
      {
        method: 'POST',
        url: `/${id}/message_qrdls`,
        data: payload,
      },
      { operation: 'createOrUpdateQrCode', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getQrCode(
    codeId: string,
    fields?: string,
    phoneNumberId?: string
  ): Promise<QrCodeDetails | { data: QrCodeDetails[] }> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<QrCodeDetails | { data: QrCodeDetails[] }>(
      {
        method: 'GET',
        url: `/${id}/message_qrdls/${codeId}`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getQrCode' }
    );
    return data;
  }

  public async deleteQrCode(
    codeId: string,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'DELETE',
        url: `/${id}/message_qrdls/${codeId}`,
      },
      { operation: 'deleteQrCode' }
    );
    return data;
  }

  // ==========================================================================
  // Module 11: Calling APIs
  // ==========================================================================

  public async checkCallPermissions(
    userWaId: string,
    phoneNumberId?: string
  ): Promise<CallPermissionResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<CallPermissionResponse>(
      {
        method: 'GET',
        url: `/${id}/call_permissions`,
        params: { user_wa_id: normalizePhoneNumber(userWaId) },
      },
      { operation: 'checkCallPermissions' }
    );
    return data;
  }

  public async manageCall(
    payload: ManageCallRequest,
    phoneNumberId?: string
  ): Promise<ManageCallResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const body =
      payload.action === 'terminate'
        ? payload
        : { ...payload, to: normalizePhoneNumber(payload.to) };
    const { data } = await this.request<ManageCallResponse>(
      {
        method: 'POST',
        url: `/${id}/calls`,
        data: body,
      },
      { operation: 'manageCall', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  // ==========================================================================
  // Module 12: Blocked User Management
  // ==========================================================================

  public async getBlockedUsers(
    params: PaginationParams = {},
    phoneNumberId?: string
  ): Promise<CursorPagedResponse<BlockedUser>> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<CursorPagedResponse<BlockedUser>>(
      {
        method: 'GET',
        url: `/${id}/block_users`,
        params,
      },
      { operation: 'getBlockedUsers' }
    );
    return data;
  }

  public async blockUsers(
    payload: BlockUsersRequest,
    phoneNumberId?: string
  ): Promise<BlockUsersMutationResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<BlockUsersMutationResponse>(
      {
        method: 'POST',
        url: `/${id}/block_users`,
        data: payload,
      },
      { operation: 'blockUsers', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async unblockUsers(
    payload: BlockUsersRequest,
    phoneNumberId?: string
  ): Promise<BlockUsersMutationResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<BlockUsersMutationResponse>(
      {
        method: 'DELETE',
        url: `/${id}/block_users`,
        data: payload,
      },
      { operation: 'unblockUsers', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  // ==========================================================================
  // Module 13: WABA Users & Permissions
  // ==========================================================================

  public async getAssignedWabasForUser(
    userId: string,
    params: PaginationParams = {}
  ): Promise<CursorPagedResponse<AssignedWhatsAppBusinessAccount>> {
    const { data } = await this.request<CursorPagedResponse<AssignedWhatsAppBusinessAccount>>(
      {
        method: 'GET',
        url: `/${userId}/assigned_whatsapp_business_accounts`,
        params,
      },
      { operation: 'getAssignedWabasForUser' }
    );
    return data;
  }

  public async listAssignedUsers(
    businessId: string,
    params: PaginationParams = {},
    wabaId?: string
  ): Promise<CursorPagedResponse<AssignedUser>> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<CursorPagedResponse<AssignedUser>>(
      {
        method: 'GET',
        url: `/${id}/assigned_users`,
        params: {
          business: businessId,
          ...params,
        },
      },
      { operation: 'listAssignedUsers' }
    );
    return data;
  }

  public async addAssignedUser(
    payload: AddAssignedUserRequest,
    wabaId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getWabaId(wabaId);
    const formBody = new URLSearchParams();
    formBody.set('user', payload.user);
    formBody.set('tasks', JSON.stringify(payload.tasks));

    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/assigned_users`,
        data: formBody.toString(),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      },
      { operation: 'addAssignedUser', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async removeAssignedUser(
    payload: RemoveAssignedUserRequest,
    wabaId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getWabaId(wabaId);
    const formBody = new URLSearchParams();
    formBody.set('user', payload.user);

    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'DELETE',
        url: `/${id}/assigned_users`,
        data: formBody.toString(),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      },
      { operation: 'removeAssignedUser', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  // ==========================================================================
  // Module 15: Flows, Encryption, Commerce, Compliance, Automation, OBA, History
  // ==========================================================================

  public async listFlows(
    params: PaginationParams = {},
    wabaId?: string
  ): Promise<CursorPagedResponse<WhatsAppFlow>> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<CursorPagedResponse<WhatsAppFlow>>(
      {
        method: 'GET',
        url: `/${id}/flows`,
        params,
      },
      { operation: 'listFlows' }
    );
    return data;
  }

  public async createFlow(
    payload: CreateFlowRequest,
    wabaId?: string
  ): Promise<{ id: string; success?: boolean; validation_errors?: unknown[] }> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<{
      id: string;
      success?: boolean;
      validation_errors?: unknown[];
    }>(
      {
        method: 'POST',
        url: `/${id}/flows`,
        data: payload,
      },
      { operation: 'createFlow', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async migrateFlows(
    payload: MigrateFlowsRequest,
    wabaId?: string
  ): Promise<MigrateFlowsResponse> {
    const id = this.getWabaId(wabaId);
    const { data } = await this.request<MigrateFlowsResponse>(
      {
        method: 'POST',
        url: `/${id}/migrate_flows`,
        data: payload,
      },
      { operation: 'migrateFlows', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getFlow(
    flowId: string,
    options?: { fields?: string; date_format?: string }
  ): Promise<WhatsAppFlow> {
    const { data } = await this.request<WhatsAppFlow>(
      {
        method: 'GET',
        url: `/${flowId}`,
        params: options,
      },
      { operation: 'getFlow' }
    );
    return data;
  }

  public async updateFlowMetadata(
    flowId: string,
    payload: UpdateFlowMetadataRequest
  ): Promise<MetaSuccessResponse> {
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${flowId}`,
        data: payload,
      },
      { operation: 'updateFlowMetadata', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async deleteFlow(flowId: string): Promise<MetaSuccessResponse> {
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'DELETE',
        url: `/${flowId}`,
      },
      { operation: 'deleteFlow' }
    );
    return data;
  }

  public async listFlowAssets(flowId: string): Promise<CursorPagedResponse<FlowAsset>> {
    const { data } = await this.request<CursorPagedResponse<FlowAsset>>(
      {
        method: 'GET',
        url: `/${flowId}/assets`,
      },
      { operation: 'listFlowAssets' }
    );
    return data;
  }

  public async updateFlowJson(
    flowId: string,
    flowJson: string | Record<string, unknown>,
    name = 'flow.json'
  ): Promise<UpdateFlowJsonResponse> {
    const jsonString = typeof flowJson === 'string' ? flowJson : JSON.stringify(flowJson);
    const formData = new FormData();
    formData.append('name', name);
    formData.append('asset_type', 'FLOW_JSON');
    formData.append('file', new Blob([jsonString], { type: 'application/json' }), name);

    const { data } = await this.request<UpdateFlowJsonResponse>(
      {
        method: 'POST',
        url: `/${flowId}/assets`,
        data: formData,
        headers: {
          'Content-Type': undefined,
        },
      },
      { operation: 'updateFlowJson', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async publishFlow(flowId: string): Promise<MetaSuccessResponse> {
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${flowId}/publish`,
        data: {},
      },
      { operation: 'publishFlow', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async deprecateFlow(flowId: string): Promise<MetaSuccessResponse> {
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${flowId}/deprecate`,
        data: {},
      },
      { operation: 'deprecateFlow', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getBusinessEncryptionPublicKey(
    phoneNumberId?: string,
    fields?: string
  ): Promise<CursorPagedResponse<BusinessEncryptionInfo>> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<CursorPagedResponse<BusinessEncryptionInfo>>(
      {
        method: 'GET',
        url: `/${id}/whatsapp_business_encryption`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getBusinessEncryptionPublicKey' }
    );
    return data;
  }

  public async setBusinessEncryptionPublicKey(
    businessPublicKey: string,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const formBody = new URLSearchParams();
    formBody.set('business_public_key', businessPublicKey);

    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/whatsapp_business_encryption`,
        data: formBody.toString(),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      },
      { operation: 'setBusinessEncryptionPublicKey', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getCommerceSettings(
    phoneNumberId?: string
  ): Promise<CursorPagedResponse<CommerceSettingsItem>> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<CursorPagedResponse<CommerceSettingsItem>>(
      {
        method: 'GET',
        url: `/${id}/whatsapp_commerce_settings`,
      },
      { operation: 'getCommerceSettings' }
    );
    return data;
  }

  public async updateCommerceSettings(
    payload: UpdateCommerceSettingsRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/whatsapp_commerce_settings`,
        params: payload,
      },
      { operation: 'updateCommerceSettings', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getBusinessComplianceInfo(
    phoneNumberId?: string,
    fields?: string
  ): Promise<CursorPagedResponse<BusinessComplianceInfo>> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<CursorPagedResponse<BusinessComplianceInfo>>(
      {
        method: 'GET',
        url: `/${id}/business_compliance_info`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getBusinessComplianceInfo' }
    );
    return data;
  }

  public async updateBusinessComplianceInfo(
    payload: UpdateBusinessComplianceRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/business_compliance_info`,
        data: payload,
      },
      { operation: 'updateBusinessComplianceInfo', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getConversationalAutomation(
    phoneNumberId?: string
  ): Promise<ConversationalAutomationSettings> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<PhoneNumberConversationalAutomationResponse>(
      {
        method: 'GET',
        url: `/${id}`,
        params: {
          fields: 'conversational_automation',
        },
      },
      { operation: 'getConversationalAutomation' }
    );
    return data.conversational_automation ?? {};
  }

  public async configureConversationalAutomation(
    payload: ConversationalAutomationRequest,
    phoneNumberId?: string
  ): Promise<MetaSuccessResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<MetaSuccessResponse>(
      {
        method: 'POST',
        url: `/${id}/conversational_automation`,
        data: payload,
      },
      { operation: 'configureConversationalAutomation', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getBotDetails(
    botId: string,
    fields?: string
  ): Promise<WhatsAppBusinessBot> {
    const { data } = await this.request<WhatsAppBusinessBot>(
      {
        method: 'GET',
        url: `/${botId}`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getBotDetails' }
    );
    return data;
  }

  public async getOfficialBusinessAccountStatus(
    phoneNumberId?: string,
    fields?: string
  ): Promise<OfficialBusinessAccountStatus> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<OfficialBusinessAccountStatus>(
      {
        method: 'GET',
        url: `/${id}/official_business_account`,
        params: fields ? { fields } : undefined,
      },
      { operation: 'getOfficialBusinessAccountStatus' }
    );
    return data;
  }

  public async updateOfficialBusinessAccountStatus(
    payload: UpdateOfficialBusinessAccountRequest,
    phoneNumberId?: string
  ): Promise<OfficialBusinessAccountUpdateResponse> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<OfficialBusinessAccountUpdateResponse>(
      {
        method: 'POST',
        url: `/${id}/official_business_account`,
        data: payload,
      },
      { operation: 'updateOfficialBusinessAccountStatus', retryIdempotentNetworkErrors: false }
    );
    return data;
  }

  public async getMessageHistory(
    params: PaginationParams & { message_id?: string } = {},
    phoneNumberId?: string
  ): Promise<CursorPagedResponse<MessageHistoryEntry>> {
    const id = this.getPhoneNumberId(phoneNumberId);
    const { data } = await this.request<CursorPagedResponse<MessageHistoryEntry>>(
      {
        method: 'GET',
        url: `/${id}/message_history`,
        params,
      },
      { operation: 'getMessageHistory' }
    );
    return data;
  }

  public async getMessageHistoryEvents(
    messageHistoryId: string,
    params: PaginationParams & { status_filter?: string } = {}
  ): Promise<CursorPagedResponse<MessageDeliveryStatusEvent>> {
    const { data } = await this.request<CursorPagedResponse<MessageDeliveryStatusEvent>>(
      {
        method: 'GET',
        url: `/${messageHistoryId}/events`,
        params,
      },
      { operation: 'getMessageHistoryEvents' }
    );
    return data;
  }
}

export const metaGraphApi = new MetaGraphApiService();
