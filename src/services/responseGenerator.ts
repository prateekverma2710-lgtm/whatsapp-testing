import {
  getLanguagePack,
  NAVIGATION_OPTION_IDS,
  OTP_ACTION_IDS,
  WELCOME_MESSAGES,
} from '../config/languages';
import type { InteractiveListSection, SupportedLanguage } from '../types/whatsapp';

export type OutgoingConversationAction =
  | {
      kind: 'image';
      image: { link?: string; id?: string; caption?: string };
      optional?: boolean;
      recordType: 'image';
      preview: string;
    }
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

function textAction(body: string): OutgoingConversationAction {
  return {
    kind: 'text',
    body,
    recordType: 'text',
    preview: body,
  };
}

const DEFAULT_PAYYANTRA_LOGO_URL =
  'https://whatsapp-testing-a43r.onrender.com/assets/payyantra-logo.png';

export function buildWelcomeLanguageSequence(
  prefixText?: string
): OutgoingConversationAction[] {
  const actions: OutgoingConversationAction[] = [];
  if (prefixText) {
    actions.push(textAction(prefixText));
  }

  actions.push(
    {
      kind: 'image',
      image: {
        link: DEFAULT_PAYYANTRA_LOGO_URL,
        caption: WELCOME_MESSAGES.logoCaption,
      },
      optional: true,
      recordType: 'image',
      preview: `[Logo: ${WELCOME_MESSAGES.logoCaption}]`,
    },
    textAction(WELCOME_MESSAGES.welcomeMessage),
    textAction(WELCOME_MESSAGES.languagePrompt),
    {
      kind: 'interactive_list',
      bodyText: WELCOME_MESSAGES.languageListBody,
      buttonLabel: WELCOME_MESSAGES.languageListButton,
      sections: [
        {
          title: WELCOME_MESSAGES.languageListSectionTitle,
          rows: WELCOME_MESSAGES.languageOptions.map((opt) => ({
            id: opt.id,
            title: opt.title,
            ...(opt.description ? { description: opt.description } : {}),
          })),
        },
      ],
      recordType: 'interactive:list',
      preview: `[Language List: ${WELCOME_MESSAGES.languageOptions.map((o) => o.title).join(' | ')}]`,
    }
  );

  return actions;
}

export function buildMainMenuActions(
  language: SupportedLanguage,
  options?: { includeGreeting?: boolean; prefixText?: string }
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const actions: OutgoingConversationAction[] = [];

  if (options?.prefixText) {
    actions.push(textAction(options.prefixText));
  }

  if (options?.includeGreeting) {
    actions.push(textAction(pack.greetingAfterLanguage));
  }

  actions.push({
    kind: 'interactive_list',
    bodyText: pack.mainMenuBody,
    buttonLabel: pack.mainMenuButtonLabel,
    sections: [
      {
        title: pack.mainMenuSectionTitle,
        rows: pack.mainMenuOptions.map((opt) => ({
          id: opt.id,
          title: opt.title,
          ...(opt.description ? { description: opt.description } : {}),
        })),
      },
    ],
    recordType: 'interactive:list',
    preview: `[Main Menu (${pack.code}): ${pack.mainMenuOptions.map((o) => o.title).join(' | ')}]`,
  });

  return actions;
}

export function buildAdditionalOptionsActions(
  language: SupportedLanguage,
  prefixText?: string
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const actions: OutgoingConversationAction[] = [];
  if (prefixText) {
    actions.push(textAction(prefixText));
  }

  actions.push({
    kind: 'interactive_list',
    bodyText: pack.additionalOptionsBody,
    buttonLabel: pack.additionalOptionsButtonLabel,
    sections: [
      {
        title: pack.additionalOptionsSectionTitle,
        rows: pack.additionalOptions.map((opt) => ({
          id: opt.id,
          title: opt.title,
          ...(opt.description ? { description: opt.description } : {}),
        })),
      },
    ],
    recordType: 'interactive:list',
    preview: `[Additional Options (${pack.code}): ${pack.additionalOptions.map((o) => o.title).join(' | ')}]`,
  });

  return actions;
}

export function buildOtpPromptActions(
  language: SupportedLanguage,
  bodyText: string
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  return [
    {
      kind: 'interactive_buttons',
      bodyText,
      buttons: [
        { id: OTP_ACTION_IDS.RESEND, title: pack.otpResendButtonTitle },
        { id: NAVIGATION_OPTION_IDS.MAIN_MENU, title: pack.navMainMenuTitle },
      ],
      recordType: 'interactive:button',
      preview: `[OTP Prompt (${pack.code}): Resend OTP | Main Menu]`,
    },
  ];
}

export function buildCollectionPeriodActions(
  language: SupportedLanguage,
  prefixText?: string
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const actions: OutgoingConversationAction[] = [];

  if (prefixText) {
    actions.push(textAction(prefixText));
  }

  actions.push(textAction(pack.collectionPrompt), {
    kind: 'interactive_list',
    bodyText: pack.collectionSectionTitle,
    buttonLabel: pack.collectionButtonLabel,
    sections: [
      {
        title: pack.collectionSectionTitle,
        rows: pack.collectionPeriodOptions.map((opt) => ({
          id: opt.id,
          title: opt.title,
        })),
      },
    ],
    recordType: 'interactive:list',
    preview: `[Collection Periods (${pack.code}): ${pack.collectionPeriodOptions.map((o) => o.title).join(' | ')}]`,
  });

  return actions;
}

export function buildNavigationResultActions(
  language: SupportedLanguage,
  resultMessages: readonly string[]
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const actions: OutgoingConversationAction[] = resultMessages.map((msg) => textAction(msg));

  actions.push({
    kind: 'interactive_buttons',
    bodyText: pack.navigationBody,
    buttons: [
      { id: NAVIGATION_OPTION_IDS.CHANGE_OPTIONS, title: pack.navChangeOptionsTitle },
      { id: NAVIGATION_OPTION_IDS.MAIN_MENU, title: pack.navMainMenuTitle },
    ],
    recordType: 'interactive:button',
    preview: `[Navigation (${pack.code}): ${pack.navChangeOptionsTitle} | ${pack.navMainMenuTitle}]`,
  });

  return actions;
}

export function buildTextOnlyAction(body: string): OutgoingConversationAction[] {
  return [textAction(body)];
}
