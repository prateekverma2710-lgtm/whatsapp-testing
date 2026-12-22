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
    const currentState = sessionCheck.state;

    // Guard against stale out-of-order webhook deliveries for an existing session
    if (currentState?.lastIncomingMessageTimestamp) {
      const incomingTs = Number(parsed.timestamp);
      const lastTs = Number(currentState.lastIncomingMessageTimestamp);
      if (Number.isFinite(incomingTs) && Number.isFinite(lastTs) && incomingTs < lastTs) {
        logger.warn(
          {
            event: 'whatsapp.message.out_of_order_ignored',
            requestId,
            sessionId: currentState.sessionId,
            messageId: parsed.id,
            from: maskedFrom,
          },
          'Ignoring out-of-order older incoming message'
        );
        return;
      }
    }

    const intentContext = {
      hasActiveSession: sessionCheck.active,
      currentState: currentState?.conversationState,
      validInteractiveMessageIds: currentState?.interactiveMessageIds,
    };

    let metaPrompts: string[] = [];
    let detection = detectIntent(parsed, metaPrompts, undefined, intentContext);

    if (!sessionCheck.active && detection.intent !== 'GREETING') {
      logger.info(
        {
          event: 'whatsapp.session.ignored_no_greeting',
          requestId,
          from: maskedFrom,
          messageId: parsed.id,
          messageType: parsed.type,
          intent: detection.intent,
        },
        'Ignoring message without active session: waiting for hi/hey/hello/namaste'
      );
      return;
    }

    if (
      sessionCheck.active &&
      (detection.intent === 'FALLBACK' || detection.intent === 'INVALID_SELECTION')
    ) {
      metaPrompts = await getMetaIcebreakerPrompts(phoneNumberId, requestId);
      if (metaPrompts.length > 0) {
        detection = detectIntent(parsed, metaPrompts, undefined, intentContext);
      }
    }

    // If customer greets ("Hi" / "Hey" / "Hello" / "Namaste") during an existing session,
    // cleanly reset the previous session so a fresh session begins.
    if (detection.intent === 'GREETING' && currentState) {
      await redisService.killSession(parsed.from, currentState);
    }

    const selectedOptionId = detection.selectedOptionId ?? parsed.interactiveReplyId;
    const selectedOptionTitle =
      parsed.interactiveReplyTitle ?? detection.matchedPrompt;
    const safePreview =
      detection.intent === 'OTP_INPUT' ? '[OTP_SUBMITTED]' : parsed.preview;

    const sessionState = await redisService.recordMessage(
      parsed.from,
      {
        id: parsed.id,
        direction: 'inbound',
        type: parsed.type,
        preview: safePreview,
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

    logger.info(
      {
        event: 'webhook.message.received',
        requestId,
        sessionId: sessionState.sessionId,
        from: maskedFrom,
        messageId: parsed.id,
        messageType: parsed.type,
        selectedOptionId,
        intent: detection.intent,
        previousState: currentState?.conversationState ?? null,
        newState: sessionState.conversationState ?? 'WELCOME',
      },
      'Incoming WhatsApp message received'
    );

    if (env.MARK_INCOMING_AS_READ && phoneNumberId) {
      try {
        await metaGraphApi.markMessageAsRead(parsed.id, phoneNumberId);
      } catch (err) {
        logger.warn(
          {
            event: 'whatsapp.message.read_receipt_failed',
            requestId,
            sessionId: sessionState.sessionId,
            messageId: parsed.id,
            error: formatErrorForLog(err),
          },
          'Failed to mark incoming message as read'
        );
      }
    }

    const finalStatus = await handleConversationTurn({
      parsed,
      detection,
      sessionState,
      phoneNumberId,
      contactName,
      requestId,
    });

    const latestState = await redisService
      .updateMessageProcessingStatus(parsed.from, parsed.id, finalStatus, detection.intent)
      .catch((err) => {
        logger.warn(
          {
            event: 'whatsapp.message.status_persist_failed',
            requestId,
            sessionId: sessionState.sessionId,
            messageId: parsed.id,
            processingStatus: finalStatus,
            error: formatErrorForLog(err),
          },
          'Failed to update incoming message processing status in Redis'
        );
        return null;
      });

    logger.info(
      {
        event: 'webhook.message.processed',
        requestId,
        sessionId: sessionState.sessionId,
        from: maskedFrom,
        messageId: parsed.id,
        messageType: parsed.type,
        selectedOptionId,
        intent: detection.intent,
        previousState: currentState?.conversationState ?? null,
        newState: latestState?.conversationState ?? sessionState.conversationState ?? 'WELCOME',
        processingStatus: finalStatus,
      },
      'Incoming WhatsApp message processed'
    );
  });
}
