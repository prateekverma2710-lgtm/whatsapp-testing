import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { MetaGraphApiService } from '../src/services/metaGraphApi';
import { MetaApiError } from '../src/utils/errors';

describe('MetaGraphApiService', () => {
  beforeEach(() => {
    env.META_ACCESS_TOKEN = 'test-token';
    env.META_PHONE_NUMBER_ID = '111222333';
    env.META_WABA_ID = '444555666';
    env.META_GRAPH_API_VERSION = 'v22.0';
  });

  it('sends text message with proper Graph API payload and auth header', async () => {
    const post = vi.fn().mockResolvedValue({
      data: {
        messaging_product: 'whatsapp',
        messages: [{ id: 'wamid.1' }],
      },
    });
    const service = new MetaGraphApiService({ post } as unknown as ReturnType<typeof axios.create>);

    const result = await service.sendTextMessage('+91 98765-43210', 'Hello!');

    expect(result.messages?.[0]?.id).toBe('wamid.1');
    expect(post).toHaveBeenCalledWith(
      '/111222333/messages',
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '919876543210',
        type: 'text',
        text: { preview_url: false, body: 'Hello!' },
      },
      { headers: { Authorization: 'Bearer test-token' } }
    );
  });

  it('maps Meta rate-limit error codes to MetaApiError with HTTP 429', async () => {
    const axiosError = new axios.AxiosError('Too many requests');
    axiosError.response = {
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      config: {} as never,
      data: {
        error: {
          message: 'Spam rate limit hit',
          type: 'OAuthException',
          code: 130429,
          fbtrace_id: 'trace_abc',
        },
      },
    };

    const post = vi.fn().mockRejectedValue(axiosError);
    const service = new MetaGraphApiService({ post } as unknown as ReturnType<typeof axios.create>);

    await expect(service.sendTextMessage('919876543210', 'Hi')).rejects.toMatchObject({
      name: 'MetaApiError',
      statusCode: 429,
      code: 'META_RATE_LIMIT',
      metaErrorCode: 130429,
      fbtraceId: 'trace_abc',
    });
  });

  it('fetches WABA templates', async () => {
    const get = vi.fn().mockResolvedValue({
      data: {
        data: [
          {
            id: 'tpl_1',
            name: 'hello_world',
            language: 'en_US',
            category: 'UTILITY',
            status: 'APPROVED',
          },
        ],
      },
    });
    const service = new MetaGraphApiService({ get } as unknown as ReturnType<typeof axios.create>);

    const templates = await service.fetchTemplates();
    expect(templates).toHaveLength(1);
    expect(templates[0]?.status).toBe('APPROVED');
    expect(get).toHaveBeenCalledWith(
      '/444555666/message_templates',
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-token' },
      })
    );
  });
});
