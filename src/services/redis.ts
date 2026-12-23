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
const PHONE_LOCK_PREFIX = `${KEY_PREFIX}lock:phone:`;

const MAX_RECENT_MESSAGES = 20;
const MAX_INTERACTIVE_MESSAGE_IDS = 50;
const DEFAULT_PHONE_LOCK_TTL_MS = 15_000;
const DEFAULT_PHONE_LOCK_WAIT_MS = 5_000;
const PHONE_LOCK_RETRY_DELAY_MS = 75;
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

  public isSessionExpired(state: ConversationState, nowMs = Date.now()): boolean {
    if (!state.sessionId) return true;
    const idleTimeoutMs = env.SESSION_IDLE_TIMEOUT_SECONDS * 1000;
    const lastActivityStr = state.lastInboundAt ?? state.lastMessageAt;
    const lastActivityMs = Date.parse(lastActivityStr);
    return Number.isFinite(lastActivityMs) && nowMs - lastActivityMs >= idleTimeoutMs;
  }

  public async acquirePhoneLock(
    phone: string,
    ttlMs = DEFAULT_PHONE_LOCK_TTL_MS
  ): Promise<string | null> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return null;
    const client = this.getClient();
    const token = crypto.randomUUID();
    const result = await client.set(
      `${PHONE_LOCK_PREFIX}${normalized}`,
      token,
      'PX',
      ttlMs,
      'NX'
    );
    return result === 'OK' ? token : null;
  }

  public async releasePhoneLock(phone: string, token: string): Promise<void> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized || !token) return;
    const client = this.getClient();
    const lockKey = `${PHONE_LOCK_PREFIX}${normalized}`;

    if (typeof client.eval === 'function') {
      await client
        .eval(
          "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
          1,
          lockKey,
          token
        )
        .catch(() => undefined);
      return;
    }

    const current = await client.get(lockKey).catch(() => null);
    if (current === token) {
      await client.del(lockKey).catch(() => undefined);
    }
  }

  public async tryWithPhoneLock<T>(
    phone: string,
    fn: () => Promise<T>,
    ttlMs = DEFAULT_PHONE_LOCK_TTL_MS
  ): Promise<{ acquired: boolean; result?: T }> {
    const token = await this.acquirePhoneLock(phone, ttlMs);
    if (!token) {
      return { acquired: false };
    }
    try {
      const result = await fn();
      return { acquired: true, result };
    } finally {
      await this.releasePhoneLock(phone, token);
    }
  }

  public async withPhoneLock<T>(
    phone: string,
    fn: () => Promise<T>,
    options?: { ttlMs?: number; waitTimeoutMs?: number }
  ): Promise<T> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) {
      return fn();
    }

    const ttlMs = options?.ttlMs ?? DEFAULT_PHONE_LOCK_TTL_MS;
    const waitTimeoutMs = options?.waitTimeoutMs ?? DEFAULT_PHONE_LOCK_WAIT_MS;
    const deadline = Date.now() + waitTimeoutMs;

    let token: string | null = null;
    while (!token) {
      token = await this.acquirePhoneLock(normalized, ttlMs);
      if (token || Date.now() >= deadline) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, PHONE_LOCK_RETRY_DELAY_MS));
    }

    if (!token) {
      logger.warn(
        {
          event: 'redis.phone_lock_timeout',
          phone: maskPhoneNumber(normalized),
          waitTimeoutMs,
        },
        'Timed out waiting for per-phone session lock; proceeding'
      );
      return fn();
    }

    try {
      return await fn();
    } finally {
      await this.releasePhoneLock(normalized, token);
    }
  }

  public async getActiveSessionState(
    phone: string,
    nowMs = Date.now()
  ): Promise<{ active: boolean; state: ConversationState | null }> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return { active: false, state: null };

    const existing = await this.getConversation(normalized);
    if (!existing) return { active: false, state: null };

    if (this.isSessionExpired(existing, nowMs)) {
      logger.info(
        {
          event: 'whatsapp.session.expired_rotated',
          previousSessionId: existing.sessionId,
          phone: maskPhoneNumber(normalized),
        },
        'Previous inactive session expired; purging stale data'
      );
      await this.killSession(normalized, existing);
      return { active: false, state: null };
    }

    return { active: true, state: existing };
  }

  private async saveConversationState(
    normalizedPhone: string,
    state: ConversationState
  ): Promise<void> {
    const client = this.getClient();
    await client.set(
      `${CONV_PREFIX}${normalizedPhone}`,
      JSON.stringify(state),
      'EX',
      env.CONVERSATION_TTL_SECONDS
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
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const idleTimeoutMs = env.SESSION_IDLE_TIMEOUT_SECONDS * 1000;

    let existing = await this.getConversation(normalized);
    if (message.direction === 'inbound' && existing && this.isSessionExpired(existing, nowMs)) {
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

    const interactiveMessageIds = [
      ...(existing?.interactiveMessageIds ?? []),
      ...(message.direction === 'outbound' && message.type.startsWith('interactive:')
        ? [message.id]
        : []),
    ].slice(-MAX_INTERACTIVE_MESSAGE_IDS);

    const updated: ConversationState = {
      sessionId,
      sessionStartedAt,
      ...(lastInboundAt ? { lastInboundAt } : {}),
      ...(phoneNumberId || existing?.phoneNumberId
        ? { phoneNumberId: phoneNumberId ?? existing?.phoneNumberId }
        : {}),
      phone: normalized,
      contactName: contactName ?? existing?.contactName,
      ...(existing?.language ? { language: existing.language } : {}),
      ...(existing?.conversationState ? { conversationState: existing.conversationState } : {}),
      ...(existing?.previousState ? { previousState: existing.previousState } : {}),
      ...(existing?.selectedMenuOption ? { selectedMenuOption: existing.selectedMenuOption } : {}),
      ...(existing?.pendingProtectedAction
        ? { pendingProtectedAction: existing.pendingProtectedAction }
        : {}),
      ...(existing?.otpVerified !== undefined ? { otpVerified: existing.otpVerified } : {}),
      ...(existing?.otpExpiresAt ? { otpExpiresAt: existing.otpExpiresAt } : {}),
      ...(existing?.otpAttempts !== undefined ? { otpAttempts: existing.otpAttempts } : {}),
      ...(existing?.otpLastSentAt ? { otpLastSentAt: existing.otpLastSentAt } : {}),
      ...(existing?.authExpiresAt ? { authExpiresAt: existing.authExpiresAt } : {}),
      ...(existing?.selectedCollectionPeriod
        ? { selectedCollectionPeriod: existing.selectedCollectionPeriod }
        : {}),
      ...(existing?.selectedDateRange ? { selectedDateRange: existing.selectedDateRange } : {}),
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
      lastIncomingMessageTimestamp:
        message.direction === 'inbound'
          ? message.timestamp
          : existing?.lastIncomingMessageTimestamp,
      lastOutgoingMessageId:
        message.direction === 'outbound'
          ? message.id
          : existing?.lastOutgoingMessageId,
      ...(existing?.lastStateTransitionAt
        ? { lastStateTransitionAt: existing.lastStateTransitionAt }
        : {}),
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
      ...(interactiveMessageIds.length > 0 ? { interactiveMessageIds } : {}),
      recentMessages,
    };

    await this.saveConversationState(normalized, updated);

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

  public async updateConversationState(
    phone: string,
    patch: Partial<ConversationState>
  ): Promise<ConversationState | null> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return null;

    const existing = await this.getConversation(normalized);
    if (!existing) return null;

    const updated: ConversationState = {
      ...existing,
      ...patch,
      phone: normalized,
    };

    await this.saveConversationState(normalized, updated);

    return updated;
  }

  public async updateMessageProcessingStatus(
    phone: string,
    messageId: string,
    processingStatus: string,
    intent?: string
  ): Promise<ConversationState | null> {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return null;

    const existing = await this.getConversation(normalized);
    if (!existing) return null;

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

    await this.saveConversationState(normalized, updated);
    return updated;
  }

  public async updateMessageStatus(status: WebhookMessageStatus): Promise<void> {
    const normalized = normalizePhoneNumber(status.recipient_id);
    if (!normalized) return;

    await this.withPhoneLock(normalized, async () => {
      const existing = await this.getConversation(normalized);
      if (!existing) return;

      const client = this.getClient();
      const statusKey = `${STATUS_PREFIX}${status.id}`;

      await client.set(
        statusKey,
        JSON.stringify(status),
        'EX',
        env.CONVERSATION_TTL_SECONDS
      );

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

      await this.saveConversationState(normalized, updated);
    });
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

    const keysToDelete = new Set<string>([`${CONV_PREFIX}${normalized}`]);
    if (snapshot?.recentMessages) {
      for (const msg of snapshot.recentMessages) {
        if (msg.id) {
          keysToDelete.add(`${STATUS_PREFIX}${msg.id}`);
        }
      }
    }
    if (snapshot?.interactiveMessageIds) {
      for (const id of snapshot.interactiveMessageIds) {
        if (id) {
          keysToDelete.add(`${STATUS_PREFIX}${id}`);
        }
      }
    }

    await client.del(...Array.from(keysToDelete));
    await client.zrem(ACTIVE_SESSIONS_KEY, normalized);
  }
}

export const redisService = new RedisService();
