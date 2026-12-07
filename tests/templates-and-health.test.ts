import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { metaGraphApi } from '../src/services/metaGraphApi';
import { redisService } from '../src/services/redis';
import { MetaApiError } from '../src/utils/errors';

describe('Health, Templates & Conversations APIs', () => {
  beforeEach(() => {
    env.ADMIN_API_KEY = 'super-secret-admin-key';
  });

  describe('Health endpoints', () => {
    it('GET /api/v1/health returns 200', async () => {
      const app = createApp();
      const res = await request(app).get('/api/v1/health');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ok');
    });

    it('GET /api/v1/health/redis returns 200 when connected and 503 when disconnected', async () => {
      const pingSpy = vi
        .spyOn(redisService, 'ping')
        .mockResolvedValueOnce({ connected: true, latencyMs: 3 })
        .mockResolvedValueOnce({ connected: false, error: 'Connection refused' });

      const app = createApp();
      const okRes = await request(app).get('/api/v1/health/redis');
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.connected).toBe(true);

      const errRes = await request(app).get('/api/v1/health/redis');
      expect(errRes.status).toBe(503);
      expect(errRes.body.success).toBe(false);
      expect(pingSpy).toHaveBeenCalledTimes(2);
    });

    it('GET /api/v1/health/meta returns phone number info or propagates Meta rate limits', async () => {
      vi.spyOn(metaGraphApi, 'checkHealth')
        .mockResolvedValueOnce({
          id: '12345',
          display_phone_number: '+1 555 000 1111',
          verified_name: 'Test Business',
          quality_rating: 'GREEN',
        })
        .mockRejectedValueOnce(
          new MetaApiError('Rate limit hit', 429, { metaErrorCode: 130429 })
        );

      const app = createApp();
      const okRes = await request(app).get('/api/v1/health/meta');
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.phoneNumber.verified_name).toBe('Test Business');

      const rateRes = await request(app).get('/api/v1/health/meta');
      expect(rateRes.status).toBe(429);
      expect(rateRes.body.error.code).toBe('META_RATE_LIMIT');
    });
  });

  describe('Templates endpoints', () => {
    it('GET /api/v1/templates requires admin auth', async () => {
      const app = createApp();
      const res = await request(app).get('/api/v1/templates');
      expect(res.status).toBe(401);
    });

    it('POST /api/v1/templates/sync fetches from Meta and caches in Redis', async () => {
      vi.spyOn(metaGraphApi, 'fetchTemplates').mockResolvedValue([
        {
          id: '1',
          name: 'hello_world',
          language: 'en_US',
          category: 'UTILITY',
          status: 'APPROVED',
        },
        {
          id: '2',
          name: 'promo_offer',
          language: 'en_US',
          category: 'MARKETING',
          status: 'PENDING',
        },
      ]);
      const cacheSpy = vi.spyOn(redisService, 'cacheTemplates').mockResolvedValue();

      const app = createApp();
      const res = await request(app)
        .post('/api/v1/templates/sync')
        .set('Authorization', 'Bearer super-secret-admin-key');

      expect(res.status).toBe(200);
      expect(res.body.data.summary).toEqual({
        total: 2,
        byStatus: { APPROVED: 1, PENDING: 1 },
      });
      expect(cacheSpy).toHaveBeenCalledOnce();
    });

    it('GET /api/v1/templates?status=APPROVED filters cached templates', async () => {
      vi.spyOn(redisService, 'getCachedTemplates').mockResolvedValue([
        {
          id: '1',
          name: 'hello_world',
          language: 'en_US',
          category: 'UTILITY',
          status: 'APPROVED',
        },
        {
          id: '2',
          name: 'promo_offer',
          language: 'en_US',
          category: 'MARKETING',
          status: 'REJECTED',
          rejected_reason: 'INVALID_FORMAT',
        },
      ]);

      const app = createApp();
      const res = await request(app)
        .get('/api/v1/templates?status=APPROVED')
        .set('Authorization', 'Bearer super-secret-admin-key');

      expect(res.status).toBe(200);
      expect(res.body.data.source).toBe('cache');
      expect(res.body.data.templates).toHaveLength(1);
      expect(res.body.data.templates[0].name).toBe('hello_world');
    });
  });

  describe('Conversations endpoints', () => {
    it('GET /api/v1/conversations returns active temporary conversations', async () => {
      vi.spyOn(redisService, 'listConversations').mockResolvedValue([
        {
          phone: '919876543210',
          lastDirection: 'inbound',
          lastMessageType: 'text',
          lastMessagePreview: 'Hi',
          lastMessageAt: '2026-12-07T00:00:00.000Z',
          sessionExpiresAt: '2026-12-08T00:00:00.000Z',
          messageCount: 1,
          recentMessages: [],
        },
      ]);

      const app = createApp();
      const res = await request(app)
        .get('/api/v1/conversations')
        .set('Authorization', 'Bearer super-secret-admin-key');

      expect(res.status).toBe(200);
      expect(res.body.data.count).toBe(1);
      expect(res.body.data.conversations[0].phone).toBe('919876543210');
    });

    it('GET /api/v1/conversations/:phone returns 404 when not found', async () => {
      vi.spyOn(redisService, 'getConversation').mockResolvedValue(null);

      const app = createApp();
      const res = await request(app)
        .get('/api/v1/conversations/919876543210')
        .set('Authorization', 'Bearer super-secret-admin-key');

      expect(res.status).toBe(404);
    });
  });
});
