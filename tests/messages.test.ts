import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { metaGraphApi } from '../src/services/metaGraphApi';
import { redisService } from '../src/services/redis';

describe('Messages API (/api/v1/messages)', () => {
  beforeEach(() => {
    env.ADMIN_API_KEY = 'super-secret-admin-key';
    env.ALLOWED_TEST_NUMBERS = '919876543210';
  });

  it('rejects unauthenticated requests with 401', async () => {
    const app = createApp();
    const res = await request(app).post('/api/v1/messages/send').send({
      to: '919876543210',
      type: 'text',
      text: 'Hello',
    });

    expect(res.status).toBe(401);
  });

  it('authenticates using META_ACCESS_TOKEN even when ADMIN_API_KEY is empty', async () => {
    env.ADMIN_API_KEY = '';
    env.META_ACCESS_TOKEN = 'meta-system-user-token';
    vi.spyOn(metaGraphApi, 'sendTextMessage').mockResolvedValue({
      messaging_product: 'whatsapp',
      messages: [{ id: 'wamid.meta_auth' }],
    });
    vi.spyOn(redisService, 'recordMessage').mockResolvedValue({
      phone: '919876543210',
      lastDirection: 'outbound',
      lastMessageType: 'text',
      lastMessagePreview: 'Hi',
      lastMessageAt: new Date().toISOString(),
      sessionExpiresAt: new Date().toISOString(),
      messageCount: 1,
      recentMessages: [],
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/messages/send')
      .set('Authorization', 'Bearer meta-system-user-token')
      .send({
        to: '919876543210',
        type: 'text',
        text: 'Hi',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.messageId).toBe('wamid.meta_auth');
  });

  it('rejects recipients outside ALLOWED_TEST_NUMBERS with 403', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/v1/messages/send')
      .set('Authorization', 'Bearer super-secret-admin-key')
      .send({
        to: '911111111111',
        type: 'text',
        text: 'Hello',
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('sends a text message via Meta Graph API and records it in Redis', async () => {
    const sendSpy = vi
      .spyOn(metaGraphApi, 'sendTextMessage')
      .mockResolvedValue({
        messaging_product: 'whatsapp',
        contacts: [{ input: '919876543210', wa_id: '919876543210' }],
        messages: [{ id: 'wamid.text123' }],
      });
    vi.spyOn(redisService, 'recordMessage').mockResolvedValue({
      phone: '919876543210',
      lastDirection: 'outbound',
      lastMessageType: 'text',
      lastMessagePreview: 'Hello from test',
      lastMessageAt: new Date().toISOString(),
      sessionExpiresAt: new Date().toISOString(),
      messageCount: 1,
      recentMessages: [],
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/messages/send')
      .set('x-api-key', 'super-secret-admin-key')
      .send({
        to: '+91 98765 43210',
        type: 'text',
        text: 'Hello from test',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.messageId).toBe('wamid.text123');
    expect(sendSpy).toHaveBeenCalledWith('919876543210', 'Hello from test', {
      previewUrl: undefined,
    });
  });

  it('sends an interactive button message', async () => {
    const btnSpy = vi
      .spyOn(metaGraphApi, 'sendInteractiveButtons')
      .mockResolvedValue({
        messaging_product: 'whatsapp',
        messages: [{ id: 'wamid.btn123' }],
      });
    vi.spyOn(redisService, 'recordMessage').mockResolvedValue({
      phone: '919876543210',
      lastDirection: 'outbound',
      lastMessageType: 'interactive:button',
      lastMessagePreview: '',
      lastMessageAt: new Date().toISOString(),
      sessionExpiresAt: new Date().toISOString(),
      messageCount: 1,
      recentMessages: [],
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/messages/send')
      .set('Authorization', 'Bearer super-secret-admin-key')
      .send({
        to: '919876543210',
        type: 'interactive',
        interactive: {
          type: 'button',
          bodyText: 'Confirm action?',
          buttons: [
            { id: 'yes', title: 'Yes' },
            { id: 'no', title: 'No' },
          ],
        },
      });

    expect(res.status).toBe(200);
    expect(btnSpy).toHaveBeenCalledOnce();
  });

  it('previews template payload without calling Meta when previewOnly=true', async () => {
    const sendTplSpy = vi.spyOn(metaGraphApi, 'sendTemplateMessage');

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/messages/send-template')
      .set('Authorization', 'Bearer super-secret-admin-key')
      .send({
        to: '919876543210',
        templateName: 'hello_world',
        languageCode: 'en_US',
        bodyVariables: ['Prateek', 'Order #42'],
        previewOnly: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.previewOnly).toBe(true);
    expect(res.body.data.payload).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '919876543210',
      type: 'template',
      template: {
        name: 'hello_world',
        language: { code: 'en_US' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Prateek' },
              { type: 'text', text: 'Order #42' },
            ],
          },
        ],
      },
    });
    expect(sendTplSpy).not.toHaveBeenCalled();
  });

  it('blocks sending unapproved templates when verifyApproved=true', async () => {
    vi.spyOn(redisService, 'getCachedTemplates').mockResolvedValue([
      {
        id: 'tpl_1',
        name: 'pending_promo',
        language: 'en_US',
        category: 'MARKETING',
        status: 'PENDING',
      },
    ]);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/messages/send-template')
      .set('Authorization', 'Bearer super-secret-admin-key')
      .send({
        to: '919876543210',
        templateName: 'pending_promo',
        languageCode: 'en_US',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('sends an approved template message', async () => {
    vi.spyOn(redisService, 'getCachedTemplates').mockResolvedValue([
      {
        id: 'tpl_2',
        name: 'hello_world',
        language: 'en_US',
        category: 'UTILITY',
        status: 'APPROVED',
      },
    ]);
    const sendTplSpy = vi
      .spyOn(metaGraphApi, 'sendTemplateMessage')
      .mockResolvedValue({
        messaging_product: 'whatsapp',
        messages: [{ id: 'wamid.tpl123' }],
      });
    vi.spyOn(redisService, 'recordMessage').mockResolvedValue({
      phone: '919876543210',
      lastDirection: 'outbound',
      lastMessageType: 'template',
      lastMessagePreview: '',
      lastMessageAt: new Date().toISOString(),
      sessionExpiresAt: new Date().toISOString(),
      messageCount: 1,
      recentMessages: [],
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/messages/send-template')
      .set('Authorization', 'Bearer super-secret-admin-key')
      .send({
        to: '919876543210',
        templateName: 'hello_world',
        languageCode: 'en_US',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.messageId).toBe('wamid.tpl123');
    expect(sendTplSpy).toHaveBeenCalledWith(
      '919876543210',
      'hello_world',
      'en_US',
      undefined
    );
  });
});
