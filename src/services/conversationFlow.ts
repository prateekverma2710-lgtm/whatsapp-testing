import { env } from '../config/env';
import type { SendMessageResponse } from '../types/whatsapp';
import { MetaApiError } from '../utils/errors';
import { formatErrorForLog, logger, maskPhoneNumber } from '../utils/logger';
import type { ConversationIntent } from './intentDetector';
import { metaGraphApi } from './metaGraphApi';
import { isRecipientPermitted } from './recipientPolicy';
import { redisService } from './redis';
import {
  generateConversationResponses,
  type OutgoingConversationAction,
} from './responseGenerator';
import type { ParsedIncomingMessage } from './webhookParser';

const CUSTOMER_SERVICE_WINDOW_SECONDS = 24 * 60 * 60;

// Meta error codes for closed 24-hour customer service window or recipient/policy rejection.
// Free-form messages rejected with these codes must never be retried.
const NON_RETRYABLE_POLICY_OR_WINDOW_CODES = new Set([131047, 131026, 131031, 131051, 130472]);

export interface ConversationTurnInput {
  parsed: ParsedIncomingMessage;
  intent: ConversationIntent;
  metaPrompts: readonly string[];
  matchedPrompt?: string;
  matchedPromptId?: string;
  phoneNumberId?: string;
  contactName?: string;
  requestId?: string;
}

export type ConversationTurnStatus =
  | 'processed'
  | 'skipped_disabled'
  | 'skipped_policy'
  | 'skipped_window'
  | 'failed';

/**
 * Checks whether the incoming customer message timestamp falls within WhatsApp's
 * 24-hour customer service window for free-form replies.
 */
export function isWithinCustomerServiceWindow(
  messageTimestampSeconds: string,
  nowMs = Date.now()
): boolean {
  const tsSeconds = Number(messageTimestampSeconds);
  if (!Number.isFinite(tsSeconds) || tsSeconds <= 0) {
    return true;
  }
  const ageSeconds = nowMs / 1000 - tsSeconds;
  return ageSeconds <= CUSTOMER_SERVICE_WINDOW_SECONDS;
}

async function dispatchOutgoingAction(
  recipient: string,
  action: OutgoingConversationAction,
  phoneNumberId?: string
): Promise<SendMessageResponse> {
  if (action.kind === 'interactive_buttons') {
    return metaGraphApi.sendInteractiveButtons(recipient, action.bodyText, action.buttons, {
      phoneNumberId,
    });
  }

  if (action.kind === 'interactive_list') {
    return metaGraphApi.sendInteractiveList(
      recipient,
      action.bodyText,
      action.buttonLabel,
      action.sections,
      { phoneNumberId }
    );
  }

  return metaGraphApi.sendTextMessage(recipient, action.body, {
    phoneNumberId,
  });
}

/**
 * Orchestrates policy checks, 24-hour window validation, response generation,
 * ordered message dispatch, and Redis conversation history persistence.
 */
export async function handleConversationTurn(
  input: ConversationTurnInput
): Promise<ConversationTurnStatus> {
  const {
    parsed,
    intent,
    metaPrompts,
    matchedPrompt,
    matchedPromptId,
    phoneNumberId,
    contactName,
    requestId,
  } = input;
  const maskedTo = maskPhoneNumber(parsed.from);

  if (!env.AUTO_REPLY_ENABLED) {
    return 'skipped_disabled';
  }

  if (!isRecipientPermitted(parsed.from)) {
    logger.warn(
      {
        event: 'whatsapp.autoreply.skipped',
        requestId,
        messageId: parsed.id,
        to: maskedTo,
        intent,
        reason: 'recipient_not_permitted',
      },
      'Skipping auto-reply: sender is not in ALLOWED_TEST_NUMBERS'
    );
    return 'skipped_policy';
  }

  if (!isWithinCustomerServiceWindow(parsed.timestamp)) {
    logger.warn(
      {
        event: 'whatsapp.autoreply.skipped',
        requestId,
        messageId: parsed.id,
        to: maskedTo,
        intent,
        reason: 'customer_service_window_expired',
      },
      'Skipping free-form auto-reply: outside 24-hour customer service window'
    );
    return 'skipped_window';
  }

  let actions: OutgoingConversationAction[];
  try {
    actions = await generateConversationResponses({
      parsed,
      intent,
      metaPrompts,
      matchedPrompt,
      matchedPromptId,
      contactName,
      requestId,
    });
  } catch (err) {
    logger.error(
      {
        event: 'whatsapp.autoreply.generation_failed',
        requestId,
        triggerMessageId: parsed.id,
        to: maskedTo,
        intent,
        error: formatErrorForLog(err),
      },
      'Failed to generate conversation responses'
    );
    return 'failed';
  }

  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    if (!action) continue;

    try {
      const response = await dispatchOutgoingAction(parsed.from, action, phoneNumberId);
      const outboundId = response.messages?.[0]?.id ?? `out_${Date.now()}_${index}`;

      await redisService.recordMessage(parsed.from, {
        id: outboundId,
        direction: 'outbound',
        type: action.recordType,
        preview: action.preview,
        timestamp: String(Math.floor(Date.now() / 1000)),
        status: 'sent',
        ...(action.kind === 'interactive_buttons'
          ? {
              interactiveDetails: {
                type: 'button',
                bodyText: action.bodyText,
                buttons: action.buttons,
              },
            }
          : {}),
        ...(action.kind === 'interactive_list'
          ? {
              interactiveDetails: {
                type: 'list',
                bodyText: action.bodyText,
                buttons: action.sections.flatMap((s) =>
                  s.rows.map((r) => ({ id: r.id, title: r.title }))
                ),
              },
            }
          : {}),
      });

      logger.info(
        {
          event: 'whatsapp.autoreply.sent',
          requestId,
          triggerMessageId: parsed.id,
          messageId: outboundId,
          to: maskedTo,
          intent,
          step: index + 1,
          totalSteps: actions.length,
          type: action.recordType,
        },
        'Automatic WhatsApp reply sent'
      );
    } catch (err) {
      const isWindowOrPolicyRejection =
        err instanceof MetaApiError &&
        err.metaErrorCode !== undefined &&
        NON_RETRYABLE_POLICY_OR_WINDOW_CODES.has(err.metaErrorCode);

      logger.error(
        {
          event: isWindowOrPolicyRejection
            ? 'whatsapp.autoreply.policy_or_window_rejected'
            : 'whatsapp.autoreply.failed',
          requestId,
          triggerMessageId: parsed.id,
          to: maskedTo,
          intent,
          step: index + 1,
          totalSteps: actions.length,
          error: formatErrorForLog(err),
        },
        isWindowOrPolicyRejection
          ? 'Meta rejected free-form reply due to 24-hour window or messaging policy; aborting remaining steps'
          : 'Failed to send auto-reply'
      );

      if (err instanceof MetaApiError && err.metaErrorCode === 131047) {
        return 'skipped_window';
      }
      if (isWindowOrPolicyRejection) {
        return 'skipped_policy';
      }
      return 'failed';
    }
  }

  return 'processed';
}
