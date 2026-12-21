import { normalizePhoneNumber } from '../config/env';
import type { WebhookIncomingMessage } from '../types/whatsapp';

export interface ParsedIncomingMessage {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  preview: string;
  textBody?: string;
  contextMessageId?: string;
  interactiveReplyId?: string;
  interactiveReplyTitle?: string;
}

/**
 * Parses a raw Meta webhook message object into a normalized structure covering
 * plain text (including Meta Icebreakers), interactive button/list replies,
 * and quick-reply template buttons.
 */
export function parseIncomingMessage(
  msg: WebhookIncomingMessage
): ParsedIncomingMessage {
  const from = normalizePhoneNumber(msg.from);

  if (msg.type === 'text' && msg.text?.body !== undefined) {
    return {
      id: msg.id,
      from,
      timestamp: msg.timestamp,
      type: 'text',
      preview: msg.text.body,
      textBody: msg.text.body,
      ...(msg.context?.id ? { contextMessageId: msg.context.id } : {}),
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
        ...(msg.context?.id ? { contextMessageId: msg.context.id } : {}),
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
        ...(msg.context?.id ? { contextMessageId: msg.context.id } : {}),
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
      ...(msg.context?.id ? { contextMessageId: msg.context.id } : {}),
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
    ...(msg.context?.id ? { contextMessageId: msg.context.id } : {}),
  };
}
