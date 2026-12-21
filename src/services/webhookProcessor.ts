import { env } from '../config/env';
import type {
  WebhookIncomingMessage,
  WebhookMessageStatus,
  WebhookPayload,
} from '../types/whatsapp';
import { formatErrorForLog, logger, maskPhoneNumber } from '../utils/logger';
import { handleConversationTurn } from './conversationFlow';
import { detectIntent } from './intentDetector';
import { metaGraphApi } from './metaGraphApi';
import { getMetaIcebreakerPrompts } from './metaIcebreakers';
import { redisService } from './redis';
import { parseIncomingMessage } from './webhookParser';

export { parseIncomingMessage, type ParsedIncomingMessage } from './webhookParser';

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

      // Handle delivery status webhooks separately from incoming customer messages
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

  logger.debug(
    {
      event: 'webhook.processing.completed',
      requestId,
      entryCount: payload.entry.length,
      messageCount,
      statusCount,
      durationMs: Date.now() - startedAt,
    },
    'Webhook payload processing completed'
  );
}

async function handleStatusUpdate(
  status: WebhookMessageStatus,
  requestId?: string
): Promise<void> {
  const lockKey = `status:${status.id}:${status.status}`;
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
    logger.debug(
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

  await redisService.withPhoneLock(parsed.from, async () => {
    const sessionCheck = await redisService.getActiveSessionState(parsed.from);
    const metaPrompts = await getMetaIcebreakerPrompts(phoneNumberId, requestId);
    const detection = detectIntent(parsed, metaPrompts, undefined, {
      hasActiveSession: sessionCheck.active,
      validInteractiveMessageIds: sessionCheck.state?.interactiveMessageIds,
    });

    const selectedOptionId = parsed.interactiveReplyId ?? detection.matchedPromptId;
    const selectedOptionTitle = parsed.interactiveReplyTitle ?? detection.matchedPrompt;

    logger.info(
      {
        event: 'whatsapp.message.received',
        requestId,
        messageId: parsed.id,
        from: maskedFrom,
        phoneNumberId,
        type: parsed.type,
        intent: detection.intent,
        intentSource: detection.source,
        selectedOptionId,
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
        intent: detection.intent,
        processingStatus: 'received',
        ...(selectedOptionId ? { selectedOptionId } : {}),
        ...(selectedOptionTitle ? { selectedOptionTitle } : {}),
      },
      contactName,
      phoneNumberId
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

    const finalStatus = await handleConversationTurn({
      parsed,
      intent: detection.intent,
      metaPrompts,
      matchedPrompt: detection.matchedPrompt,
      matchedPromptId: detection.matchedPromptId,
      phoneNumberId,
      contactName,
      requestId,
    });

    await redisService
      .updateMessageProcessingStatus(parsed.from, parsed.id, finalStatus, detection.intent)
      .catch((err) => {
        logger.warn(
          {
            event: 'whatsapp.message.status_persist_failed',
            requestId,
            messageId: parsed.id,
            processingStatus: finalStatus,
            error: formatErrorForLog(err),
          },
          'Failed to update incoming message processing status in Redis'
        );
      });
  });
}
