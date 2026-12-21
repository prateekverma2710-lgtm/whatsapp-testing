import { env } from '../config/env';
import { getLanguagePack } from '../config/languages';
import type { ConversationState } from '../types/whatsapp';
import { formatErrorForLog, logger, maskPhoneNumber } from '../utils/logger';
import { metaGraphApi } from './metaGraphApi';
import { isRecipientPermitted } from './recipientPolicy';
import { redisService } from './redis';

export const SESSION_CLOSED_MESSAGE =
  'Thank you for contacting PayYantra! Your session has been closed due to inactivity. Send us a message anytime to start a new session.';

const SESSION_SWEEP_INTERVAL_MS = 30_000;
const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

let sweepTimer: NodeJS.Timeout | null = null;
let isSweeping = false;

interface SweepKillOutcome {
  killed: boolean;
  conversation?: ConversationState;
  lastInboundMs?: number;
}

/**
 * Finds inactive WhatsApp sessions that exceeded SESSION_IDLE_TIMEOUT_SECONDS,
 * acquires a per-phone lock to prevent racing with concurrent inbound messages,
 * purges their conversation data from Redis, and sends a closing thank-you message
 * without recreating the session.
 */
export async function sweepExpiredSessions(nowMs = Date.now()): Promise<void> {
  if (isSweeping) return;
  isSweeping = true;

  try {
    const expiredPhones = await redisService.getExpiredActiveSessionPhones(nowMs);
    if (expiredPhones.length === 0) return;

    const idleTimeoutMs = env.SESSION_IDLE_TIMEOUT_SECONDS * 1000;

    for (const phone of expiredPhones) {
      const lockResult = await redisService.tryWithPhoneLock<SweepKillOutcome>(
        phone,
        async () => {
          const conversation = await redisService.getConversation(phone);
          if (!conversation) {
            await redisService.claimExpiredSession(phone);
            return { killed: false };
          }

          const checkNowMs = Date.now();
          const effectiveNowMs = Math.max(nowMs, checkNowMs);
          const lastInboundStr = conversation.lastInboundAt ?? conversation.lastMessageAt;
          const lastInboundMs = Date.parse(lastInboundStr);

          if (!redisService.isSessionExpired(conversation, effectiveNowMs)) {
            if (Number.isFinite(lastInboundMs)) {
              await redisService.requeueActiveSession(phone, lastInboundMs + idleTimeoutMs);
            }
            return { killed: false };
          }

          const claimed = await redisService.claimExpiredSession(phone);
          if (!claimed) {
            return { killed: false };
          }

          await redisService.killSession(phone, conversation);
          return { killed: true, conversation, lastInboundMs };
        }
      );

      if (!lockResult.acquired || !lockResult.result?.killed || !lockResult.result.conversation) {
        continue;
      }

      const { conversation, lastInboundMs = NaN } = lockResult.result;
      const maskedPhone = maskPhoneNumber(phone);
      const sessionId = conversation.sessionId;
      const phoneNumberId = conversation.phoneNumberId || env.META_PHONE_NUMBER_ID;
      const closingMessage = getLanguagePack(conversation.language).sessionClosedMessage;

      const within24HourWindow =
        Number.isFinite(lastInboundMs) &&
        Math.max(nowMs, Date.now()) - lastInboundMs <= CUSTOMER_SERVICE_WINDOW_MS;
      const recipientPermitted = isRecipientPermitted(phone);

      if (
        env.AUTO_REPLY_ENABLED &&
        phoneNumberId &&
        within24HourWindow &&
        recipientPermitted
      ) {
        try {
          const response = await metaGraphApi.sendTextMessage(phone, closingMessage, {
            phoneNumberId,
          });

          logger.info(
            {
              event: 'whatsapp.session.closed',
              sessionId,
              phone: maskedPhone,
              closingMessageId: response.messages?.[0]?.id,
              reason: 'inactivity_timeout',
              idleTimeoutSeconds: env.SESSION_IDLE_TIMEOUT_SECONDS,
            },
            'Inactive WhatsApp session purged and closing thank-you sent'
          );
        } catch (err) {
          logger.error(
            {
              event: 'whatsapp.session.close_notification_failed',
              sessionId,
              phone: maskedPhone,
              error: formatErrorForLog(err),
            },
            'Inactive WhatsApp session purged, but closing thank-you message failed'
          );
        }
      } else {
        logger.info(
          {
            event: 'whatsapp.session.closed',
            sessionId,
            phone: maskedPhone,
            reason: 'inactivity_timeout',
            notificationSent: false,
            autoReplyEnabled: env.AUTO_REPLY_ENABLED,
            hasPhoneNumberId: Boolean(phoneNumberId),
            within24HourWindow,
            recipientPermitted,
          },
          'Inactive WhatsApp session purged without sending closing notification'
        );
      }
    }
  } catch (err) {
    logger.warn(
      {
        event: 'whatsapp.session.sweep_failed',
        error: formatErrorForLog(err),
      },
      'Expired session sweep failed'
    );
  } finally {
    isSweeping = false;
  }
}

export function startSessionSweeper(): void {
  if (sweepTimer || env.NODE_ENV === 'test') return;

  sweepTimer = setInterval(() => {
    void sweepExpiredSessions();
  }, SESSION_SWEEP_INTERVAL_MS);
  sweepTimer.unref();

  void sweepExpiredSessions();

  logger.info(
    {
      event: 'whatsapp.session.sweeper_started',
      idleTimeoutSeconds: env.SESSION_IDLE_TIMEOUT_SECONDS,
      sweepIntervalMs: SESSION_SWEEP_INTERVAL_MS,
    },
    'Session inactivity sweeper started'
  );
}

export function stopSessionSweeper(): void {
  if (sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
}
