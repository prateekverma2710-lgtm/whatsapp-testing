import { env, normalizePhoneNumber } from '../config/env';
import type {
  WebhookIncomingMessage,
  WebhookMessageStatus,
  WebhookPayload,
} from '../types/whatsapp';
import { logger } from '../utils/logger';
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

export async function processWebhookPayload(payload: WebhookPayload): Promise<void> {
  if (payload.object !== 'whatsapp_business_account' || !payload.entry) {
    return;
  }

  for (const entry of payload.entry) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      const phoneNumberId =
        value.metadata?.phone_number_id || env.META_PHONE_NUMBER_ID;
      const contactName = value.contacts?.[0]?.profile?.name;

      if (value.statuses) {
        for (const status of value.statuses) {
          await handleStatusUpdate(status);
        }
      }

      if (value.messages) {
        for (const rawMsg of value.messages) {
          await handleIncomingMessage(rawMsg, phoneNumberId, contactName);
        }
      }
    }
  }
}

async function handleStatusUpdate(status: WebhookMessageStatus): Promise<void> {
  const lockKey = `status:${status.id}:${status.status}:${status.timestamp}`;
  const isNew = await redisService.acquireEventLock(lockKey);
  if (!isNew) {
    logger.debug({ messageId: status.id, status: status.status }, 'Duplicate status event ignored');
    return;
  }

  if (status.status === 'failed') {
    logger.warn(
      {
        messageId: status.id,
        recipientId: status.recipient_id,
        errors: status.errors,
      },
      'WhatsApp message delivery failed'
    );
  } else {
    logger.info(
      {
        messageId: status.id,
        recipientId: status.recipient_id,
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
  contactName?: string
): Promise<void> {
  const lockKey = `msg:${rawMsg.id}`;
  const isNew = await redisService.acquireEventLock(lockKey);
  if (!isNew) {
    logger.debug({ messageId: rawMsg.id }, 'Duplicate incoming message ignored');
    return;
  }

  const parsed = parseIncomingMessage(rawMsg);

  logger.info(
    {
      messageId: parsed.id,
      from: parsed.from,
      type: parsed.type,
      preview: parsed.preview,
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
        { messageId: parsed.id, err: err instanceof Error ? err.message : err },
        'Failed to mark incoming message as read'
      );
    }
  }

  if (!env.AUTO_REPLY_ENABLED) {
    return;
  }

  if (!isRecipientPermitted(parsed.from)) {
    logger.warn(
      { from: parsed.from },
      'Skipping auto-reply: sender is not in ALLOWED_TEST_NUMBERS'
    );
    return;
  }

  await sendAutoReply(parsed, phoneNumberId);
}

async function sendAutoReply(
  parsed: ParsedIncomingMessage,
  phoneNumberId?: string
): Promise<void> {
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
      return;
    }

    const replyBody = parsed.interactiveReplyId
      ? `Received your selection: "${parsed.interactiveReplyTitle}" (id: ${parsed.interactiveReplyId})`
      : `Echo from WhatsApp Testing Platform (${parsed.type}): ${parsed.preview}`;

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
  } catch (err) {
    logger.error(
      {
        to: parsed.from,
        err: err instanceof Error ? err.message : err,
      },
      'Failed to send auto-reply'
    );
  }
}
