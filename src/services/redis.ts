import crypto from 'crypto';
import Redis from 'ioredis';
import { env, normalizePhoneNumber } from '../config/env';
import type { ConversationalAutomationSettings } from '../types/metaApi';
import type {
  ConversationState,
  TemporaryMessageInfo,
  WabaTemplate,
  WebhookMessageStatus,
} from '../types/whatsapp';
import { formatErrorForLog, logger, maskPhoneNumber } from '../utils/logger';

const KEY_PREFIX = 'wa:';
const DEDUP_PREFIX = `${KEY_PREFIX}dedup:`;
const CONV_PREFIX = `${KEY_PREFIX}conv:`;
const STATUS_PREFIX = `${KEY_PREFIX}status:`;
const TEMPLATE_CACHE_KEY = `${KEY_PREFIX}templates:cache`;
const CONVERSATIONAL_AUTOMATION_PREFIX = `${KEY_PREFIX}conv_auto:`;
const ACTIVE_SESSIONS_KEY = `${KEY_PREFIX}sessions:active`;

const MAX_RECENT_MESSAGES = 20;
const TEMPLATE_CACHE_TTL_SECONDS = 300;
const CONVERSATIONAL_AUTOMATION_CACHE_TTL_SECONDS = 300;

export class RedisService {
  private client: Redis | null = null;

  constructor(customClient?: Redis) {
    if (customClient) {
      this.client = customClient;
    }
  }

  public getClient(): Redis {
    if (!this.client) {
      const isTls = env.REDIS_URL.startsWith('rediss://');
      this.client = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
        ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
        retryStrategy: (times) => {
          if (times > 5) return null;
          return Math.min(times * 200, 2000);
        },
      });

      this.client.on('error', (err) => {
        logger.error(
          {
            event: 'redis.error',
            error: formatErrorForLog(err),
          },
          'Redis client error'
        );
      });

      this.client.on('ready', () => {
        logger.info({ event: 'redis.connected', tls: isTls }, 'Redis connection ready');
      });

      this.client.on('reconnecting', (delayMs: number) => {
        logger.warn({ event: 'redis.reconnecting', delayMs }, 'Redis client reconnecting');
      });

