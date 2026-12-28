import type { CollectionPeriodId, SupportedLanguage } from '../types/whatsapp';

export const LANGUAGE_OPTION_IDS = {
  EN: 'LANG_EN',
  HI: 'LANG_HI',
} as const;

export const MAIN_MENU_OPTION_IDS = {
  COLLECTION: 'MENU_COLLECTION',
  SETTLEMENT: 'MENU_SETTLEMENT',
  ALL_OPTIONS: 'MENU_ALL_OPTIONS',
} as const;

export const ADDITIONAL_OPTION_IDS = {
  COMPANY_INFO: 'OPT_COMPANY_INFO',
  SUPPORT: 'OPT_SUPPORT',
} as const;

export const COLLECTION_PERIOD_IDS: readonly CollectionPeriodId[] = [
  'PERIOD_TODAY',
  'PERIOD_YESTERDAY',
  'PERIOD_LAST_7_DAYS',
  'PERIOD_THIS_MONTH',
  'PERIOD_LAST_MONTH',
];

export const OTP_ACTION_IDS = {
  RESEND: 'OTP_RESEND',
} as const;

export const NAVIGATION_OPTION_IDS = {
  CHANGE_OPTIONS: 'NAV_CHANGE_OPTIONS',
  MAIN_MENU: 'NAV_MAIN_MENU',
} as const;

export interface MenuOptionSpec<TId extends string = string> {
  id: TId;
  title: string;
  description?: string;
}

export interface LanguagePack {
  code: SupportedLanguage;
  label: string;
  greetingAfterLanguage: string;
  mainMenuBody: string;
  mainMenuButtonLabel: string;
  mainMenuSectionTitle: string;
  mainMenuOptions: readonly MenuOptionSpec[];
  additionalOptionsBody: string;
  additionalOptionsButtonLabel: string;
  additionalOptionsSectionTitle: string;
  additionalOptions: readonly MenuOptionSpec[];
  companyInfoReply: string;
  supportReply: string;
  otpPromptTest: (otp: string) => string;
  otpProviderUnavailable: string;
  otpVerifiedSuccess: (ttlMinutes: number) => string;
  otpInvalidFormat: string;
  otpMismatch: (remainingAttempts: number) => string;
  otpExpired: string;
  otpMaxAttemptsExceeded: string;
  otpResendCooldown: (remainingSeconds: number) => string;
  otpResendButtonTitle: string;
  collectionPrompt: string;
  collectionButtonLabel: string;
  collectionSectionTitle: string;
  settlementPrompt: string;
  settlementSectionTitle: string;
  collectionPeriodOptions: readonly MenuOptionSpec<CollectionPeriodId>[];
  collectionResultTemplate: (fields: {
    periodTitle: string;
    startDate: string;
    endDate: string;
    totalVolume: string;
    successfulTransactions: string;
    totalReceivable: string;
  }) => string;
  collectionUnavailable: string;
  settlementUnavailable: string;
  navigationBody: string;
  navChangeOptionsTitle: string;
  navMainMenuTitle: string;
  invalidSelectionPrompt: string;
  staleSessionNotice: string;
  sessionClosedMessage: string;
}

export const WELCOME_MESSAGES = {
  logoCaption: 'PayYantra Innovations Pvt Ltd',
  welcomeMessage:
    '👋 *Welcome to PayYantra Innovations* — A Payment Orchestration Platform.\nSimplifying collections, settlements, and digital payments for merchants.',
  languagePrompt: '🌐 Please select your preferred language:',
  languageListButton: 'Select Language',
  languageListSectionTitle: 'Languages',
  languageOptions: [
    {
      id: LANGUAGE_OPTION_IDS.EN,
      title: 'English',
    },
    {
      id: LANGUAGE_OPTION_IDS.HI,
      title: 'Hindi',
    },
  ] satisfies readonly MenuOptionSpec[],
} as const;

