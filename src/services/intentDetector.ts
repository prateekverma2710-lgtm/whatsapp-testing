import crypto from 'crypto';
import {
  ADDITIONAL_OPTION_IDS,
  COLLECTION_PERIOD_IDS,
  LANGUAGE_OPTION_IDS,
  LANGUAGE_PACKS,
  MAIN_MENU_OPTION_IDS,
  NAVIGATION_OPTION_IDS,
  OTP_ACTION_IDS,
  WELCOME_MESSAGES,
} from '../config/languages';
import type {
  CollectionPeriodId,
  ConversationFlowState,
  SupportedLanguage,
} from '../types/whatsapp';
import type { ParsedIncomingMessage } from './webhookParser';

export type ConversationIntent =
  | 'GREETING'
  | 'SELECT_LANGUAGE'
  | 'SELECT_MENU_OPTION'
  | 'OTP_RESEND'
  | 'OTP_INPUT'
  | 'SELECT_COLLECTION_PERIOD'
  | 'NAVIGATE'
  | 'NAV_BACK'
  | 'META_ICEBREAKER'
  | 'STALE_INTERACTIVE_SELECTION'
  | 'INVALID_SELECTION'
  | 'FALLBACK';

export const DEFAULT_GREETING_TRIGGERS: readonly string[] = [
  'hi',
  'hey',
  'hello',
  'namaste',
];

const BACK_TRIGGERS = new Set(['back', 'go back', 'previous', 'वापस', 'पीछे']);

export interface IntentDetectionResult {
  intent: ConversationIntent;
  source:
    | 'button_id'
    | 'button_title'
    | 'text'
    | 'otp_input'
    | 'stale_session'
    | 'invalid_selection'
    | 'fallback';
  selectedOptionId?: string;
  selectedLanguage?: SupportedLanguage;
  selectedPeriod?: CollectionPeriodId;
  matchedPrompt?: string;
  matchedPromptId?: string;
  normalizedInput?: string;
}

export interface SessionIntentContext {
  hasActiveSession: boolean;
  currentState?: ConversationFlowState;
  validInteractiveMessageIds?: readonly string[];
}

export function normalizeMatchText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function buildMetaPromptId(prompt: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(normalizeMatchText(prompt))
    .digest('hex')
    .slice(0, 12);
  return `META_IB_${hash}`;
}

const LANGUAGE_BY_ID = new Map<string, SupportedLanguage>([
  [LANGUAGE_OPTION_IDS.EN, 'en'],
  [LANGUAGE_OPTION_IDS.HI, 'hi'],
]);

const LANGUAGE_BY_TITLE = new Map<string, SupportedLanguage>([
  ...WELCOME_MESSAGES.languageOptions.map(
    (opt) =>
      [
        normalizeMatchText(opt.title),
        opt.id === LANGUAGE_OPTION_IDS.HI ? 'hi' : 'en',
      ] as [string, SupportedLanguage]
  ),
  ['हिन्दी', 'hi'],
  ['हिंदी', 'hi'],
]);

const MENU_BY_ID = new Set<string>([
  MAIN_MENU_OPTION_IDS.COLLECTION,
  MAIN_MENU_OPTION_IDS.SETTLEMENT,
  MAIN_MENU_OPTION_IDS.ALL_OPTIONS,
  ADDITIONAL_OPTION_IDS.COMPANY_INFO,
  ADDITIONAL_OPTION_IDS.SUPPORT,
]);

