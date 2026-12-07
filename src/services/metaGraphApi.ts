import axios, { AxiosError, AxiosInstance } from 'axios';
import { env, normalizePhoneNumber } from '../config/env';
import type {
  InteractiveListSection,
  MetaApiErrorDetail,
  OutgoingMessagePayload,
  SendMessageResponse,
  TemplateComponentPayload,
  WabaTemplate,
} from '../types/whatsapp';
import { AppError, MetaApiError } from '../utils/errors';
import { logger } from '../utils/logger';

const META_RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80007, 130429, 131048, 131056]);

export interface MetaPhoneHealthInfo {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
}

export class MetaGraphApiService {
  private readonly client: AxiosInstance;

  constructor(client?: AxiosInstance) {
    this.client =
      client ??
      axios.create({
        baseURL: `https://graph.facebook.com/${env.META_GRAPH_API_VERSION}`,
        timeout: 15_000,
        headers: {
          'Content-Type': 'application/json',
        },
      });
  }

  private getAccessToken(): string {
    if (!env.META_ACCESS_TOKEN) {
      throw new AppError(
        'META_ACCESS_TOKEN is not configured',
        503,
        'META_CONFIG_MISSING'
      );
    }
    return env.META_ACCESS_TOKEN;
  }

  private getPhoneNumberId(override?: string): string {
    const id = override || env.META_PHONE_NUMBER_ID;
    if (!id) {
      throw new AppError(
        'META_PHONE_NUMBER_ID is not configured',
        503,
        'META_CONFIG_MISSING'
      );
    }
    return id;
  }

  private getWabaId(): string {
    if (!env.META_WABA_ID) {
      throw new AppError(
        'META_WABA_ID is not configured',
        503,
        'META_CONFIG_MISSING'
      );
    }
    return env.META_WABA_ID;
  }

  private handleAxiosError(error: unknown, operation: string): never {
    if (axios.isAxiosError(error)) {
      const axiosErr = error as AxiosError<{ error?: MetaApiErrorDetail }>;
      const httpStatus = axiosErr.response?.status;
      const metaErr = axiosErr.response?.data?.error;

      const isRateLimit =
        httpStatus === 429 ||
        (metaErr?.code !== undefined && META_RATE_LIMIT_CODES.has(metaErr.code));

      const statusCode = isRateLimit
        ? 429
        : httpStatus && httpStatus >= 400 && httpStatus < 500
          ? httpStatus
          : 502;

      const message =
        metaErr?.message ||
        axiosErr.message ||
        `Meta Graph API ${operation} failed`;

      logger.error(
        {
          operation,
          httpStatus,
          metaErrorCode: metaErr?.code,
          metaErrorSubcode: metaErr?.error_subcode,
          fbtraceId: metaErr?.fbtrace_id,
          isRateLimit,
        },
        'Meta Graph API request failed'
      );

      throw new MetaApiError(message, statusCode, {
        metaErrorCode: metaErr?.code,
        metaErrorSubcode: metaErr?.error_subcode,
        fbtraceId: metaErr?.fbtrace_id,
        type: metaErr?.type,
        errorData: metaErr?.error_data,
      });
    }

    throw error;
  }

  private async postMessage(
    payload: Record<string, unknown>,
    phoneNumberId?: string
  ): Promise<SendMessageResponse> {
    const token = this.getAccessToken();
    const senderId = this.getPhoneNumberId(phoneNumberId);

    try {
      const response = await this.client.post<SendMessageResponse>(
        `/${senderId}/messages`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      logger.info(
        {
          phoneNumberId: senderId,
          messageId: response.data.messages?.[0]?.id,
          type: payload.type ?? payload.status,
        },
        'Meta Graph API message request succeeded'
      );

      return response.data;
    } catch (error) {
      this.handleAxiosError(error, 'postMessage');
    }
  }

  public async sendRawPayload(
    payload: OutgoingMessagePayload,
    phoneNumberId?: string
  ): Promise<SendMessageResponse> {
    return this.postMessage(payload as unknown as Record<string, unknown>, phoneNumberId);
  }

  public async sendTextMessage(
    to: string,
    body: string,
    options?: { previewUrl?: boolean; phoneNumberId?: string }
  ): Promise<SendMessageResponse> {
    const payload: OutgoingMessagePayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizePhoneNumber(to),
      type: 'text',
      text: {
        preview_url: options?.previewUrl ?? false,
        body,
      },
    };
    return this.sendRawPayload(payload, options?.phoneNumberId);
  }

  public async sendInteractiveButtons(
    to: string,
    bodyText: string,
    buttons: Array<{ id: string; title: string }>,
    options?: { headerText?: string; footerText?: string; phoneNumberId?: string }
  ): Promise<SendMessageResponse> {
    const payload: OutgoingMessagePayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizePhoneNumber(to),
      type: 'interactive',
      interactive: {
        type: 'button',
        ...(options?.headerText
          ? { header: { type: 'text', text: options.headerText } }
          : {}),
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

  public async markMessageAsRead(
    messageId: string,
    phoneNumberId?: string
  ): Promise<void> {
    await this.postMessage(
      {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
      },
      phoneNumberId
    );
  }

  public async fetchTemplates(options?: {
    limit?: number;
    status?: string;
    name?: string;
  }): Promise<WabaTemplate[]> {
    const token = this.getAccessToken();
    const wabaId = this.getWabaId();

    try {
      const response = await this.client.get<{
        data: WabaTemplate[];
        paging?: { cursors?: { after?: string }; next?: string };
      }>(`/${wabaId}/message_templates`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        params: {
          fields: 'id,name,language,category,status,components,rejected_reason',
          limit: options?.limit ?? 100,
          ...(options?.status ? { status: options.status } : {}),
          ...(options?.name ? { name: options.name } : {}),
        },
      });

      return response.data.data ?? [];
    } catch (error) {
      this.handleAxiosError(error, 'fetchTemplates');
    }
  }

  public async checkHealth(): Promise<MetaPhoneHealthInfo> {
    const token = this.getAccessToken();
    const phoneNumberId = this.getPhoneNumberId();

    try {
      const response = await this.client.get<MetaPhoneHealthInfo>(
        `/${phoneNumberId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          params: {
            fields: 'id,display_phone_number,verified_name,quality_rating',
          },
        }
      );
      return response.data;
    } catch (error) {
      this.handleAxiosError(error, 'checkHealth');
    }
  }
}

export const metaGraphApi = new MetaGraphApiService();
