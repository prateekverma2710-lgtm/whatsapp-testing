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
      headerImage?: { link?: string; id?: string };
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
  previewLabel: string,
  headerImage?: { link?: string; id?: string }
): OutgoingConversationAction {
  return {
    kind: 'interactive_buttons',
    bodyText,
    buttons,
    ...(headerImage ? { headerImage } : {}),
    recordType: 'interactive:button',
    preview: `[${previewLabel}: ${buttons.map((b) => b.title).join(' | ')}]`,
  };
}

const DEFAULT_PAYYANTRA_LOGO_URL =
  'https://whatsapp-testing-a43r.onrender.com/assets/payyantra-logo.png?v=3';

const WHATSAPP_INTERACTIVE_BODY_MAX_LENGTH = 1024;

function combineBodyText(...parts: Array<string | undefined>): string {
  return parts
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join('\n\n');
}

export function buildWelcomeLanguageSequence(
  prefixText?: string,
  options?: { includeLogo?: boolean; includeWelcome?: boolean }
): OutgoingConversationAction[] {
  const includeLogo = options?.includeLogo ?? true;
  const includeWelcome = options?.includeWelcome ?? true;

  return [
    buttonsAction(
      combineBodyText(
        prefixText,
        includeWelcome ? WELCOME_MESSAGES.welcomeMessage : undefined,
        WELCOME_MESSAGES.languagePrompt
      ),
      WELCOME_MESSAGES.languageOptions.map((opt) => ({
        id: opt.id,
        title: opt.title,
      })),
      'Language Selection',
      includeLogo ? { link: DEFAULT_PAYYANTRA_LOGO_URL } : undefined
    ),
  ];
}

function withOptionalPrefix(
  prefixText: string | undefined,
  action: OutgoingConversationAction
): OutgoingConversationAction[] {
  return prefixText ? [textAction(prefixText), action] : [action];
}

export function buildMainMenuActions(
  language: SupportedLanguage,
  options?: { includeGreeting?: boolean; prefixText?: string }
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const menuBody = options?.includeGreeting
    ? pack.greetingAfterLanguage
    : pack.mainMenuBody;

  return withOptionalPrefix(
    options?.prefixText,
    listAction({
      bodyText: menuBody,
      buttonLabel: pack.mainMenuButtonLabel,
      sectionTitle: pack.mainMenuSectionTitle,
      options: pack.mainMenuOptions,
      previewLabel: `Main Menu (${pack.code})`,
    })
  );
}

export function buildAdditionalOptionsActions(
  language: SupportedLanguage,
  prefixText?: string
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);

  return withOptionalPrefix(
    prefixText,
    listAction({
      bodyText: pack.additionalOptionsBody,
      buttonLabel: pack.additionalOptionsButtonLabel,
      sectionTitle: pack.additionalOptionsSectionTitle,
      options: pack.additionalOptions,
      previewLabel: `Additional Options (${pack.code})`,
    })
  );
}

export function buildOtpPromptActions(
  language: SupportedLanguage,
  bodyText: string
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  return [
    buttonsAction(
      bodyText,
      [{ id: OTP_ACTION_IDS.RESEND, title: pack.otpResendButtonTitle }],
      `OTP Prompt (${pack.code})`
    ),
  ];
}

function buildPeriodSelectionActions(
  language: SupportedLanguage,
  kind: 'collection' | 'settlement',
  prefixText?: string
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const isSettlement = kind === 'settlement';

  return withOptionalPrefix(
    prefixText,
    listAction({
      bodyText: isSettlement ? pack.settlementPrompt : pack.collectionPrompt,
      buttonLabel: pack.collectionButtonLabel,
      sectionTitle: isSettlement
        ? pack.settlementSectionTitle
        : pack.collectionSectionTitle,
      options: pack.collectionPeriodOptions,
      previewLabel: `${isSettlement ? 'Settlement' : 'Collection'} Periods (${pack.code})`,
    })
  );
}

export function buildCollectionPeriodActions(
  language: SupportedLanguage,
  prefixText?: string
): OutgoingConversationAction[] {
  return buildPeriodSelectionActions(language, 'collection', prefixText);
}

export function buildSettlementPeriodActions(
  language: SupportedLanguage,
  prefixText?: string
): OutgoingConversationAction[] {
  return buildPeriodSelectionActions(language, 'settlement', prefixText);
}

export function buildNavigationResultActions(
  language: SupportedLanguage,
  resultMessages: readonly string[]
): OutgoingConversationAction[] {
  const pack = getLanguagePack(language);
  const combinedBody = combineBodyText(...resultMessages);
  const navButtons = [
    { id: NAVIGATION_OPTION_IDS.CHANGE_OPTIONS, title: pack.navChangeOptionsTitle },
    { id: NAVIGATION_OPTION_IDS.MAIN_MENU, title: pack.navMainMenuTitle },
  ];

  if (combinedBody && combinedBody.length <= WHATSAPP_INTERACTIVE_BODY_MAX_LENGTH) {
    return [buttonsAction(combinedBody, navButtons, `Navigation (${pack.code})`)];
  }

  const actions: OutgoingConversationAction[] = resultMessages.map((msg) => textAction(msg));
  actions.push(buttonsAction(pack.navigationBody, navButtons, `Navigation (${pack.code})`));
  return actions;
}