export const LANGUAGE_PACKS: Record<SupportedLanguage, LanguagePack> = {
  en: {
    code: 'en',
    label: 'English',
    greetingAfterLanguage:
      '🙏 *Namaste!*\nWelcome to your PayYantra Merchant Assistant. ✨\nYou can effortlessly track collections, review settlements, and access merchant support right here.\nPlease select an option below to continue.',
    mainMenuBody: '📌 *Main Menu*\nSelect an option:',
    mainMenuButtonLabel: 'Main Menu',
    mainMenuSectionTitle: 'Services',
    mainMenuOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: 'Check Collection',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: 'Check Settlement',
      },
      {
        id: MAIN_MENU_OPTION_IDS.ALL_OPTIONS,
        title: 'See All Options',
      },
    ],
    additionalOptionsBody: '📌 *More Options*\nSelect an option:',
    additionalOptionsButtonLabel: 'View Options',
    additionalOptionsSectionTitle: 'Options',
    additionalOptions: [
      {
        id: ADDITIONAL_OPTION_IDS.COMPANY_INFO,
        title: 'About PayYantra',
      },
      {
        id: ADDITIONAL_OPTION_IDS.SUPPORT,
        title: 'Help & Support',
      },
      {
        id: NAVIGATION_OPTION_IDS.MAIN_MENU,
        title: 'Main Menu',
      },
    ],
    companyInfoReply:
      '🏢 *About PayYantra Innovations Pvt Ltd*\nWe provide payment orchestration for merchant collections, settlements, and digital payouts.',
    supportReply:
      '🎧 *Help & Support*\nContact us at: *support@payyantra.com*',
    otpPromptTest: (_otp: string) =>
      '🔐 *Security Verification*\nPlease enter your OTP to continue:',
    otpProviderUnavailable:
      '🚧 OTP verification will be available soon.',
    otpVerifiedSuccess: (ttlMinutes: number) =>
      `✅ Verified. Session valid for ${ttlMinutes} minutes.`,
    otpInvalidFormat:
      '⚠️ Please enter a valid 4–8 digit numeric OTP.',
    otpMismatch: (remainingAttempts: number) =>
      `❌ Incorrect OTP. Attempts remaining: *${remainingAttempts}*.`,
    otpExpired:
      '⏳ OTP expired. Tap *Resend OTP* to receive a new code.',
    otpMaxAttemptsExceeded:
      '🚫 Maximum OTP attempts exceeded. Tap *Resend OTP* or send *Hi* to restart.',
    otpResendCooldown: (remainingSeconds: number) =>
      `⏱️ Please wait *${remainingSeconds} seconds* before requesting a new OTP.`,
    otpResendButtonTitle: 'Resend OTP',
    collectionPrompt:
      '📊 *Collection Summary*\nSelect a period:',
    collectionButtonLabel: 'Select Period',
    collectionSectionTitle: 'Collection Periods',
    settlementPrompt:
      '💸 *Settlement Summary*\nSelect a period:',
    settlementSectionTitle: 'Settlement Periods',
    collectionPeriodOptions: [
      { id: 'PERIOD_TODAY', title: 'Today' },
      { id: 'PERIOD_YESTERDAY', title: 'Yesterday' },
      { id: 'PERIOD_LAST_7_DAYS', title: 'Last 7 days' },
      { id: 'PERIOD_THIS_MONTH', title: 'This Month' },
      { id: 'PERIOD_LAST_MONTH', title: 'Last Month' },
    ],
    collectionResultTemplate: ({
      periodTitle,
      startDate,
      endDate,
      totalVolume,
      successfulTransactions,
      totalReceivable,
    }) =>
      `📊 *Collection Summary*\nPeriod: *${periodTitle}* (${startDate} to ${endDate})\nTotal Volume: ${totalVolume}\nSuccessful Transactions: ${successfulTransactions}\nTotal Receivable: ${totalReceivable}`,
    collectionUnavailable:
      '📊 *Collection Summary*\nLive collection reporting will be available soon.',
    settlementUnavailable:
      '💸 *Settlement Summary*\nLive settlement reporting will be available soon.',
    navigationBody: 'Select an option:',
    navChangeOptionsTitle: 'Change Options',
    navMainMenuTitle: 'Main Menu',
    invalidSelectionPrompt:
      '⚠️ Invalid selection. Please choose an option below.',
    staleSessionNotice:
      '⏰ Your previous session has ended.',
    sessionClosedMessage:
      '🙏 Thank you for contacting PayYantra Innovations. Your session has been closed due to inactivity.',
  },
  hi: {
    code: 'hi',
    label: 'Hindi',
    greetingAfterLanguage:
      '🙏 *नमस्ते!*\nआपके PayYantra मर्चेंट असिस्टेंट में स्वागत है। ✨\nआप यहाँ अपने कलेक्शन ट्रैक कर सकते हैं, सेटलमेंट देख सकते हैं और मर्चेंट सहायता प्राप्त कर सकते हैं।\nआगे बढ़ने के लिए कृपया नीचे से एक विकल्प चुनें।',
    mainMenuBody: '📌 *मुख्य मेनू*\nएक विकल्प चुनें:',
    mainMenuButtonLabel: 'मुख्य मेनू',
    mainMenuSectionTitle: 'सेवाएं',
    mainMenuOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: 'कलेक्शन देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: 'सेटलमेंट देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.ALL_OPTIONS,
        title: 'सभी विकल्प देखें',
      },
    ],
    additionalOptionsBody: '📌 *अन्य विकल्प*\nएक विकल्प चुनें:',
    additionalOptionsButtonLabel: 'विकल्प देखें',
    additionalOptionsSectionTitle: 'विकल्प',
    additionalOptions: [
      {
        id: ADDITIONAL_OPTION_IDS.COMPANY_INFO,
        title: 'PayYantra के बारे में',
      },
      {
        id: ADDITIONAL_OPTION_IDS.SUPPORT,
        title: 'सहायता और सपोर्ट',
      },
      {
        id: NAVIGATION_OPTION_IDS.MAIN_MENU,
        title: 'मुख्य मेनू',
      },
    ],
    companyInfoReply:
      '🏢 *PayYantra Innovations Pvt Ltd*\nहम व्यापारियों के लिए कलेक्शन, सेटलमेंट और डिजिटल पेमेंट ऑर्केस्ट्रेशन सेवाएं प्रदान करते हैं।',
    supportReply:
      '🎧 *सहायता और सपोर्ट*\nहमसे संपर्क करें: *support@payyantra.com*',
    otpPromptTest: (_otp: string) =>
      '🔐 *सुरक्षा सत्यापन*\nकृपया आगे बढ़ने के लिए अपना OTP दर्ज करें:',
    otpProviderUnavailable:
      '🚧 OTP सत्यापन सेवा जल्द उपलब्ध होगी।',
    otpVerifiedSuccess: (ttlMinutes: number) =>
      `✅ सत्यापित। सत्र अगले ${ttlMinutes} मिनट तक मान्य है।`,
    otpInvalidFormat:
      '⚠️ कृपया 4–8 अंकों का मान्य OTP दर्ज करें।',
    otpMismatch: (remainingAttempts: number) =>
      `❌ अमान्य OTP। शेष प्रयास: *${remainingAttempts}*।`,
    otpExpired:
      '⏳ OTP समाप्त हो गया है। नया कोड पाने के लिए *OTP फिर से भेजें* चुनें।',
    otpMaxAttemptsExceeded:
      '🚫 अधिकतम प्रयास पूरे हो गए। *OTP फिर से भेजें* चुनें या *Hi* भेजें।',
    otpResendCooldown: (remainingSeconds: number) =>
      `⏱️ नया OTP मांगने से पहले *${remainingSeconds} सेकंड* प्रतीक्षा करें।`,
    otpResendButtonTitle: 'OTP फिर से भेजें',
    collectionPrompt:
      '📊 *कलेक्शन सारांश*\nअवधि चुनें:',
    collectionButtonLabel: 'अवधि चुनें',
    collectionSectionTitle: 'कलेक्शन अवधि',
    settlementPrompt:
      '💸 *सेटलमेंट सारांश*\nअवधि चुनें:',
    settlementSectionTitle: 'सेटलमेंट अवधि',
    collectionPeriodOptions: [
      { id: 'PERIOD_TODAY', title: 'आज' },
      { id: 'PERIOD_YESTERDAY', title: 'कल (बीता हुआ)' },
      { id: 'PERIOD_LAST_7_DAYS', title: 'पिछले 7 दिन' },
      { id: 'PERIOD_THIS_MONTH', title: 'इस महीने' },
      { id: 'PERIOD_LAST_MONTH', title: 'पिछले महीने' },
    ],
    collectionResultTemplate: ({
      periodTitle,
      startDate,
      endDate,
      totalVolume,
      successfulTransactions,
      totalReceivable,
    }) =>
      `📊 *कलेक्शन सारांश*\nअवधि: *${periodTitle}* (${startDate} से ${endDate})\nTotal Volume: ${totalVolume}\nSuccessful Transactions: ${successfulTransactions}\nTotal Receivable: ${totalReceivable}`,
    collectionUnavailable:
      '📊 *कलेक्शन सारांश*\nलाइव कलेक्शन जानकारी जल्द उपलब्ध होगी।',
    settlementUnavailable:
      '💸 *सेटलमेंट सारांश*\nलाइव सेटलमेंट जानकारी जल्द उपलब्ध होगी।',
    navigationBody: 'एक विकल्प चुनें:',
    navChangeOptionsTitle: 'विकल्प बदलें',
    navMainMenuTitle: 'मुख्य मेनू',
    invalidSelectionPrompt:
      '⚠️ अमान्य विकल्प। कृपया नीचे से सही विकल्प चुनें।',
    staleSessionNotice:
      '⏰ आपका पिछला सत्र समाप्त हो चुका है।',
    sessionClosedMessage:
      '🙏 PayYantra Innovations से संपर्क करने के लिए धन्यवाद। निष्क्रियता के कारण आपका सत्र समाप्त कर दिया गया है।',
  },
};

export function getLanguagePack(lang?: SupportedLanguage): LanguagePack {
  return LANGUAGE_PACKS[lang ?? 'en'];
}
