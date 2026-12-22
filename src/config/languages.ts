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
  logoCaption: 'PayYantra Innovations Pvt Ltd',
  welcomeMessage:
    '👋 *Welcome to PayYantra*\nPayYantra Innovations Pvt Ltd is your trusted Payment Orchestration Platform.\nWe help merchants simplify collections, settlements, and digital payment operations effortlessly. 🚀',
  languagePrompt: '🌐 Please select your preferred language to continue:',
  languageListBody: '🗣️ Choose your preferred language below:',
  languageListButton: 'Select Language',
  languageListSectionTitle: 'Languages',
  languageOptions: [
    {
      id: LANGUAGE_OPTION_IDS.EN,
      title: 'English',
      description: 'Continue in English',
    },
    {
      id: LANGUAGE_OPTION_IDS.HI,
      title: 'Hindi',
      description: 'हिन्दी में जारी रखें',
    },
  ] satisfies readonly MenuOptionSpec[],
} as const;

export const LANGUAGE_PACKS: Record<SupportedLanguage, LanguagePack> = {
  en: {
    code: 'en',
    label: 'English',
    greetingAfterLanguage:
      '🙏 *Namaste!*\nWelcome to your PayYantra Merchant Assistant. ✨\nYou can effortlessly track collections, review settlements, and access merchant support right here.\nPlease select an option below to continue. 👇',
    mainMenuBody: '📌 *PayYantra Main Menu*\nChoose a service below to get started:',
    mainMenuButtonLabel: 'Main Menu',
    mainMenuSectionTitle: 'Services',
    mainMenuOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: '📊 Check Collection',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: '💸 Check Settlement',
      },
      {
        id: MAIN_MENU_OPTION_IDS.ALL_OPTIONS,
        title: '📋 See All Options',
      },
    ],
    additionalOptionsBody:
      '📂 *All PayYantra Options*\nSelect any option below to proceed:',
    additionalOptionsButtonLabel: 'View Options',
    additionalOptionsSectionTitle: 'All Options',
    additionalOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: '📊 Check Collection',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: '💸 Check Settlement',
      },
      {
        id: ADDITIONAL_OPTION_IDS.COMPANY_INFO,
        title: '🏢 About PayYantra',
      },
      {
        id: ADDITIONAL_OPTION_IDS.SUPPORT,
        title: '🎧 Help & Support',
      },
      {
        id: NAVIGATION_OPTION_IDS.MAIN_MENU,
        title: '🏠 Main Menu',
      },
    ],
    companyInfoReply:
      '🏢 *About PayYantra Innovations Pvt Ltd*\nPayYantra is an intelligent Payment Orchestration Platform built to help merchants streamline collections, settlements, and digital payment operations with enterprise-grade reliability. 🚀',
    supportReply:
      '🎧 *PayYantra Merchant Support*\nNeed assistance? Our support team is happy to help!\n📧 Reach us at: *support@payyantra.com*',
    otpPromptTest: (_otp: string) =>
      '🔐 *Security Verification*\nPlease enter your OTP to continue.',
    otpProviderUnavailable:
      '🚧 *OTP Verification Coming Soon*\nLive OTP verification for your account is currently being enabled and will be live soon. Thank you for your patience! 🙏',
    otpVerifiedSuccess: (ttlMinutes: number) =>
      `✅ *Verified Successfully!*\nYou can continue securely for the next ${ttlMinutes} minutes. 🛡️`,
    otpInvalidFormat:
      '⚠️ Please enter a valid numeric OTP (4–8 digits) to continue.',
    otpMismatch: (remainingAttempts: number) =>
      `❌ *Incorrect OTP.*\nPlease try again. Attempts remaining: *${remainingAttempts}*.`,
    otpExpired:
      '⏳ *OTP Expired*\nPlease tap *Resend OTP* to receive a new code.',
    otpMaxAttemptsExceeded:
      '🚫 *Maximum OTP Attempts Exceeded*\nPlease tap *Resend OTP* or send *Hi* to restart your session.',
    otpResendCooldown: (remainingSeconds: number) =>
      `⏱️ Please wait *${remainingSeconds} seconds* before requesting a new OTP.`,
    otpResendButtonTitle: '🔄 Resend OTP',
    collectionPrompt:
      '📊 *Collection Summary*\nMultiple date ranges are available to fetch your collections.\nPlease select a period below to continue: 👇',
    collectionButtonLabel: 'Select Period',
    collectionSectionTitle: 'Collection Periods',
    collectionPeriodOptions: [
      { id: 'PERIOD_TODAY', title: '📅 Today' },
      { id: 'PERIOD_YESTERDAY', title: '📆 Yesterday' },
      { id: 'PERIOD_LAST_7_DAYS', title: '📆 Last 7 days' },
      { id: 'PERIOD_THIS_MONTH', title: '📊 This Month' },
      { id: 'PERIOD_LAST_MONTH', title: '📁 Last Month' },
    ],
    collectionResultTemplate: ({
      periodTitle,
      startDate,
      endDate,
      totalVolume,
      successfulTransactions,
      totalReceivable,
    }) =>
      `📊 *Collection Summary*\n🗓️ Period: *${periodTitle}* (${startDate} to ${endDate})\n\n💰 *Total Volume:* ${totalVolume}\n✅ *Successful Transactions:* ${successfulTransactions}\n🏦 *Total Receivable:* ${totalReceivable}`,
    collectionUnavailable:
      '🚀 *Collection Insights Coming Soon!*\nLive collection reporting for your merchant account is being connected and will be live soon. Stay tuned! 🙏',
    settlementUnavailable:
      '🚀 *Settlement Tracking Coming Soon!*\nLive settlement details and payout updates for your merchant account will be live soon. Stay tuned! 🙏',
    navigationBody: '🧭 What would you like to do next?',
    navChangeOptionsTitle: '🔁 Change Options',
    navMainMenuTitle: '🏠 Main Menu',
    invalidSelectionPrompt:
      'ℹ️ That option was not recognized. Please select a valid option from the menu below. 👇',
    staleSessionNotice:
      '⏰ Your previous session has ended, so that earlier option is no longer active.',
    sessionClosedMessage:
      '🙏 Thank you for contacting PayYantra Innovations!\nYour session has been closed due to inactivity🔒.',
  },
  hi: {
    code: 'hi',
    label: 'Hindi',
    greetingAfterLanguage:
      '🙏 *नमस्ते!*\nआपके PayYantra मर्चेंट असिस्टेंट में हार्दिक स्वागत है। ✨\nआप यहाँ अपने कलेक्शन का सारांश, सेटलमेंट स्थिति और मर्चेंट सहायता आसानी से देख सकते हैं।\nआगे बढ़ने के लिए कृपया नीचे दिए गए विकल्पों में से चुनें। 👇',
    mainMenuBody: '📌 *PayYantra मुख्य मेनू*\nशुरू करने के लिए नीचे दी गई सेवाओं में से चुनें:',
    mainMenuButtonLabel: 'मुख्य मेनू',
    mainMenuSectionTitle: 'सेवाएं',
    mainMenuOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: '📊 कलेक्शन देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: '💸 सेटलमेंट देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.ALL_OPTIONS,
        title: '📋 सभी विकल्प देखें',
      },
    ],
    additionalOptionsBody:
      '📂 *सभी PayYantra विकल्प*\nआगे बढ़ने के लिए नीचे से कोई भी विकल्प चुनें:',
    additionalOptionsButtonLabel: 'विकल्प देखें',
    additionalOptionsSectionTitle: 'सभी विकल्प',
    additionalOptions: [
      {
        id: MAIN_MENU_OPTION_IDS.COLLECTION,
        title: '📊 कलेक्शन देखें',
      },
      {
        id: MAIN_MENU_OPTION_IDS.SETTLEMENT,
        title: '💸 सेटलमेंट देखें',
      },
      {
        id: ADDITIONAL_OPTION_IDS.COMPANY_INFO,
        title: 'PayYantra के बारे में',
      },
      {
        id: ADDITIONAL_OPTION_IDS.SUPPORT,
        title: '🎧 सहायता और सपोर्ट',
      },
      {
        id: NAVIGATION_OPTION_IDS.MAIN_MENU,
        title: '🏠 मुख्य मेनू',
      },
    ],
    companyInfoReply:
      '🏢 *PayYantra Innovations Pvt Ltd के बारे में*\nPayYantra एक इंटेलिजेंट पेमेंट ऑर्केस्ट्रेशन प्लेटफॉर्म है, जो व्यापारियों को डिजिटल कलेक्शन, सेटलमेंट और पेमेंट संचालन को सरल व विश्वसनीय बनाने में मदद करता है। 🚀',
    supportReply:
      '🎧 *PayYantra मर्चेंट सहायता*\nसहायता चाहिए? हमारी सपोर्ट टीम आपकी मदद के लिए उपलब्ध है!\n📧 ईमेल करें: *support@payyantra.com*',
    otpPromptTest: (_otp: string) =>
      '🔐 *सुरक्षा सत्यापन*\nकृपया आगे बढ़ने के लिए अपना OTP दर्ज करें।',
    otpProviderUnavailable:
      '🚧 *OTP सत्यापन जल्द ही लाइव होगा*\nआपके खाते के लिए लाइव OTP सेवा जोड़ी जा रही है और जल्द ही उपलब्ध होगी। आपके धैर्य के लिए धन्यवाद! 🙏',
    otpVerifiedSuccess: (ttlMinutes: number) =>
      `✅ *सफलतापूर्वक सत्यापित!*\nआप अगले ${ttlMinutes} मिनट तक सुरक्षित रूप से आगे बढ़ सकते हैं। 🛡️`,
    otpInvalidFormat:
      '⚠️ कृपया आगे बढ़ने के लिए मान्य अंकों वाला OTP (4–8 अंक) दर्ज करें।',
    otpMismatch: (remainingAttempts: number) =>
      `❌ *अमान्य OTP।*\nकृपया पुनः प्रयास करें। शेष प्रयास: *${remainingAttempts}*।`,
    otpExpired:
      '⏳ *OTP समाप्त हो गया*\nनया कोड पाने के लिए कृपया *OTP फिर से भेजें* पर टैप करें।',
    otpMaxAttemptsExceeded:
      '🚫 *OTP के अधिकतम प्रयास पूरे हो गए*\nकृपया *OTP फिर से भेजें* पर टैप करें या नया सत्र शुरू करने के लिए *Hi* भेजें।',
    otpResendCooldown: (remainingSeconds: number) =>
      `⏱️ नया OTP मांगने से पहले कृपया *${remainingSeconds} सेकंड* प्रतीक्षा करें।`,
    otpResendButtonTitle: '🔄 OTP फिर से भेजें',
    collectionPrompt:
      '📊 *कलेक्शन सारांश*\nआपका कलेक्शन देखने के लिए कई विकल्प उपलब्ध हैं।\nआगे बढ़ने के लिए कृपया नीचे दी गई अवधि चुनें: 👇',
    collectionButtonLabel: 'अवधि चुनें',
    collectionSectionTitle: 'कलेक्शन अवधि',
    collectionPeriodOptions: [
      { id: 'PERIOD_TODAY', title: '📅 आज' },
      { id: 'PERIOD_YESTERDAY', title: '📆 कल (बीता हुआ)' },
      { id: 'PERIOD_LAST_7_DAYS', title: '📆 पिछले 7 दिन' },
      { id: 'PERIOD_THIS_MONTH', title: '📊 इस महीने' },
      { id: 'PERIOD_LAST_MONTH', title: '📁 पिछले महीने' },
    ],
    collectionResultTemplate: ({
      periodTitle,
      startDate,
      endDate,
      totalVolume,
      successfulTransactions,
      totalReceivable,
    }) =>
      `📊 *कलेक्शन सारांश*\n🗓️ अवधि: *${periodTitle}* (${startDate} से ${endDate})\n\n💰 *Total Volume:* ${totalVolume}\n✅ *Successful Transactions:* ${successfulTransactions}\n🏦 *Total Receivable:* ${totalReceivable}`,
    collectionUnavailable:
      '🚀 *कलेक्शन जानकारी जल्द ही लाइव होगी!*\nआपके मर्चेंट खाते के लिए लाइव कलेक्शन रिपोर्टिंग जोड़ी जा रही है और जल्द ही उपलब्ध होगी। जुड़े रहें! 🙏',
    settlementUnavailable:
      '🚀 *सेटलमेंट जानकारी जल्द ही लाइव होगी!*\nआपके मर्चेंट खाते के लिए लाइव सेटलमेंट विवरण और पेआउट अपडेट जल्द ही उपलब्ध होंगे। जुड़े रहें! 🙏',
    navigationBody: '🧭 आप आगे क्या करना चाहेंगे?',
    navChangeOptionsTitle: '🔁 विकल्प बदलें',
    navMainMenuTitle: '🏠 मुख्य मेनू',
    invalidSelectionPrompt:
      'ℹ️ यह विकल्प मान्य नहीं है। कृपया नीचे दिए गए मेनू से सही विकल्प चुनें। 👇',
    staleSessionNotice:
      '⏰ आपका पिछला सत्र समाप्त हो चुका है, इसलिए वह पुराना विकल्प अब सक्रिय नहीं है।',
    sessionClosedMessage:
      '🙏 PayYantra Innovations से संपर्क करने के लिए धन्यवाद!\nनिष्क्रियता के कारण आपका सत्र समाप्त कर दिया गया है🔒।',
  },
};

export function getLanguagePack(lang?: SupportedLanguage): LanguagePack {
  return LANGUAGE_PACKS[lang ?? 'en'];
}
