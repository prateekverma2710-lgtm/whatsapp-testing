import { env, normalizePhoneNumber } from '../config/env';
import type {
  WebhookIncomingMessage,
  WebhookMessageStatus,
  WebhookPayload,
} from '../types/whatsapp';
import { formatErrorForLog, logger, maskPhoneNumber } from '../utils/logger';
import { metaGraphApi } from './metaGraphApi';
import { isRecipientPermitted } from './recipientPolicy';
import { redisService } from './redis';

export interface ParsedIncomingMessage {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  preview: string;
  interactiveReplyId?: string;
  interactiveReplyTitle?: string;
}

export function parseIncomingMessage(
  msg: WebhookIncomingMessage
): ParsedIncomingMessage {
  const from = normalizePhoneNumber(msg.from);

  if (msg.type === 'text' && msg.text?.body) {
    return {
      id: msg.id,
      from,
      timestamp: msg.timestamp,
      type: 'text',
      preview: msg.text.body,
    };
  }

  if (msg.type === 'interactive' && msg.interactive) {
    if (msg.interactive.type === 'button_reply' && msg.interactive.button_reply) {
      const { id, title } = msg.interactive.button_reply;
      return {
        id: msg.id,
        from,
        timestamp: msg.timestamp,
        type: 'interactive:button_reply',
        preview: `[Button: ${title} (${id})]`,
        interactiveReplyId: id,
        interactiveReplyTitle: title,
      };
    }

    if (msg.interactive.type === 'list_reply' && msg.interactive.list_reply) {
      const { id, title } = msg.interactive.list_reply;
      return {
        id: msg.id,
        from,
        timestamp: msg.timestamp,
        type: 'interactive:list_reply',
        preview: `[List: ${title} (${id})]`,
        interactiveReplyId: id,
        interactiveReplyTitle: title,
      };
    }
  }

  if (msg.type === 'button' && msg.button) {
    return {
      id: msg.id,
      from,
      timestamp: msg.timestamp,
      type: 'button',
      preview: `[QuickReply: ${msg.button.text} (${msg.button.payload})]`,
      interactiveReplyId: msg.button.payload,
      interactiveReplyTitle: msg.button.text,
    };
  }

  return {
    id: msg.id,
    from,
    timestamp: msg.timestamp,
    type: msg.type || 'unknown',
    preview: `[${msg.type || 'unknown'} message]`,
  };
}

  export interface WebhookProcessingContext {
    requestId?: string;
  }

  export async function processWebhookPayload(
    payload: WebhookPayload,
    context: WebhookProcessingContext = {}
  ): Promise<void> {
    const { requestId } = context;

    if (payload.object !== 'whatsapp_business_account' || !payload.entry) {
      logger.debug(
        {
          event: 'webhook.processing.ignored',
          requestId,
          object: payload.object,
        },
        'Ignoring non-WhatsApp or empty webhook payload'
      );
      return;
    }

    const startedAt = Date.now();
    let messageCount = 0;
    let statusCount = 0;

    logger.debug(
      {
        event: 'webhook.processing.started',
        requestId,
        entryCount: payload.entry.length,
      },
      'Webhook payload processing started'
    );

    for (const entry of payload.entry) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;

        const phoneNumberId =
          value.metadata?.phone_number_id || env.META_PHONE_NUMBER_ID;
        const contactName = value.contacts?.[0]?.profile?.name;

        if (value.statuses) {
          for (const status of value.statuses) {
            statusCount += 1;
            await handleStatusUpdate(status, requestId);
          }
        }

        if (value.messages) {
          for (const rawMsg of value.messages) {
            messageCount += 1;
            await handleIncomingMessage(rawMsg, phoneNumberId, contactName, requestId);
          }
        }
      }
    }

    const logData = {
      event: 'webhook.processing.completed',
      requestId,
      entryCount: payload.entry.length,
      messageCount,
      statusCount,
      durationMs: Date.now() - startedAt,
    };

    if (messageCount > 0 || statusCount > 0) {
      logger.info(logData, 'Webhook payload processing completed');
    } else {
      logger.debug(logData, 'Webhook payload processing completed');
    }
  }

    async function handleStatusUpdate(
      status: WebhookMessageStatus,
      requestId?: string
    ): Promise<void> {
      const lockKey = `status:${status.id}:${status.status}:${status.timestamp}`;
      const isNew = await redisService.acquireEventLock(lockKey);
      if (!isNew) {
        logger.debug(
          {
            event: 'whatsapp.delivery.duplicate',
            requestId,
            messageId: status.id,
            status: status.status,
          },
          'Duplicate status event ignored'
        );
        return;
      }

      const maskedRecipient = maskPhoneNumber(status.recipient_id);

      if (status.status === 'failed') {
          logger.error(
            {
              event: 'whatsapp.delivery.failed',
              requestId,
              messageId: status.id,
              recipient: maskedRecipient,
              status: status.status,
              errors: status.errors?.map((e) => ({
                code: e.code,
                title: e.title,
                message: e.message,
              })),
            },
            'WhatsApp message delivery failed'
          );
      } else if (status.status === 'delivered') {
        logger.info(
          {
            event: 'whatsapp.delivery.succeeded',
            requestId,
            messageId: status.id,
            recipient: maskedRecipient,
            status: status.status,
          },
          'WhatsApp message delivered'
        );
      } else {
        logger.info(
          {
            event: 'whatsapp.delivery.status_updated',
            requestId,
            messageId: status.id,
            recipient: maskedRecipient,
            status: status.status,
          },
          'WhatsApp message status updated'
        );
      }

      await redisService.updateMessageStatus(status);
    }

    async function handleIncomingMessage(
      rawMsg: WebhookIncomingMessage,
      phoneNumberId?: string,
  contactName?: string,
      requestId?: string
    ): Promise<void> {
      const lockKey = `msg:${rawMsg.id}`;
      const isNew = await redisService.acquireEventLock(lockKey);
      if (!isNew) {
        logger.debug(
          {
            event: 'whatsapp.message.duplicate',
            requestId,
            messageId: rawMsg.id,
          },
          'Duplicate incoming message ignored'
        );
        return;
      }

      const parsed = parseIncomingMessage(rawMsg);
      const maskedFrom = maskPhoneNumber(parsed.from);

      logger.info(
        {
          event: 'whatsapp.message.received',
          requestId,
          messageId: parsed.id,
          from: maskedFrom,
          phoneNumberId,
          type: parsed.type,
          hasContent: parsed.preview.length > 0,
        },
        'Incoming WhatsApp message received'
      );

      await redisService.recordMessage(
        parsed.from,
        {
          id: parsed.id,
          direction: 'inbound',
          type: parsed.type,
          preview: parsed.preview,
          timestamp: parsed.timestamp,
          status: 'received',
        },
        contactName
      );

      if (env.MARK_INCOMING_AS_READ && phoneNumberId) {
        try {
          await metaGraphApi.markMessageAsRead(parsed.id, phoneNumberId);
        } catch (err) {
          logger.warn(
            {
              event: 'whatsapp.message.read_receipt_failed',
              requestId,
              messageId: parsed.id,
              error: formatErrorForLog(err),
            },
            'Failed to mark incoming message as read'
          );
        }
      }

      if (!env.AUTO_REPLY_ENABLED) {
        return;
      }

      if (!isRecipientPermitted(parsed.from)) {
        logger.warn(
          {
            event: 'whatsapp.autoreply.skipped',
            requestId,
            messageId: parsed.id,
            to: maskedFrom,
            reason: 'recipient_not_permitted',
          },
          'Skipping auto-reply: sender is not in ALLOWED_TEST_NUMBERS'
        );
        return;
      }

      await sendAutoReply(parsed, phoneNumberId, requestId);
    }

    async function sendAutoReply(
      parsed: ParsedIncomingMessage,
  phoneNumberId?: string,
      requestId?: string
    ): Promise<void> {
      const maskedTo = maskPhoneNumber(parsed.from);

      try {
        const normalizedText = parsed.preview.trim().toLowerCase();

        if (normalizedText === '/menu' || normalizedText === 'menu') {
          const response = await metaGraphApi.sendInteractiveButtons(
            parsed.from,
            'WhatsApp Cloud API Testing Platform: choose a test action below.',
            [
              { id: 'test_ping', title: 'Ping Test' },
              { id: 'test_status', title: 'Check Status' },
            ],
            {
              headerText: 'Interactive Test Menu',
              footerText: 'Reply or tap a button',
              phoneNumberId,
            }
          );

          const outboundId = response.messages?.[0]?.id ?? `out_${Date.now()}`;
          await redisService.recordMessage(parsed.from, {
            id: outboundId,
            direction: 'outbound',
            type: 'interactive:button',
            preview: '[Interactive Menu Sent]',
            timestamp: String(Math.floor(Date.now() / 1000)),
            status: 'sent',
          });

          logger.info(
            {
              event: 'whatsapp.autoreply.sent',
              requestId,
              triggerMessageId: parsed.id,
              messageId: outboundId,
              to: maskedTo,
              type: 'interactive:button',
            },
            'Automatic WhatsApp menu reply sent'
          );
          return;
        }

        const replyBody = parsed.interactiveReplyId
          ? `Received your selection: "${parsed.interactiveReplyTitle}" (id: ${parsed.interactiveReplyId})`
          : `Welcome to PayYantra: Future of Intelligent Orchestration`;

        const response = await metaGraphApi.sendTextMessage(parsed.from, replyBody, {
          phoneNumberId,
        });

        const outboundId = response.messages?.[0]?.id ?? `out_${Date.now()}`;
        await redisService.recordMessage(parsed.from, {
          id: outboundId,
          direction: 'outbound',
          type: 'text',
          preview: replyBody,
          timestamp: String(Math.floor(Date.now() / 1000)),
          status: 'sent',
        });

        logger.info(
          {
            event: 'whatsapp.autoreply.sent',
            requestId,
            triggerMessageId: parsed.id,
            messageId: outboundId,
            to: maskedTo,
            type: 'text',
          },
          'Automatic WhatsApp reply sent'
        );
      } catch (err) {
        logger.error(
          {
            event: 'whatsapp.autoreply.failed',
            requestId,
            triggerMessageId: parsed.id,
            to: maskedTo,
            error: formatErrorForLog(err),
          },
          'Failed to send auto-reply'
        );
      }
    }
