import {
  getLanguagePack,
  NAVIGATION_OPTION_IDS,
  OTP_ACTION_IDS,
  WELCOME_MESSAGES,
  type MenuOptionSpec,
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

function listAction(params: {
  bodyText: string;
  buttonLabel: string;
  sectionTitle: string;
  options: readonly MenuOptionSpec[];
  previewLabel: string;
}): OutgoingConversationAction {
  return {
    kind: 'interactive_list',
    bodyText: params.bodyText,
    buttonLabel: params.buttonLabel,
    sections: [
      {
        title: params.sectionTitle,
        rows: params.options.map((opt) => ({
          id: opt.id,
          title: opt.title,
          ...(opt.description ? { description: opt.description } : {}),
        })),
      },
    ],
    recordType: 'interactive:list',
    preview: `[${params.previewLabel}: ${params.options.map((o) => o.title).join(' | ')}]`,
  };
}

function buttonsAction(
  bodyText: string,
  buttons: Array<{ id: string; title: string }>,
  previewLabel: string
): OutgoingConversationAction {
  return {
    kind: 'interactive_buttons',
    bodyText,
    buttons,
    recordType: 'interactive:button',
    preview: `[${previewLabel}: ${buttons.map((b) => b.title).join(' | ')}]`,
  };
}

const DEFAULT_PAYYANTRA_LOGO_URL =
  'https://whatsapp-testing-a43r.onrender.com/assets/payyantra-logo.png';

export function buildWelcomeLanguageSequence(
  prefixText?: string
): OutgoingConversationAction[] {
  const actions: OutgoingConversationAction[] = [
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
  ];

  if (prefixText) {
    actions.push(textAction(prefixText));
  }

  actions.push(
    textAction(WELCOME_MESSAGES.welcomeMessage),
    listAction({
      bodyText: WELCOME_MESSAGES.languagePrompt,
      buttonLabel: WELCOME_MESSAGES.languageListButton,
      sectionTitle: WELCOME_MESSAGES.languageListSectionTitle,
      options: WELCOME_MESSAGES.languageOptions,
      previewLabel: 'Language List',
    })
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

  actions.push(
    listAction({
      bodyText: options?.includeGreeting
        ? pack.greetingAfterLanguage
        : pack.mainMenuBody,
      buttonLabel: pack.mainMenuButtonLabel,
      sectionTitle: pack.mainMenuSectionTitle,
      options: pack.mainMenuOptions,
      previewLabel: `Main Menu (${pack.code})`,
    })
  );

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

  actions.push(
    listAction({
      bodyText: pack.additionalOptionsBody,
      buttonLabel: pack.additionalOptionsButtonLabel,
      sectionTitle: pack.additionalOptionsSectionTitle,
      options: pack.additionalOptions,
      previewLabel: `Additional Options (${pack.code})`,
    })
  );

  return actions;
}

export function buildOtpPromptActions(
  language: SupportedLanguage,
  bodyText: string
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  return [
    buttonsAction(
      bodyText,
      [
        { id: OTP_ACTION_IDS.RESEND, title: pack.otpResendButtonTitle },
        { id: NAVIGATION_OPTION_IDS.MAIN_MENU, title: pack.navMainMenuTitle },
      ],
      `OTP Prompt (${pack.code})`
    ),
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

  actions.push(
    listAction({
      bodyText: pack.collectionPrompt,
      buttonLabel: pack.collectionButtonLabel,
      sectionTitle: pack.collectionSectionTitle,
      options: pack.collectionPeriodOptions,
      previewLabel: `Collection Periods (${pack.code})`,
    })
  );

  return actions;
}

export function buildNavigationResultActions(
  language: SupportedLanguage,
  resultMessages: readonly string[]
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const actions: OutgoingConversationAction[] = resultMessages.map((msg) => textAction(msg));

  actions.push(
    buttonsAction(
      pack.navigationBody,
      [
        { id: NAVIGATION_OPTION_IDS.CHANGE_OPTIONS, title: pack.navChangeOptionsTitle },
        { id: NAVIGATION_OPTION_IDS.MAIN_MENU, title: pack.navMainMenuTitle },
      ],
      `Navigation (${pack.code})`
    )
  );

  return actions;
}
