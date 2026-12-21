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
  line1: 'Welcome to PayYantra',
  line2: 'Payment Orchestration Platform',
  line3: 'Please select your preferred language to continue.',
  languageListBody: 'Preferred Language',
  languageListButton: 'Select Language',
  languageListSectionTitle: 'Languages',
  languageOptions: [
    { id: LANGUAGE_OPTION_IDS.EN, title: 'English' },
    { id: LANGUAGE_OPTION_IDS.HI, title: 'Hindi' },
  ] satisfies readonly MenuOptionSpec[],
} as const;

export const LANGUAGE_PACKS: Record<SupportedLanguage, LanguagePack> = {
  en: {
    code: 'en',
    label: 'English',
    greetingAfterLanguage:
      'Namaste!\nYou can check your collection, settlement, and more.\nSelect an option to continue.',
    mainMenuBody: 'Please choose an option from the PayYantra Main Menu:',
    mainMenuButtonLabel: 'Main Menu',
    mainMenuSectionTitle: 'Services',
    mainMenuOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: 'Check Collection',
        description: 'View collection summary by date range',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: 'Check Settlement',
        description: 'View settlement status and details',
      },
      {
        id: MAIN_MENU_OPTION_IDS.ALL_OPTIONS,
        title: 'See All Options',
        description: 'Explore additional PayYantra options',
      },
    ],
    additionalOptionsBody: 'Explore all PayYantra options below:',
    additionalOptionsButtonLabel: 'View Options',
    additionalOptionsSectionTitle: 'All Options',
    additionalOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: 'Check Collection',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: 'Check Settlement',
      },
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
      'PayYantra Innovations Pvt Ltd provides intelligent payment orchestration solutions for merchants.',
    supportReply:
      'For merchant assistance, select Check Collection or Check Settlement, or reply with your query.',
    otpPromptTest: (otp: string) =>
      `For this development test, your OTP is ${otp}.\nPlease enter the OTP to continue.`,
    otpProviderUnavailable:
      'OTP verification service is not yet configured. Please try again later.',
    otpVerifiedSuccess: (ttlMinutes: number) =>
      `Verified successfully.\nYou can continue securely for the next ${ttlMinutes} minutes.`,
    otpInvalidFormat: 'Please enter a valid numeric OTP to continue.',
    otpMismatch: (remainingAttempts: number) =>
      `Invalid OTP. Please try again. Attempts remaining: ${remainingAttempts}.`,
    otpExpired: 'Your OTP has expired. Please tap Resend OTP to receive a new code.',
    otpMaxAttemptsExceeded:
      'Maximum OTP verification attempts exceeded. Please tap Resend OTP or send Hi to restart.',
    otpResendCooldown: (remainingSeconds: number) =>
      `Please wait ${remainingSeconds} seconds before requesting a new OTP.`,
    otpResendButtonTitle: 'Resend OTP',
    collectionPrompt:
      'There are multiple options to fetch collection.\nSelect an option to continue.',
    collectionButtonLabel: 'Select Period',
    collectionSectionTitle: 'Collection Periods',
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
      `Collection Summary (${periodTitle}: ${startDate} to ${endDate})\n\nTotal Volume: ${totalVolume}\nSuccessful Transactions: ${successfulTransactions}\nTotal Receivable: ${totalReceivable}`,
    collectionUnavailable:
      'Collection information is currently unavailable. Please try again later.',
    settlementUnavailable:
      'Settlement information is currently unavailable. Please try again later.',
    navigationBody: 'What would you like to do next?',
    navChangeOptionsTitle: 'Change Options',
    navMainMenuTitle: 'Main Menu',
    invalidSelectionPrompt:
      'That option was not recognized. Please select a valid option from the menu below.',
    staleSessionNotice:
      'Your previous session has ended, so that earlier option is no longer active.',
    sessionClosedMessage:
      'Thank you for contacting PayYantra! Your session has been closed due to inactivity. Send us a message anytime to start a new session.',
  },
  hi: {
    code: 'hi',
    label: 'Hindi',
    greetingAfterLanguage:
      'नमस्ते!\nआप अपने कलेक्शन, सेटलमेंट और अन्य जानकारी देख सकते हैं।\nआगे बढ़ने के लिए एक विकल्प चुनें।',
    mainMenuBody: 'कृपया PayYantra मुख्य मेनू से एक विकल्प चुनें:',
    mainMenuButtonLabel: 'मुख्य मेनू',
    mainMenuSectionTitle: 'सेवाएं',
    mainMenuOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: 'कलेक्शन देखें',
        description: 'तारीख के अनुसार कलेक्शन विवरण देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: 'सेटलमेंट देखें',
        description: 'सेटलमेंट स्थिति और विवरण देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.ALL_OPTIONS,
        title: 'सभी विकल्प देखें',
        description: 'अन्य PayYantra विकल्प देखें',
      },
    ],
    additionalOptionsBody: 'नीचे दिए गए PayYantra विकल्पों में से चुनें:',
    additionalOptionsButtonLabel: 'विकल्प देखें',
    additionalOptionsSectionTitle: 'सभी विकल्प',
    additionalOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: 'कलेक्शन देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: 'सेटलमेंट देखें',
      },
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
      'PayYantra Innovations Pvt Ltd व्यापारियों के लिए पेमेंट ऑर्केस्ट्रेशन सेवाएं प्रदान करती है।',
    supportReply:
      'सहायता के लिए कृपया कलेक्शन देखें या सेटलमेंट देखें चुनें, या अपना प्रश्न लिखें।',
    otpPromptTest: (otp: string) =>
      `इस डेवलपमेंट टेस्ट के लिए आपका OTP ${otp} है।\nकृपया आगे बढ़ने के लिए OTP दर्ज करें।`,
    otpProviderUnavailable:
      'OTP सत्यापन सेवा अभी उपलब्ध नहीं है। कृपया बाद में पुनः प्रयास करें।',
    otpVerifiedSuccess: (ttlMinutes: number) =>
      `सफलतापूर्वक सत्यापित हो गया।\nआप अगले ${ttlMinutes} मिनट तक सुरक्षित रूप से आगे बढ़ सकते हैं।`,
    otpInvalidFormat: 'कृपया आगे बढ़ने के लिए मान्य अंकों वाला OTP दर्ज करें।',
    otpMismatch: (remainingAttempts: number) =>
      `अमान्य OTP। कृपया पुनः प्रयास करें। शेष प्रयास: ${remainingAttempts}।`,
    otpExpired: 'आपका OTP समाप्त हो गया है। नया OTP पाने के लिए OTP फिर से भेजें दबाएं।',
    otpMaxAttemptsExceeded:
      'OTP सत्यापन के अधिकतम प्रयास पूरे हो गए हैं। कृपया OTP फिर से भेजें दबाएं या Hi भेजें।',
    otpResendCooldown: (remainingSeconds: number) =>
      `नया OTP मांगने से पहले कृपया ${remainingSeconds} सेकंड प्रतीक्षा करें।`,
    otpResendButtonTitle: 'OTP फिर से भेजें',
    collectionPrompt:
      'कलेक्शन देखने के लिए कई विकल्प उपलब्ध हैं।\nआगे बढ़ने के लिए एक विकल्प चुनें।',
    collectionButtonLabel: 'अवधि चुनें',
    collectionSectionTitle: 'कलेक्शन अवधि',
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
      `कलेक्शन सारांश (${periodTitle}: ${startDate} से ${endDate})\n\nTotal Volume: ${totalVolume}\nSuccessful Transactions: ${successfulTransactions}\nTotal Receivable: ${totalReceivable}`,
    collectionUnavailable:
      'कलेक्शन जानकारी वर्तमान में उपलब्ध नहीं है। कृपया बाद में पुनः प्रयास करें।',
    settlementUnavailable:
      'सेटलमेंट जानकारी वर्तमान में उपलब्ध नहीं है। कृपया बाद में पुनः प्रयास करें।',
    navigationBody: 'आप आगे क्या करना चाहेंगे?',
    navChangeOptionsTitle: 'विकल्प बदलें',
    navMainMenuTitle: 'मुख्य मेनू',
    invalidSelectionPrompt:
      'यह विकल्प मान्य नहीं है। कृपया नीचे दिए गए मेनू से सही विकल्प चुनें।',
    staleSessionNotice:
      'आपका पिछला सत्र समाप्त हो चुका है, इसलिए वह पुराना विकल्प अब सक्रिय नहीं है।',
    sessionClosedMessage:
      'PayYantra से संपर्क करने के लिए धन्यवाद! निष्क्रियता के कारण आपका सत्र समाप्त कर दिया गया है। नया सत्र शुरू करने के लिए कभी भी संदेश भेजें।',
  },
};

export function getLanguagePack(lang?: SupportedLanguage): LanguagePack {
  return LANGUAGE_PACKS[lang ?? 'en'];
}
