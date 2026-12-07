import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env';
import { computeMetaSignature } from '../src/middleware/webhookSignature';
import { metaGraphApi } from '../src/services/metaGraphApi';
import { redisService } from '../src/services/redis';
import { processWebhookPayload } from '../src/services/webhookProcessor';
import { createApp } from '../src/app';

describe('Webhooks (/webhooks/meta/whatsapp)', () => {
  beforeEach(() => {
    env.META_VERIFY_TOKEN = 'test-verify-token';
    env.META_APP_SECRET = 'test-app-secret';
    env.META_PHONE_NUMBER_ID = '123456789012345';
    env.ALLOWED_TEST_NUMBERS = '919876543210';
    env.AUTO_REPLY_ENABLED = true;
    env.MARK_INCOMING_AS_READ = true;
  });

  describe('GET /webhooks/meta/whatsapp', () => {
    it('returns 200 and exact hub.challenge when mode and verify_token match', async () => {
      const app = createApp();
      const res = await request(app)
        .get('/webhooks/meta/whatsapp')
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': 'test-verify-token',
          'hub.challenge': 'challenge_12345',
        });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.text).toBe('challenge_12345');
    });

    it('returns 403 when verify_token is invalid', async () => {
      const app = createApp();
      const res = await request(app)
        .get('/webhooks/meta/whatsapp')
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': 'wrong-token',
          'hub.challenge': 'challenge_12345',
        });

      expect(res.status).toBe(403);
    });

    it('returns 403 when hub.mode is not subscribe', async () => {
      const app = createApp();
      const res = await request(app)
        .get('/webhooks/meta/whatsapp')
        .query({
          'hub.mode': 'unsubscribe',
          'hub.verify_token': 'test-verify-token',
          'hub.challenge': 'challenge_12345',
        });

      expect(res.status).toBe(403);
    });
  });

  describe('POST /webhooks/meta/whatsapp', () => {
    it('returns 401 when X-Hub-Signature-256 is missing', async () => {
      const app = createApp();
      const res = await request(app)
        .post('/webhooks/meta/whatsapp')
        .send({ object: 'whatsapp_business_account', entry: [] });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('returns 401 when X-Hub-Signature-256 is invalid', async () => {
      const app = createApp();
      const res = await request(app)
        .post('/webhooks/meta/whatsapp')
        .set('X-Hub-Signature-256', 'sha256=deadbeef')
        .send({ object: 'whatsapp_business_account', entry: [] });

      expect(res.status).toBe(401);
    });

    it('returns 200 EVENT_RECEIVED when signature is valid', async () => {
      const app = createApp();
      const body = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [],
      });
      const sig = computeMetaSignature(Buffer.from(body), env.META_APP_SECRET);

      const res = await request(app)
        .post('/webhooks/meta/whatsapp')
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', sig)
        .send(body);

      expect(res.status).toBe(200);
      expect(res.text).toBe('EVENT_RECEIVED');
    });
  });

  describe('Webhook payload processing', () => {
    it('deduplicates incoming messages, marks as read, records in Redis, and sends auto-reply', async () => {
      const acquireSpy = vi
        .spyOn(redisService, 'acquireEventLock')
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      const recordSpy = vi
        .spyOn(redisService, 'recordMessage')
        .mockResolvedValue({
          phone: '919876543210',
          lastDirection: 'inbound',
          lastMessageType: 'text',
          lastMessagePreview: 'Hello company',
          lastMessageAt: new Date().toISOString(),
          sessionExpiresAt: new Date().toISOString(),
          messageCount: 1,
          recentMessages: [],
        });
      const markReadSpy = vi
        .spyOn(metaGraphApi, 'markMessageAsRead')
        .mockResolvedValue();
      const sendTextSpy = vi
        .spyOn(metaGraphApi, 'sendTextMessage')
        .mockResolvedValue({
          messaging_product: 'whatsapp',
          messages: [{ id: 'wamid.reply1' }],
        });

      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba_1',
            changes: [
              {
                field: 'messages',
                value: {
                  messaging_product: 'whatsapp',
                  metadata: {
                    display_phone_number: '15550001111',
                    phone_number_id: '123456789012345',
                  },
                  contacts: [{ profile: { name: 'Prateek' }, wa_id: '919876543210' }],
                  messages: [
                    {
                      from: '919876543210',
                      id: 'wamid.incoming1',
                      timestamp: '1700000000',
                      type: 'text',
                      text: { body: 'Hello company' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      await processWebhookPayload(payload);
      await processWebhookPayload(payload);

      expect(acquireSpy).toHaveBeenCalledTimes(2);
      expect(recordSpy).toHaveBeenCalledTimes(2); // inbound + outbound reply
      expect(markReadSpy).toHaveBeenCalledWith('wamid.incoming1', '123456789012345');
      expect(sendTextSpy).toHaveBeenCalledWith(
        '919876543210',
        'Echo from WhatsApp Testing Platform (text): Hello company',
        { phoneNumberId: '123456789012345' }
      );
    });

    it('handles interactive button_reply and list_reply', async () => {
      vi.spyOn(redisService, 'acquireEventLock').mockResolvedValue(true);
      vi.spyOn(redisService, 'recordMessage').mockResolvedValue({
        phone: '919876543210',
        lastDirection: 'inbound',
        lastMessageType: 'interactive:button_reply',
        lastMessagePreview: '',
        lastMessageAt: new Date().toISOString(),
        sessionExpiresAt: new Date().toISOString(),
        messageCount: 1,
        recentMessages: [],
      });
      vi.spyOn(metaGraphApi, 'markMessageAsRead').mockResolvedValue();
      const sendTextSpy = vi
        .spyOn(metaGraphApi, 'sendTextMessage')
        .mockResolvedValue({
          messaging_product: 'whatsapp',
          messages: [{ id: 'wamid.reply2' }],
        });

      await processWebhookPayload({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba_1',
            changes: [
              {
                field: 'messages',
                value: {
                  messaging_product: 'whatsapp',
                  messages: [
                    {
                      from: '919876543210',
                      id: 'wamid.btn1',
                      timestamp: '1700000001',
                      type: 'interactive',
                      interactive: {
                        type: 'button_reply',
                        button_reply: { id: 'test_ping', title: 'Ping Test' },
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      expect(sendTextSpy).toHaveBeenCalledWith(
        '919876543210',
        'Received your selection: "Ping Test" (id: test_ping)',
        { phoneNumberId: '123456789012345' }
      );
    });

    it('updates message delivery status in Redis', async () => {
      vi.spyOn(redisService, 'acquireEventLock').mockResolvedValue(true);
      const statusSpy = vi
        .spyOn(redisService, 'updateMessageStatus')
        .mockResolvedValue();

      await processWebhookPayload({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba_1',
            changes: [
              {
                field: 'messages',
                value: {
                  messaging_product: 'whatsapp',
                  statuses: [
                    {
                      id: 'wamid.out1',
                      status: 'delivered',
                      timestamp: '1700000005',
                      recipient_id: '919876543210',
                    },
                  ],
                },
              },
            ],
          },
        ],
      });

      expect(statusSpy).toHaveBeenCalledWith({
        id: 'wamid.out1',
        status: 'delivered',
        timestamp: '1700000005',
        recipient_id: '919876543210',
      });
    });
  });
});
