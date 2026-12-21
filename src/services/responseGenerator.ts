import type { InteractiveListSection } from '../types/whatsapp';
import { buildMetaPromptId, type ConversationIntent } from './intentDetector';
import { payyantraService, type PayYantraService } from './payyantraService';
import type { ParsedIncomingMessage } from './webhookParser';

export const PAYYANTRA_WELCOME_MESSAGE =
  'Welcome to PayYantra: Future of Intelligent Orchestration!';
export const PAYYANTRA_OPTIONS_BODY = 'Please choose an option below:';
export const STALE_SESSION_EXPIRED_MESSAGE =
  'Your previous session has ended, so that earlier option is no longer active.\nWelcome to PayYantra: Future of Intelligent Orchestration!';

const MAX_REPLY_BUTTONS = 3;
const MAX_REPLY_BUTTON_TITLE_LENGTH = 20;
const MAX_LIST_ROWS = 10;
const MAX_LIST_TITLE_LENGTH = 24;
const MAX_LIST_DESCRIPTION_LENGTH = 72;

export type OutgoingConversationAction =
  | {
    kind: 'text';
    body: string;
    recordType: 'text';
    preview: string;
  }
  | {
    kind: 'interactive_buttons';
    bodyText: string;
    buttons: Array<{ id: string; title: string }>;
    recordType: 'interactive:button';
    preview: string;
  }
  | {
    kind: 'interactive_list';
    bodyText: string;
    buttonLabel: string;
    sections: InteractiveListSection[];
    recordType: 'interactive:list';
    preview: string;
  };

export interface ResponseGenerationInput {
  parsed: ParsedIncomingMessage;
  intent: ConversationIntent;
  metaPrompts: readonly string[];
  matchedPrompt?: string;
  matchedPromptId?: string;
  contactName?: string;
  requestId?: string;
}

function buildInteractiveActionFromMetaPrompts(
  metaPrompts: readonly string[]
): OutgoingConversationAction | null {
  const prompts = metaPrompts.map((p) => p.trim()).filter((p) => p.length > 0);
  if (prompts.length === 0) {
    return null;
  }

  const fitsReplyButtons =
    prompts.length <= MAX_REPLY_BUTTONS &&
    prompts.every((p) => p.length <= MAX_REPLY_BUTTON_TITLE_LENGTH);

  if (fitsReplyButtons) {
    const buttons = prompts.map((prompt) => ({
      id: buildMetaPromptId(prompt),
      title: prompt,
    }));

    return {
      kind: 'interactive_buttons',
      bodyText: PAYYANTRA_OPTIONS_BODY,
      buttons,
      recordType: 'interactive:button',
      preview: `[Interactive Buttons: ${prompts.join(' | ')}]`,
    };
  }

  const boundedPrompts = prompts.slice(0, MAX_LIST_ROWS);
  const rows = boundedPrompts.map((prompt, index) => {
    const id = buildMetaPromptId(prompt);
    if (prompt.length <= MAX_LIST_TITLE_LENGTH) {
      return { id, title: prompt };
    }
    return {
      id,
      title: `Option ${index + 1}`,
      description: prompt.slice(0, MAX_LIST_DESCRIPTION_LENGTH),
    };
  });

  return {
    kind: 'interactive_list',
    bodyText: PAYYANTRA_OPTIONS_BODY,
    buttonLabel: 'Select Option',
    sections: [
      {
        title: 'Options',
        rows,
      },
    ],
    recordType: 'interactive:list',
    preview: `[Interactive List: ${boundedPrompts.join(' | ')}]`,
  };
}

/**
 * Generates the ordered sequence of WhatsApp responses for a detected intent
 * using only Icebreaker prompts fetched from Meta Suite.
 */
export async function generateConversationResponses(
  input: ResponseGenerationInput,
  backendService: PayYantraService = payyantraService
): Promise<OutgoingConversationAction[]> {
  const {
    parsed,
    intent,
    metaPrompts,
    matchedPrompt,
    matchedPromptId,
    contactName,
    requestId,
  } = input;

  if (intent === 'GREETING') {
    const actions: OutgoingConversationAction[] = [
      {
        kind: 'text',
        body: PAYYANTRA_WELCOME_MESSAGE,
        recordType: 'text',
        preview: PAYYANTRA_WELCOME_MESSAGE,
      },
    ];

    const interactiveAction = buildInteractiveActionFromMetaPrompts(metaPrompts);
    if (interactiveAction) {
      actions.push(interactiveAction);
    }

    return actions;
  }

  if (intent === 'STALE_INTERACTIVE_SELECTION') {
    const actions: OutgoingConversationAction[] = [
      {
        kind: 'text',
        body: STALE_SESSION_EXPIRED_MESSAGE,
        recordType: 'text',
        preview: STALE_SESSION_EXPIRED_MESSAGE,
      },
    ];

    const interactiveAction = buildInteractiveActionFromMetaPrompts(metaPrompts);
    if (interactiveAction) {
      actions.push(interactiveAction);
    }

    return actions;
  }

  if (intent === 'ICEBREAKER_SELECTION' && matchedPrompt) {
    const result = await backendService.resolveOptionResponse({
      customerPhone: parsed.from,
      customerName: contactName,
      messageId: parsed.id,
      prompt: matchedPrompt,
      promptId: matchedPromptId,
      selectedOptionId: parsed.interactiveReplyId ?? matchedPromptId,
      selectedOptionTitle: parsed.interactiveReplyTitle ?? matchedPrompt,
      rawText: parsed.textBody,
      requestId,
    });

    return [
      {
        kind: 'text',
        body: result.replyText,
        recordType: 'text',
        preview: result.replyText,
      },
    ];
  }

  return [
    {
      kind: 'text',
      body: PAYYANTRA_WELCOME_MESSAGE,
      recordType: 'text',
      preview: PAYYANTRA_WELCOME_MESSAGE,
    },
  ];
}