      this.client.on('end', () => {
        logger.info({ event: 'redis.disconnected' }, 'Redis connection closed');
      });
    }

    return this.client;
  }

  public async connect(): Promise<void> {
    const client = this.getClient();
    if (client.status === 'wait') {
      await client.connect();
    }
  }

  public async disconnect(): Promise<void> {
    if (this.client && this.client.status !== 'end') {
      await this.client.quit();
      this.client = null;
    }
  }

  public async ping(): Promise<{ connected: boolean; latencyMs?: number; error?: string }> {
    const start = Date.now();
    try {
      const client = this.getClient();
      if (client.status === 'wait') {
        await client.connect();
      }
      const pong = await client.ping();
      return {
        connected: pong === 'PONG',
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        connected: false,
        error: error instanceof Error ? error.message : 'Unknown Redis error',
      };
    }
  }

  /**
   * Atomically marks an event ID as seen for DEDUP_TTL_SECONDS.
   * Returns true if this is a NEW event, false if it is a duplicate.
   */
  public async acquireEventLock(eventId: string): Promise<boolean> {
    const client = this.getClient();
    const key = `${DEDUP_PREFIX}${eventId}`;
    const result = await client.set(key, '1', 'EX', env.DEDUP_TTL_SECONDS, 'NX');
    return result === 'OK';
  }

  public async getConversation(phone: string): Promise<ConversationState | null> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return null;
    const client = this.getClient();
    const raw = await client.get(`${CONV_PREFIX}${normalized}`);
    if (!raw) return null;
    return JSON.parse(raw) as ConversationState;
  }

  public async listConversations(): Promise<ConversationState[]> {
    const client = this.getClient();
    const keys: string[] = [];
    let cursor = '0';

    do {
      const [nextCursor, batch] = await client.scan(
        cursor,
        'MATCH',
        `${CONV_PREFIX}*`,
        'COUNT',
        100
      );
      cursor = nextCursor;
      keys.push(...batch);
    } while (cursor !== '0');

    if (keys.length === 0) return [];

    const values = await client.mget(...keys);
    const conversations: ConversationState[] = [];

    for (const val of values) {
      if (val) {
        conversations.push(JSON.parse(val) as ConversationState);
      }
    }

    return conversations.sort(
      (a, b) =>
        new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  }

  public async recordMessage(
    phone: string,
    message: TemporaryMessageInfo,
    contactName?: string,
    phoneNumberId?: string
  ): Promise<ConversationState> {
    const normalized = normalizePhoneNumber(phone);
    const client = this.getClient();
    const key = `${CONV_PREFIX}${normalized}`;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const idleTimeoutMs = env.SESSION_IDLE_TIMEOUT_SECONDS * 1000;

    let existing = await this.getConversation(normalized);
    if (message.direction === 'inbound' && existing) {
      const lastActivityStr = existing.lastInboundAt ?? existing.lastMessageAt;
      const lastActivityMs = Date.parse(lastActivityStr);
      if (Number.isFinite(lastActivityMs) && nowMs - lastActivityMs >= idleTimeoutMs) {
        logger.info(
          {
            event: 'whatsapp.session.expired_rotated',
            previousSessionId: existing.sessionId,
            phone: maskPhoneNumber(normalized),
          },
          'Previous inactive session expired; purging data and starting new session'
        );
        await this.killSession(normalized, existing);
        existing = null;
      }
    }

    const isNewSession = !existing;
    const sessionId = existing?.sessionId ?? crypto.randomUUID();
    const sessionStartedAt = existing?.sessionStartedAt ?? nowIso;
    const lastInboundAt =
      message.direction === 'inbound' ? nowIso : existing?.lastInboundAt;
    const idleExpiresAtMs =
      message.direction === 'inbound'
        ? nowMs + idleTimeoutMs
        : lastInboundAt
          ? Date.parse(lastInboundAt) + idleTimeoutMs
          : nowMs + idleTimeoutMs;
    const sessionExpiresAt = new Date(idleExpiresAtMs).toISOString();

    const recentMessages = [
      ...(existing?.recentMessages ?? []),
      message,
    ].slice(-MAX_RECENT_MESSAGES);

    const inboundTsSeconds = Number(message.timestamp);
    const windowExpiryIso =
      message.direction === 'inbound'
        ? new Date(
            (Number.isFinite(inboundTsSeconds) && inboundTsSeconds > 0
              ? inboundTsSeconds + 86400
              : Math.floor(nowMs / 1000) + 86400) * 1000
          ).toISOString()
        : existing?.customerServiceWindowExpiresAt;

    const updated: ConversationState = {
      sessionId,
      sessionStartedAt,
      ...(lastInboundAt ? { lastInboundAt } : {}),
      ...(phoneNumberId || existing?.phoneNumberId
        ? { phoneNumberId: phoneNumberId ?? existing?.phoneNumberId }
        : {}),
      phone: normalized,
      contactName: contactName ?? existing?.contactName,
      lastDirection: message.direction,
      lastMessageType: message.type,
      lastMessagePreview: message.preview,
      lastMessageAt: nowIso,
      sessionExpiresAt,
      ...(windowExpiryIso
        ? { customerServiceWindowExpiresAt: windowExpiryIso }
        : {}),
      messageCount: (existing?.messageCount ?? 0) + 1,
      lastIncomingMessageId:
        message.direction === 'inbound'
          ? message.id
          : existing?.lastIncomingMessageId,
      lastOutgoingMessageId:
        message.direction === 'outbound'
          ? message.id
          : existing?.lastOutgoingMessageId,
      lastDeliveryStatus:
        message.direction === 'outbound'
          ? message.status ?? 'sent'
          : existing?.lastDeliveryStatus,
      lastDetectedIntent:
        message.direction === 'inbound' && message.intent
          ? message.intent
          : existing?.lastDetectedIntent,
      lastProcessingStatus:
        message.direction === 'inbound' && message.processingStatus
          ? message.processingStatus
          : existing?.lastProcessingStatus,
      recentMessages,
    };

    await client.set(
      key,
      JSON.stringify(updated),
      'EX',
      env.CONVERSATION_TTL_SECONDS
    );

    if (message.direction === 'inbound') {
      await client.zadd(ACTIVE_SESSIONS_KEY, idleExpiresAtMs, normalized);
    }

    if (isNewSession) {
      logger.info(
        {
          event: 'whatsapp.session.started',
          sessionId,
          phone: maskPhoneNumber(normalized),
          idleTimeoutSeconds: env.SESSION_IDLE_TIMEOUT_SECONDS,
        },
        'New WhatsApp conversation session started'
      );
    }

    return updated;
  }

  public async updateMessageProcessingStatus(
    phone: string,
    messageId: string,
    processingStatus: string,
    intent?: string
  ): Promise<void> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return;

    const existing = await this.getConversation(normalized);
    if (!existing) return;

    const client = this.getClient();
    const updatedMessages = existing.recentMessages.map((msg) =>
      msg.id === messageId
        ? {
            ...msg,
            processingStatus,
            ...(intent !== undefined ? { intent } : {}),
          }
        : msg
    );

    const updated: ConversationState = {
      ...existing,
      lastProcessingStatus:
        existing.lastIncomingMessageId === messageId
          ? processingStatus
          : existing.lastProcessingStatus,
      ...(intent !== undefined && existing.lastIncomingMessageId === messageId
        ? { lastDetectedIntent: intent }
        : {}),
      recentMessages: updatedMessages,
    };

    await client.set(
      `${CONV_PREFIX}${normalized}`,
      JSON.stringify(updated),
      'EX',
      env.CONVERSATION_TTL_SECONDS
    );
  }

  public async updateMessageStatus(status: WebhookMessageStatus): Promise<void> {
    const client = this.getClient();
    const statusKey = `${STATUS_PREFIX}${status.id}`;

    await client.set(
      statusKey,
      JSON.stringify(status),
      'EX',
      env.CONVERSATION_TTL_SECONDS
    );

    const normalized = normalizePhoneNumber(status.recipient_id);
    if (!normalized) return;

    const existing = await this.getConversation(normalized);
    if (!existing) return;

    const updatedMessages = existing.recentMessages.map((msg) =>
      msg.id === status.id
        ? {
            ...msg,
            status: status.status,
            ...(status.errors ? { errors: status.errors } : {}),
          }
        : msg
    );

    const updated: ConversationState = {
      ...existing,
      lastDeliveryStatus:
        existing.lastOutgoingMessageId === status.id
          ? status.status
          : existing.lastDeliveryStatus,
      recentMessages: updatedMessages,
    };

    await client.set(
      `${CONV_PREFIX}${normalized}`,
      JSON.stringify(updated),
      'EX',
      env.CONVERSATION_TTL_SECONDS
    );
  }

  public async getMessageStatus(
    messageId: string
  ): Promise<WebhookMessageStatus | null> {
    const client = this.getClient();
    const raw = await client.get(`${STATUS_PREFIX}${messageId}`);
    if (!raw) return null;
    return JSON.parse(raw) as WebhookMessageStatus;
  }

  public async cacheTemplates(templates: WabaTemplate[]): Promise<void> {
    const client = this.getClient();
    await client.set(
      TEMPLATE_CACHE_KEY,
      JSON.stringify(templates),
      'EX',
      TEMPLATE_CACHE_TTL_SECONDS
    );
  }

  public async getCachedTemplates(): Promise<WabaTemplate[] | null> {
    const client = this.getClient();
    const raw = await client.get(TEMPLATE_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WabaTemplate[];
  }

  public async cacheConversationalAutomation(
    phoneNumberId: string,
    settings: ConversationalAutomationSettings
  ): Promise<void> {
    const client = this.getClient();
    await client.set(
      `${CONVERSATIONAL_AUTOMATION_PREFIX}${phoneNumberId}`,
      JSON.stringify(settings),
      'EX',
      CONVERSATIONAL_AUTOMATION_CACHE_TTL_SECONDS
    );
  }

  public async getCachedConversationalAutomation(
    phoneNumberId: string
  ): Promise<ConversationalAutomationSettings | null> {
    const client = this.getClient();
    const raw = await client.get(`${CONVERSATIONAL_AUTOMATION_PREFIX}${phoneNumberId}`);
    if (!raw) return null;
    return JSON.parse(raw) as ConversationalAutomationSettings;
  }

  public async invalidateConversationalAutomationCache(
    phoneNumberId: string
  ): Promise<void> {
    const client = this.getClient();
    await client.del(`${CONVERSATIONAL_AUTOMATION_PREFIX}${phoneNumberId}`);
  }

  public async getExpiredActiveSessionPhones(
    nowMs = Date.now(),
    limit = 50
  ): Promise<string[]> {
    const client = this.getClient();
    return client.zrangebyscore(ACTIVE_SESSIONS_KEY, '-inf', nowMs, 'LIMIT', 0, limit);
  }

  public async claimExpiredSession(phone: string): Promise<boolean> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return false;
    const client = this.getClient();
    const removed = await client.zrem(ACTIVE_SESSIONS_KEY, normalized);
    return removed === 1;
  }

  public async requeueActiveSession(phone: string, expiresAtMs: number): Promise<void> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return;
    const client = this.getClient();
    await client.zadd(ACTIVE_SESSIONS_KEY, expiresAtMs, normalized);
  }

  public async killSession(
    phone: string,
    existing?: ConversationState | null
  ): Promise<void> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return;

    const client = this.getClient();
    const snapshot = existing !== undefined ? existing : await this.getConversation(normalized);

    const keysToDelete = [`${CONV_PREFIX}${normalized}`];
    if (snapshot?.recentMessages) {
      for (const msg of snapshot.recentMessages) {
        if (msg.id) {
          keysToDelete.push(`${STATUS_PREFIX}${msg.id}`);
        }
      }
    }

    await client.del(...keysToDelete);
    await client.zrem(ACTIVE_SESSIONS_KEY, normalized);
  }
}

export const redisService = new RedisService();
