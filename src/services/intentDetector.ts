import crypto from 'crypto';
import type { ParsedIncomingMessage } from './webhookParser';

export type ConversationIntent =
  | 'GREETING'
  | 'ICEBREAKER_SELECTION'
  | 'STALE_INTERACTIVE_SELECTION'
  | 'FALLBACK';

export const DEFAULT_GREETING_TRIGGERS: readonly string[] = [
  'hi',
  'hello',
  'hey',
  'hii',
  'helo',
  'namaste',
  'start',
  'menu',
  '/menu',
];

export interface IntentDetectionResult {
  intent: ConversationIntent;
  source: 'button_id' | 'button_title' | 'text' | 'stale_session' | 'fallback';
  normalizedInput?: string;
  matchedPrompt?: string;
  matchedPromptId?: string;
}

export interface SessionIntentContext {
  hasActiveSession: boolean;
  validInteractiveMessageIds?: readonly string[];
}

/**
 * Normalizes text for exact, case-insensitive matching by collapsing
 * consecutive whitespace and trimming leading/trailing spaces.
 */
export function normalizeMatchText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Generates a deterministic button/list option ID for a Meta Suite icebreaker prompt.
 */
export function buildMetaPromptId(prompt: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(normalizeMatchText(prompt))
    .digest('hex')
    .slice(0, 12);
  return `META_IB_${hash}`;
}

/**
 * Detects user intent exclusively against Meta Suite icebreaker prompts and
 * configured greetings. Interactive replies from expired/previous sessions are
 * flagged as STALE_INTERACTIVE_SELECTION so old chat buttons cannot return results.
 */
export function detectIntent(
  parsed: ParsedIncomingMessage,
  metaPrompts: readonly string[] = [],
  greetingTriggers: readonly string[] = DEFAULT_GREETING_TRIGGERS,
  sessionContext?: SessionIntentContext
): IntentDetectionResult {
  const isInteractiveSelection =
    parsed.type === 'interactive:button_reply' ||
    parsed.type === 'interactive:list_reply' ||
    parsed.type === 'button';

  if (isInteractiveSelection && sessionContext) {
    const validIds = sessionContext.validInteractiveMessageIds ?? [];
    const isStaleBySession = !sessionContext.hasActiveSession;
    const isStaleByContextId =
      parsed.contextMessageId !== undefined && !validIds.includes(parsed.contextMessageId);

    if (isStaleBySession || isStaleByContextId) {
      return {
        intent: 'STALE_INTERACTIVE_SELECTION',
        source: 'stale_session',
        normalizedInput: parsed.interactiveReplyId ?? parsed.interactiveReplyTitle,
      };
    }
  }

  const promptById = new Map<string, string>();
  const promptByNormalizedText = new Map<string, string>();

  for (const rawPrompt of metaPrompts) {
    const prompt = rawPrompt.trim();
    if (!prompt) continue;
    promptById.set(buildMetaPromptId(prompt).toUpperCase(), prompt);
    promptByNormalizedText.set(normalizeMatchText(prompt), prompt);
  }

  if (parsed.interactiveReplyId) {
    const normalizedId = parsed.interactiveReplyId.trim().toUpperCase();
    const matchedPrompt = promptById.get(normalizedId);
    if (matchedPrompt) {
      return {
        intent: 'ICEBREAKER_SELECTION',
        source: 'button_id',
        normalizedInput: normalizedId,
        matchedPrompt,
        matchedPromptId: buildMetaPromptId(matchedPrompt),
      };
    }
  }

  if (parsed.interactiveReplyTitle) {
    const normalizedTitle = normalizeMatchText(parsed.interactiveReplyTitle);
    const matchedPrompt = promptByNormalizedText.get(normalizedTitle);
    if (matchedPrompt) {
      return {
        intent: 'ICEBREAKER_SELECTION',
        source: 'button_title',
        normalizedInput: normalizedTitle,
        matchedPrompt,
        matchedPromptId: buildMetaPromptId(matchedPrompt),
      };
    }
  }

  if (parsed.type === 'text' && parsed.textBody !== undefined) {
    const normalizedBody = normalizeMatchText(parsed.textBody);
    const matchedPrompt = promptByNormalizedText.get(normalizedBody);
    if (matchedPrompt) {
      return {
        intent: 'ICEBREAKER_SELECTION',
        source: 'text',
        normalizedInput: normalizedBody,
        matchedPrompt,
        matchedPromptId: buildMetaPromptId(matchedPrompt),
      };
    }

    const greetingSet = new Set(greetingTriggers.map(normalizeMatchText));
    if (greetingSet.has(normalizedBody)) {
      return {
        intent: 'GREETING',
        source: 'text',
        normalizedInput: normalizedBody,
      };
    }

    return {
      intent: 'FALLBACK',
      source: 'fallback',
      normalizedInput: normalizedBody,
    };
  }

  return {
    intent: 'FALLBACK',
    source: 'fallback',
  };
}