function stripLeadingSymbols(value: string): string {
  return value.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

const MENU_BY_TITLE = new Map<string, string>();
for (const pack of Object.values(LANGUAGE_PACKS)) {
  for (const opt of [...pack.mainMenuOptions, ...pack.additionalOptions]) {
    if (MENU_BY_ID.has(opt.id)) {
      MENU_BY_TITLE.set(normalizeMatchText(opt.title), opt.id);
      MENU_BY_TITLE.set(normalizeMatchText(stripLeadingSymbols(opt.title)), opt.id);
    }
  }
}

const PERIOD_BY_ID = new Set<string>(COLLECTION_PERIOD_IDS);
const PERIOD_BY_TITLE = new Map<string, CollectionPeriodId>();
for (const pack of Object.values(LANGUAGE_PACKS)) {
  for (const opt of pack.collectionPeriodOptions) {
    PERIOD_BY_TITLE.set(normalizeMatchText(opt.title), opt.id);
    PERIOD_BY_TITLE.set(normalizeMatchText(stripLeadingSymbols(opt.title)), opt.id);
  }
}

const NAV_BY_ID = new Set<string>([
  NAVIGATION_OPTION_IDS.CHANGE_OPTIONS,
  NAVIGATION_OPTION_IDS.MAIN_MENU,
]);

const NAV_BY_TITLE = new Map<string, string>();
for (const pack of Object.values(LANGUAGE_PACKS)) {
  NAV_BY_TITLE.set(
    normalizeMatchText(pack.navChangeOptionsTitle),
    NAVIGATION_OPTION_IDS.CHANGE_OPTIONS
  );
  NAV_BY_TITLE.set(
    normalizeMatchText(stripLeadingSymbols(pack.navChangeOptionsTitle)),
    NAVIGATION_OPTION_IDS.CHANGE_OPTIONS
  );
  NAV_BY_TITLE.set(
    normalizeMatchText(pack.navMainMenuTitle),
    NAVIGATION_OPTION_IDS.MAIN_MENU
  );
  NAV_BY_TITLE.set(
    normalizeMatchText(stripLeadingSymbols(pack.navMainMenuTitle)),
    NAVIGATION_OPTION_IDS.MAIN_MENU
  );
}

const RESEND_TITLES = new Set<string>([
  'resend',
  'resend otp',
  ...Object.values(LANGUAGE_PACKS).flatMap((pack) => [
    normalizeMatchText(pack.otpResendButtonTitle),
    normalizeMatchText(stripLeadingSymbols(pack.otpResendButtonTitle)),
  ]),
]);

function resolveOptionIdIntent(
  rawId: string,
  source: 'button_id' | 'button_title' | 'text',
  normalizedInput: string
): IntentDetectionResult | null {
  const upper = rawId.trim().toUpperCase();

  const lang = LANGUAGE_BY_ID.get(upper);
  if (lang) {
    return {
      intent: 'SELECT_LANGUAGE',
      source,
      selectedOptionId: upper,
      selectedLanguage: lang,
      normalizedInput,
    };
  }

  if (MENU_BY_ID.has(upper)) {
    return {
      intent: 'SELECT_MENU_OPTION',
      source,
      selectedOptionId: upper,
      normalizedInput,
    };
  }

  if (PERIOD_BY_ID.has(upper)) {
    return {
      intent: 'SELECT_COLLECTION_PERIOD',
      source,
      selectedOptionId: upper,
      selectedPeriod: upper as CollectionPeriodId,
      normalizedInput,
    };
  }

  if (upper === OTP_ACTION_IDS.RESEND) {
    return {
      intent: 'OTP_RESEND',
      source,
      selectedOptionId: upper,
      normalizedInput,
    };
  }

  if (NAV_BY_ID.has(upper)) {
    return {
      intent: 'NAVIGATE',
      source,
      selectedOptionId: upper,
      normalizedInput,
    };
  }

  return null;
}

function resolveTitleIntent(
  rawTitle: string,
  source: 'button_title' | 'text'
): IntentDetectionResult | null {
  const normalized = normalizeMatchText(rawTitle);

  const lang = LANGUAGE_BY_TITLE.get(normalized);
  if (lang) {
    return {
      intent: 'SELECT_LANGUAGE',
      source,
      selectedOptionId: lang === 'hi' ? LANGUAGE_OPTION_IDS.HI : LANGUAGE_OPTION_IDS.EN,
      selectedLanguage: lang,
      normalizedInput: normalized,
    };
  }

  const menuId = MENU_BY_TITLE.get(normalized);
  if (menuId) {
    return {
      intent: 'SELECT_MENU_OPTION',
      source,
      selectedOptionId: menuId,
      normalizedInput: normalized,
    };
  }

  const periodId = PERIOD_BY_TITLE.get(normalized);
  if (periodId) {
    return {
      intent: 'SELECT_COLLECTION_PERIOD',
      source,
      selectedOptionId: periodId,
      selectedPeriod: periodId,
      normalizedInput: normalized,
    };
  }

  if (RESEND_TITLES.has(normalized)) {
    return {
      intent: 'OTP_RESEND',
      source,
      selectedOptionId: OTP_ACTION_IDS.RESEND,
      normalizedInput: normalized,
    };
  }

  const navId = NAV_BY_TITLE.get(normalized);
  if (navId) {
    return {
      intent: 'NAVIGATE',
      source,
      selectedOptionId: navId,
      normalizedInput: normalized,
    };
  }

  return null;
}

/**
 * Detects customer intent from interactive reply IDs/titles, text commands,
 * OTP input, and native Meta Icebreakers. Stale interactive taps from expired
 * sessions are flagged as STALE_INTERACTIVE_SELECTION.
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
        selectedOptionId: parsed.interactiveReplyId,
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
    const upperId = parsed.interactiveReplyId.trim().toUpperCase();
    const resolvedById = resolveOptionIdIntent(upperId, 'button_id', upperId);
    if (resolvedById) {
      return resolvedById;
    }

    const matchedPrompt = promptById.get(upperId);
    if (matchedPrompt) {
      return {
        intent: 'META_ICEBREAKER',
        source: 'button_id',
        selectedOptionId: buildMetaPromptId(matchedPrompt),
        matchedPrompt,
        matchedPromptId: buildMetaPromptId(matchedPrompt),
        normalizedInput: upperId,
      };
    }
  }

  if (parsed.interactiveReplyTitle) {
    const resolvedByTitle = resolveTitleIntent(parsed.interactiveReplyTitle, 'button_title');
    if (resolvedByTitle) {
      return resolvedByTitle;
    }

    const normalizedTitle = normalizeMatchText(parsed.interactiveReplyTitle);
    const matchedPrompt = promptByNormalizedText.get(normalizedTitle);
    if (matchedPrompt) {
      return {
        intent: 'META_ICEBREAKER',
        source: 'button_title',
        selectedOptionId: buildMetaPromptId(matchedPrompt),
        matchedPrompt,
        matchedPromptId: buildMetaPromptId(matchedPrompt),
        normalizedInput: normalizedTitle,
      };
    }

    if (isInteractiveSelection) {
      return {
        intent: 'INVALID_SELECTION',
        source: 'invalid_selection',
        selectedOptionId: parsed.interactiveReplyId,
        normalizedInput: normalizedTitle,
      };
    }
  }

  if (parsed.type === 'text' && parsed.textBody !== undefined) {
    const normalizedBody = normalizeMatchText(parsed.textBody);

    const greetingSet = new Set(greetingTriggers.map(normalizeMatchText));
    if (greetingSet.has(normalizedBody)) {
      return {
        intent: 'GREETING',
        source: 'text',
        normalizedInput: normalizedBody,
      };
    }

    if (BACK_TRIGGERS.has(normalizedBody)) {
      return {
        intent: 'NAV_BACK',
        source: 'text',
        normalizedInput: normalizedBody,
      };
    }

    const resolvedTextAction = resolveTitleIntent(parsed.textBody, 'text');
    if (resolvedTextAction) {
      return resolvedTextAction;
    }

    if (sessionContext?.currentState === 'OTP_PENDING') {
      return {
        intent: 'OTP_INPUT',
        source: 'otp_input',
        normalizedInput: '[REDACTED_OTP]',
      };
    }

    const matchedPrompt = promptByNormalizedText.get(normalizedBody);
    if (matchedPrompt) {
      return {
        intent: 'META_ICEBREAKER',
        source: 'text',
        selectedOptionId: buildMetaPromptId(matchedPrompt),
        matchedPrompt,
        matchedPromptId: buildMetaPromptId(matchedPrompt),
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
