import { env } from '../config/env';
import {
  ADDITIONAL_OPTION_IDS,
  getLanguagePack,
  MAIN_MENU_OPTION_IDS,
  NAVIGATION_OPTION_IDS,
} from '../config/languages';
import type {
  CollectionPeriodId,
  ConversationFlowState,
  ConversationState,
  SendMessageResponse,
  SupportedLanguage,
} from '../types/whatsapp';
import { calculateCollectionDateRange } from '../utils/dateRange';
import { MetaApiError } from '../utils/errors';
import { formatErrorForLog, logger, maskPhoneNumber } from '../utils/logger';
import type { IntentDetectionResult } from './intentDetector';
import { metaGraphApi } from './metaGraphApi';
import {
  formatCurrencyAmount,
  formatTransactionCount,
  payyantraCollectionService,
  payyantraOtpService,
  payyantraService,
  payyantraSettlementService,
} from './payyantraService';
import { isRecipientPermitted } from './recipientPolicy';
import { redisService } from './redis';
import {
  buildAdditionalOptionsActions,
  buildCollectionPeriodActions,
  buildMainMenuActions,
  buildNavigationResultActions,
  buildOtpPromptActions,
  buildSettlementPeriodActions,
  buildWelcomeLanguageSequence,
  type OutgoingConversationAction,
} from './responseGenerator';
import type { ParsedIncomingMessage } from './webhookParser';

const CUSTOMER_SERVICE_WINDOW_SECONDS = 24 * 60 * 60;
const NON_RETRYABLE_POLICY_OR_WINDOW_CODES = new Set([131047, 131026, 131031, 131051, 130472]);

export interface ConversationTurnInput {
  parsed: ParsedIncomingMessage;
  detection: IntentDetectionResult;
  sessionState: ConversationState;
  phoneNumberId?: string;
  contactName?: string;
  requestId?: string;
}

export type ConversationTurnStatus =
  | 'processed'
  | 'skipped_disabled'
  | 'skipped_policy'
  | 'skipped_window'
  | 'failed';

export function isWithinCustomerServiceWindow(
  messageTimestampSeconds: string,
  nowMs = Date.now()
): boolean {
  const tsSeconds = Number(messageTimestampSeconds);
  if (!Number.isFinite(tsSeconds) || tsSeconds <= 0) {
    return true;
  }
  const ageSeconds = nowMs / 1000 - tsSeconds;
  return ageSeconds <= CUSTOMER_SERVICE_WINDOW_SECONDS;
}

function isAuthValid(state: ConversationState, nowMs = Date.now()): boolean {
  if (!state.otpVerified || !state.authExpiresAt) {
    return false;
  }
  const expiryMs = Date.parse(state.authExpiresAt);
  return Number.isFinite(expiryMs) && expiryMs > nowMs;
}

async function transitionState(
  state: ConversationState,
  newState: ConversationFlowState,
  patch: Partial<ConversationState>,
  requestId?: string
): Promise<ConversationState> {
  const previousState = state.conversationState ?? 'WELCOME';
  const nowIso = new Date().toISOString();

  const updated =
    (await redisService.updateConversationState(state.phone, {
      ...patch,
      previousState,
      conversationState: newState,
      lastStateTransitionAt: nowIso,
    })) ?? {
      ...state,
      ...patch,
      previousState,
      conversationState: newState,
      lastStateTransitionAt: nowIso,
    };

  if (previousState !== newState) {
    logger.info(
      {
        event: 'whatsapp.conversation.state_changed',
        requestId,
        sessionId: updated.sessionId,
        phone: maskPhoneNumber(updated.phone),
        previousState,
        newState,
      },
      'WhatsApp conversation state changed'
    );
  }

  return updated;
}

async function dispatchOutgoingAction(
  recipient: string,
  action: OutgoingConversationAction,
  phoneNumberId?: string
): Promise<SendMessageResponse> {
  if (action.kind === 'image') {
    return metaGraphApi.sendImageMessage(recipient, action.image, phoneNumberId);
  }

  if (action.kind === 'interactive_buttons') {
    return metaGraphApi.sendInteractiveButtons(recipient, action.bodyText, action.buttons, {
      ...(action.headerImage ? { headerImage: action.headerImage } : {}),
      phoneNumberId,
    });
  }

  if (action.kind === 'interactive_list') {
    return metaGraphApi.sendInteractiveList(
      recipient,
      action.bodyText,
      action.buttonLabel,
      action.sections,
      { phoneNumberId }
    );
  }

  return metaGraphApi.sendTextMessage(recipient, action.body, {
    phoneNumberId,
  });
}

async function trySendReengagementTemplate(
  recipient: string,
  phoneNumberId: string | undefined,
  sessionId: string | undefined,
  requestId?: string
): Promise<void> {
  if (!env.WHATSAPP_REENGAGEMENT_TEMPLATE_NAME) {
    return;
  }

  try {
    const response = await metaGraphApi.sendTemplateMessage(
      recipient,
      env.WHATSAPP_REENGAGEMENT_TEMPLATE_NAME,
      env.WHATSAPP_REENGAGEMENT_TEMPLATE_LANG,
      undefined,
      phoneNumberId
    );
    const outboundId = response.messages?.[0]?.id ?? `out_tpl_${Date.now()}`;

    await redisService.recordMessage(recipient, {
      id: outboundId,
      direction: 'outbound',
      type: 'template',
      preview: `[Template: ${env.WHATSAPP_REENGAGEMENT_TEMPLATE_NAME}]`,
      timestamp: String(Math.floor(Date.now() / 1000)),
      status: 'sent',
    });

    logger.info(
      {
        event: 'whatsapp.autoreply.sent',
        requestId,
        sessionId,
        messageId: outboundId,
        to: maskPhoneNumber(recipient),
        type: 'template',
        reason: 'reengagement_24h_window_closed',
      },
      'Approved re-engagement template sent outside 24-hour window'
    );
  } catch (err) {
    logger.error(
      {
        event: 'whatsapp.autoreply.failed',
        requestId,
        sessionId,
        to: maskPhoneNumber(recipient),
        error: formatErrorForLog(err),
      },
      'Failed to send re-engagement template'
    );
  }
}

async function initiateOtpStep(
  state: ConversationState,
  language: SupportedLanguage,
  pendingProtectedAction?: 'MENU_COLLECTION' | 'MENU_SETTLEMENT',
  requestId?: string
): Promise<OutgoingConversationAction[]> {
  const pack = getLanguagePack(language);
  const dispatchResult = await payyantraOtpService.requestOtp({
    phone: state.phone,
    sessionId: state.sessionId ?? '',
    requestId,
  });

  if (!dispatchResult.available) {
    await transitionState(
      state,
      'MAIN_MENU',
      {
        pendingProtectedAction: undefined,
        otpVerified: false,
      },
      requestId
    );
    return buildMainMenuActions(language, {
      prefixText: pack.otpProviderUnavailable,
    });
  }

  await transitionState(
    state,
    'OTP_PENDING',
    {
      language,
      pendingProtectedAction,
      otpVerified: false,
      otpExpiresAt: dispatchResult.expiresAtIso,
      otpAttempts: 0,
      otpLastSentAt: new Date().toISOString(),
      authExpiresAt: undefined,
    },
    requestId
  );

  logger.info(
    {
      event: 'whatsapp.otp.requested',
      requestId,
      sessionId: state.sessionId,
      phone: maskPhoneNumber(state.phone),
      mode: dispatchResult.mode,
      pendingProtectedAction,
    },
    'OTP requested for protected PayYantra flow'
  );

  return buildOtpPromptActions(
    language,
    pack.otpPromptTest(dispatchResult.testOtpDisplay ?? '')
  );
}

async function executeCollectionWorkflow(
  state: ConversationState,
  language: SupportedLanguage,
  period: CollectionPeriodId,
  requestId?: string,
  prefixMessage?: string
): Promise<OutgoingConversationAction[]> {
  const pack = getLanguagePack(language);
  const dateRange = calculateCollectionDateRange(period);
  const maskedPhone = maskPhoneNumber(state.phone);

  logger.info(
    {
      event: 'whatsapp.collection.period.selected',
      requestId,
      sessionId: state.sessionId,
      phone: maskedPhone,
      period,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      timezone: dateRange.timezone,
    },
    'Collection period selected'
  );

  await transitionState(
    state,
    'COLLECTION_RESULT',
    {
      selectedMenuOption: MAIN_MENU_OPTION_IDS.COLLECTION,
      selectedCollectionPeriod: period,
      selectedDateRange: dateRange,
    },
    requestId
  );

  logger.info(
    {
      event: 'whatsapp.collection.fetch.started',
      requestId,
      sessionId: state.sessionId,
      phone: maskedPhone,
      period,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
    },
    'Fetching collection summary'
  );

  try {
    const response = await payyantraCollectionService.fetchCollectionSummary({
      phone: state.phone,
      sessionId: state.sessionId ?? '',
      period,
      dateRange,
      language,
      requestId,
    });

    if (response.available && response.data) {
      logger.info(
        {
          event: 'whatsapp.collection.fetch.succeeded',
          requestId,
          sessionId: state.sessionId,
          phone: maskedPhone,
          period,
        },
        'Collection summary fetched successfully'
      );

      const periodTitle =
        pack.collectionPeriodOptions.find((p) => p.id === period)?.title ?? period;
      const summaryBody = pack.collectionResultTemplate({
        periodTitle,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        totalVolume: formatCurrencyAmount(response.data.totalVolume, response.data.currency),
        successfulTransactions: formatTransactionCount(response.data.successfulTransactions),
        totalReceivable: formatCurrencyAmount(
          response.data.totalReceivable,
          response.data.currency
        ),
      });

      const messages = prefixMessage ? [prefixMessage, summaryBody] : [summaryBody];
      return buildNavigationResultActions(language, messages);
    }
  } catch (err) {
    logger.error(
      {
        event: 'whatsapp.collection.fetch.failed',
        requestId,
        sessionId: state.sessionId,
        phone: maskedPhone,
        error: formatErrorForLog(err),
      },
      'Collection summary fetch failed'
    );
  }

  const messages = prefixMessage
    ? [prefixMessage, pack.collectionUnavailable]
    : [pack.collectionUnavailable];
  return buildNavigationResultActions(language, messages);
}

async function executeSettlementWorkflow(
  state: ConversationState,
  language: SupportedLanguage,
  period: CollectionPeriodId,
  requestId?: string,
  prefixMessage?: string
): Promise<OutgoingConversationAction[]> {
  const pack = getLanguagePack(language);
  const dateRange = calculateCollectionDateRange(period);
  const maskedPhone = maskPhoneNumber(state.phone);

  logger.info(
    {
      event: 'whatsapp.settlement.period.selected',
      requestId,
      sessionId: state.sessionId,
      phone: maskedPhone,
      period,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      timezone: dateRange.timezone,
    },
    'Settlement period selected'
  );

  await transitionState(
    state,
    'SETTLEMENT_RESULT',
    {
      selectedMenuOption: MAIN_MENU_OPTION_IDS.SETTLEMENT,
      selectedCollectionPeriod: period,
      selectedDateRange: dateRange,
    },
    requestId
  );

  logger.info(
    {
      event: 'whatsapp.settlement.fetch.started',
      requestId,
      sessionId: state.sessionId,
      phone: maskedPhone,
      period,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
    },
    'Fetching settlement summary'
  );

  try {
    const response = await payyantraSettlementService.fetchSettlementSummary({
      phone: state.phone,
      sessionId: state.sessionId ?? '',
      period,
      dateRange,
      language,
      requestId,
    });

    if (response.available && response.summaryText) {
      const messages = prefixMessage
        ? [prefixMessage, response.summaryText]
        : [response.summaryText];
      return buildNavigationResultActions(language, messages);
    }
  } catch (err) {
    logger.error(
      {
        event: 'whatsapp.settlement.fetch.failed',
        requestId,
        sessionId: state.sessionId,
        phone: maskedPhone,
        error: formatErrorForLog(err),
      },
      'Settlement summary fetch failed'
    );
  }

  const messages = prefixMessage
    ? [prefixMessage, pack.settlementUnavailable]
    : [pack.settlementUnavailable];
  return buildNavigationResultActions(language, messages);
}

async function openPeriodSelection(
  state: ConversationState,
  language: SupportedLanguage,
  kind: 'collection' | 'settlement',
  requestId?: string,
  prefixText?: string
): Promise<OutgoingConversationAction[]> {
  const isSettlement = kind === 'settlement';
  const menuId = isSettlement
    ? MAIN_MENU_OPTION_IDS.SETTLEMENT
    : MAIN_MENU_OPTION_IDS.COLLECTION;

  if (!isAuthValid(state)) {
    return initiateOtpStep(state, language, menuId, requestId);
  }

  await transitionState(
    state,
    isSettlement ? 'SETTLEMENT_MENU' : 'COLLECTION_PERIOD_SELECTION',
    {
      pendingProtectedAction: undefined,
      selectedMenuOption: menuId,
    },
    requestId
  );

  return isSettlement
    ? buildSettlementPeriodActions(language, prefixText)
    : buildCollectionPeriodActions(language, prefixText);
}

async function handleProtectedMenuSelection(
  state: ConversationState,
  language: SupportedLanguage,
  menuId: 'MENU_COLLECTION' | 'MENU_SETTLEMENT',
  requestId?: string
): Promise<OutgoingConversationAction[]> {
  return openPeriodSelection(
    state,
    language,
    menuId === MAIN_MENU_OPTION_IDS.SETTLEMENT ? 'settlement' : 'collection',
    requestId
  );
}

async function resolveConversationActions(
  input: ConversationTurnInput
): Promise<OutgoingConversationAction[]> {
  const { parsed, detection, sessionState, requestId } = input;
  const language: SupportedLanguage = sessionState.language ?? 'en';
  const pack = getLanguagePack(language);
  const currentState: ConversationFlowState = sessionState.conversationState ?? 'WELCOME';

  if (detection.intent === 'GREETING') {
    logger.info(
      {
        event: 'whatsapp.conversation.started',
        requestId,
        sessionId: sessionState.sessionId,
        phone: maskPhoneNumber(sessionState.phone),
      },
      'PayYantra WhatsApp conversation started'
    );

    await transitionState(
      sessionState,
      'LANGUAGE_SELECTION',
      {
        language: undefined,
        selectedMenuOption: undefined,
        pendingProtectedAction: undefined,
        otpVerified: false,
        otpExpiresAt: undefined,
        otpAttempts: 0,
        otpLastSentAt: undefined,
        authExpiresAt: undefined,
        selectedCollectionPeriod: undefined,
        selectedDateRange: undefined,
      },
      requestId
    );

    return buildWelcomeLanguageSequence();
  }

  if (detection.intent === 'STALE_INTERACTIVE_SELECTION') {
    if (!sessionState.language) {
      logger.info(
        {
          event: 'whatsapp.conversation.started',
          requestId,
          sessionId: sessionState.sessionId,
          phone: maskPhoneNumber(sessionState.phone),
          reason: 'stale_selection_restart',
        },
        'Restarting conversation after stale menu selection'
      );
      await transitionState(sessionState, 'LANGUAGE_SELECTION', {}, requestId);
      return buildWelcomeLanguageSequence(pack.staleSessionNotice, {
        includeLogo: false,
        includeWelcome: false,
      });
    }

    await transitionState(sessionState, 'MAIN_MENU', {}, requestId);
    return buildMainMenuActions(language, { prefixText: pack.staleSessionNotice });
  }

  if (detection.intent === 'SELECT_LANGUAGE' && detection.selectedLanguage) {
    const chosenLanguage = detection.selectedLanguage;
    logger.info(
      {
        event: 'whatsapp.language.selected',
        requestId,
        sessionId: sessionState.sessionId,
        phone: maskPhoneNumber(sessionState.phone),
        selectedOptionId: detection.selectedOptionId,
        language: chosenLanguage,
      },
      'Customer preferred language selected'
    );

    const updatedWithLang =
      (await redisService.updateConversationState(sessionState.phone, {
        language: chosenLanguage,
        selectedMenuOption: detection.selectedOptionId,
      })) ?? {
        ...sessionState,
        language: chosenLanguage,
        selectedMenuOption: detection.selectedOptionId,
      };

    return initiateOtpStep(updatedWithLang, chosenLanguage, undefined, requestId);
  }

  if (detection.intent === 'META_ICEBREAKER' && detection.matchedPrompt) {
    logger.info(
      {
        event: 'whatsapp.menu.selected',
        requestId,
        sessionId: sessionState.sessionId,
        phone: maskPhoneNumber(sessionState.phone),
        selectedOptionId: detection.matchedPromptId,
        intent: detection.intent,
      },
      'Native Meta Icebreaker selected'
    );

    const icebreakerResult = await payyantraService.resolveOptionResponse({
      customerPhone: sessionState.phone,
      customerName: sessionState.contactName,
      messageId: parsed.id,
      prompt: detection.matchedPrompt,
      promptId: detection.matchedPromptId,
      selectedOptionId: detection.matchedPromptId,
      selectedOptionTitle: detection.matchedPrompt,
      rawText: parsed.textBody,
      requestId,
    });

    if (!sessionState.language) {
      await transitionState(sessionState, 'LANGUAGE_SELECTION', {}, requestId);
      return buildWelcomeLanguageSequence(icebreakerResult.replyText, {
        includeLogo: false,
        includeWelcome: false,
      });
    }

    await transitionState(sessionState, 'MAIN_MENU', {}, requestId);
    return buildMainMenuActions(language, { prefixText: icebreakerResult.replyText });
  }

  // If language hasn't been selected yet, guide user to language selection first
  if (!sessionState.language && currentState === 'LANGUAGE_SELECTION') {
    return buildWelcomeLanguageSequence(pack.invalidSelectionPrompt, {
      includeLogo: false,
      includeWelcome: false,
    });
  }

  if (detection.intent === 'SELECT_MENU_OPTION' && detection.selectedOptionId) {
    const menuId = detection.selectedOptionId;
    logger.info(
      {
        event: 'whatsapp.menu.selected',
        requestId,
        sessionId: sessionState.sessionId,
        phone: maskPhoneNumber(sessionState.phone),
        selectedOptionId: menuId,
      },
      'PayYantra menu option selected'
    );

    if (
      menuId === MAIN_MENU_OPTION_IDS.COLLECTION ||
      menuId === MAIN_MENU_OPTION_IDS.SETTLEMENT
    ) {
      return handleProtectedMenuSelection(sessionState, language, menuId, requestId);
    }

    if (menuId === MAIN_MENU_OPTION_IDS.ALL_OPTIONS) {
      await transitionState(
        sessionState,
        'ADDITIONAL_OPTIONS',
        { selectedMenuOption: menuId },
        requestId
      );
      return buildAdditionalOptionsActions(language);
    }

    if (menuId === ADDITIONAL_OPTION_IDS.COMPANY_INFO) {
      await transitionState(
        sessionState,
        'ADDITIONAL_OPTIONS',
        { selectedMenuOption: menuId },
        requestId
      );
      return buildNavigationResultActions(language, [pack.companyInfoReply]);
    }

    if (menuId === ADDITIONAL_OPTION_IDS.SUPPORT) {
      await transitionState(
        sessionState,
        'ADDITIONAL_OPTIONS',
        { selectedMenuOption: menuId },
        requestId
      );
      return buildNavigationResultActions(language, [pack.supportReply]);
    }
  }

  if (detection.intent === 'OTP_RESEND') {
    if (currentState !== 'OTP_PENDING') {
      await transitionState(sessionState, 'MAIN_MENU', {}, requestId);
      return buildMainMenuActions(language);
    }

    const nowMs = Date.now();
    const lastSentMs = sessionState.otpLastSentAt ? Date.parse(sessionState.otpLastSentAt) : 0;
    const cooldownMs = env.OTP_RESEND_COOLDOWN_SECONDS * 1000;
    if (Number.isFinite(lastSentMs) && lastSentMs > 0 && nowMs - lastSentMs < cooldownMs) {
      const remainingSeconds = Math.ceil((cooldownMs - (nowMs - lastSentMs)) / 1000);
      return buildOtpPromptActions(language, pack.otpResendCooldown(remainingSeconds));
    }

    const pendingAction = sessionState.pendingProtectedAction;
    return initiateOtpStep(sessionState, language, pendingAction, requestId);
  }

  if (detection.intent === 'OTP_INPUT' && currentState === 'OTP_PENDING') {
    const rawOtp = (parsed.textBody ?? '').trim();
    const nowMs = Date.now();

    if (!/^\d{4,8}$/.test(rawOtp)) {
      return buildOtpPromptActions(language, pack.otpInvalidFormat);
    }

    const otpExpiryMs = sessionState.otpExpiresAt ? Date.parse(sessionState.otpExpiresAt) : 0;
    if (!Number.isFinite(otpExpiryMs) || nowMs > otpExpiryMs) {
      logger.warn(
        {
          event: 'whatsapp.otp.verification.failed',
          requestId,
          sessionId: sessionState.sessionId,
          phone: maskPhoneNumber(sessionState.phone),
          reason: 'otp_expired',
        },
        'OTP verification failed: OTP expired'
      );
      return buildOtpPromptActions(language, pack.otpExpired);
    }

    const currentAttempts = sessionState.otpAttempts ?? 0;
    if (currentAttempts >= env.OTP_MAX_ATTEMPTS) {
      logger.warn(
        {
          event: 'whatsapp.otp.verification.failed',
          requestId,
          sessionId: sessionState.sessionId,
          phone: maskPhoneNumber(sessionState.phone),
          reason: 'max_attempts_exceeded',
        },
        'OTP verification blocked: maximum attempts exceeded'
      );
      return buildOtpPromptActions(language, pack.otpMaxAttemptsExceeded);
    }

    const verifyResult = await payyantraOtpService.verifyOtp({
      phone: sessionState.phone,
      sessionId: sessionState.sessionId ?? '',
      enteredOtp: rawOtp,
      requestId,
    });

    if (!verifyResult.valid) {
      if (verifyResult.reason === 'provider_unconfigured') {
        await transitionState(
          sessionState,
          'MAIN_MENU',
          { pendingProtectedAction: undefined, otpVerified: false },
          requestId
        );
        return buildMainMenuActions(language, { prefixText: pack.otpProviderUnavailable });
      }

      const nextAttempts = currentAttempts + 1;
      await redisService.updateConversationState(sessionState.phone, {
        otpAttempts: nextAttempts,
      });

      const remaining = Math.max(0, env.OTP_MAX_ATTEMPTS - nextAttempts);
      logger.warn(
        {
          event: 'whatsapp.otp.verification.failed',
          requestId,
          sessionId: sessionState.sessionId,
          phone: maskPhoneNumber(sessionState.phone),
          reason: remaining === 0 ? 'max_attempts_exceeded' : 'otp_mismatch',
          attempt: nextAttempts,
          maxAttempts: env.OTP_MAX_ATTEMPTS,
        },
        'OTP verification failed'
      );

      return buildOtpPromptActions(
        language,
        remaining === 0 ? pack.otpMaxAttemptsExceeded : pack.otpMismatch(remaining)
      );
    }

    const authExpiresAt = new Date(
      nowMs + env.OTP_SESSION_TTL_MINUTES * 60 * 1000
    ).toISOString();

    logger.info(
      {
        event: 'whatsapp.otp.verification.succeeded',
        requestId,
        sessionId: sessionState.sessionId,
        phone: maskPhoneNumber(sessionState.phone),
        mode: verifyResult.mode,
        authExpiresAt,
      },
      'OTP verification succeeded'
    );

    const verifiedState = await transitionState(
      sessionState,
      'OTP_VERIFIED',
      {
        otpVerified: true,
        otpAttempts: 0,
        otpExpiresAt: undefined,
        authExpiresAt,
      },
      requestId
    );

    const successText = pack.otpVerifiedSuccess(env.OTP_SESSION_TTL_MINUTES);
    const pendingAction = sessionState.pendingProtectedAction;

    if (
      pendingAction === MAIN_MENU_OPTION_IDS.COLLECTION ||
      pendingAction === MAIN_MENU_OPTION_IDS.SETTLEMENT
    ) {
      return openPeriodSelection(
        verifiedState,
        language,
        pendingAction === MAIN_MENU_OPTION_IDS.SETTLEMENT ? 'settlement' : 'collection',
        requestId,
        successText
      );
    }

    await transitionState(verifiedState, 'MAIN_MENU', {}, requestId);
    return buildMainMenuActions(language, {
      includeGreeting: true,
      prefixText: successText,
    });
  }

  if (detection.intent === 'SELECT_COLLECTION_PERIOD' && detection.selectedPeriod) {
    const isSettlementFlow =
      currentState === 'SETTLEMENT_MENU' ||
      currentState === 'SETTLEMENT_RESULT' ||
      (sessionState.selectedMenuOption === MAIN_MENU_OPTION_IDS.SETTLEMENT &&
        currentState !== 'COLLECTION_PERIOD_SELECTION');

    if (!isAuthValid(sessionState)) {
      return initiateOtpStep(
        sessionState,
        language,
        isSettlementFlow
          ? MAIN_MENU_OPTION_IDS.SETTLEMENT
          : MAIN_MENU_OPTION_IDS.COLLECTION,
        requestId
      );
    }

    if (isSettlementFlow) {
      return executeSettlementWorkflow(
        sessionState,
        language,
        detection.selectedPeriod,
        requestId
      );
    }

    return executeCollectionWorkflow(
      sessionState,
      language,
      detection.selectedPeriod,
      requestId
    );
  }

  if (detection.intent === 'NAVIGATE' && detection.selectedOptionId) {
    if (detection.selectedOptionId === NAVIGATION_OPTION_IDS.MAIN_MENU) {
      if (!isAuthValid(sessionState)) {
        return initiateOtpStep(sessionState, language, undefined, requestId);
      }
      await transitionState(sessionState, 'MAIN_MENU', {}, requestId);
      return buildMainMenuActions(language);
    }

    if (detection.selectedOptionId === NAVIGATION_OPTION_IDS.CHANGE_OPTIONS) {
      if (!isAuthValid(sessionState)) {
        return initiateOtpStep(sessionState, language, undefined, requestId);
      }
      if (currentState === 'COLLECTION_RESULT') {
        return openPeriodSelection(sessionState, language, 'collection', requestId);
      }
      if (currentState === 'SETTLEMENT_RESULT') {
        return openPeriodSelection(sessionState, language, 'settlement', requestId);
      }

      if (currentState === 'ADDITIONAL_OPTIONS') {
        return buildAdditionalOptionsActions(language);
      }

      await transitionState(sessionState, 'MAIN_MENU', {}, requestId);
      return buildMainMenuActions(language);
    }
  }

  if (detection.intent === 'NAV_BACK') {
    if (!isAuthValid(sessionState)) {
      return initiateOtpStep(sessionState, language, undefined, requestId);
    }
    if (currentState === 'COLLECTION_RESULT') {
      return openPeriodSelection(sessionState, language, 'collection', requestId);
    }
    if (currentState === 'SETTLEMENT_RESULT') {
      return openPeriodSelection(sessionState, language, 'settlement', requestId);
    }

    await transitionState(sessionState, 'MAIN_MENU', {}, requestId);
    return buildMainMenuActions(language);
  }

  // Fallback / Invalid selection recovery based on current conversation state
  switch (currentState) {
    case 'WELCOME':
    case 'LANGUAGE_SELECTION':
      await transitionState(sessionState, 'LANGUAGE_SELECTION', {}, requestId);
      return buildWelcomeLanguageSequence(
        sessionState.language ? pack.invalidSelectionPrompt : undefined,
        {
          includeLogo: false,
          includeWelcome: currentState === 'WELCOME',
        }
      );
    case 'ADDITIONAL_OPTIONS':
      return buildAdditionalOptionsActions(language, pack.invalidSelectionPrompt);
    case 'OTP_PENDING':
      return buildOtpPromptActions(language, pack.otpInvalidFormat);
    case 'COLLECTION_PERIOD_SELECTION':
      return openPeriodSelection(
        sessionState,
        language,
        'collection',
        requestId,
        pack.invalidSelectionPrompt
      );
    case 'SETTLEMENT_MENU':
      return openPeriodSelection(
        sessionState,
        language,
        'settlement',
        requestId,
        pack.invalidSelectionPrompt
      );
    case 'MAIN_MENU':
    case 'OTP_VERIFIED':
    case 'COLLECTION_RESULT':
    case 'SETTLEMENT_MENU':
    case 'SETTLEMENT_RESULT':
    default:
      await transitionState(sessionState, 'MAIN_MENU', {}, requestId);
      return buildMainMenuActions(language, { prefixText: pack.invalidSelectionPrompt });
  }
}

export async function handleConversationTurn(
  input: ConversationTurnInput
): Promise<ConversationTurnStatus> {
  const { parsed, detection, sessionState, phoneNumberId, requestId } = input;
  const maskedTo = maskPhoneNumber(parsed.from);

  if (!env.AUTO_REPLY_ENABLED) {
    return 'skipped_disabled';
  }

  if (!isRecipientPermitted(parsed.from)) {
    logger.warn(
      {
        event: 'whatsapp.autoreply.skipped',
        requestId,
        sessionId: sessionState.sessionId,
        messageId: parsed.id,
        to: maskedTo,
        intent: detection.intent,
        reason: 'recipient_not_permitted',
      },
      'Skipping auto-reply: sender is not in ALLOWED_TEST_NUMBERS'
    );
    return 'skipped_policy';
  }

  if (!isWithinCustomerServiceWindow(parsed.timestamp)) {
    logger.warn(
      {
        event: 'whatsapp.autoreply.skipped',
        requestId,
        sessionId: sessionState.sessionId,
        messageId: parsed.id,
        to: maskedTo,
        intent: detection.intent,
        reason: 'customer_service_window_expired',
      },
      'Skipping free-form auto-reply: outside 24-hour customer service window'
    );
    await trySendReengagementTemplate(
      parsed.from,
      phoneNumberId,
      sessionState.sessionId,
      requestId
    );
    return 'skipped_window';
  }

  let actions: OutgoingConversationAction[];
  try {
    actions = await resolveConversationActions(input);
  } catch (err) {
    logger.error(
      {
        event: 'whatsapp.autoreply.generation_failed',
        requestId,
        sessionId: sessionState.sessionId,
        triggerMessageId: parsed.id,
        to: maskedTo,
        intent: detection.intent,
        error: formatErrorForLog(err),
      },
      'Failed to resolve conversation actions'
    );
    return 'failed';
  }

  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    if (!action) continue;

    try {
      const response = await dispatchOutgoingAction(parsed.from, action, phoneNumberId);
      const outboundId = response.messages?.[0]?.id ?? `out_${Date.now()}_${index}`;

      await redisService.recordMessage(parsed.from, {
        id: outboundId,
        direction: 'outbound',
        type: action.recordType,
        preview: action.preview,
        timestamp: String(Math.floor(Date.now() / 1000)),
        status: 'sent',
        ...(action.kind === 'interactive_buttons'
          ? {
              interactiveDetails: {
                type: 'button',
                bodyText: action.bodyText,
                buttons: action.buttons,
              },
            }
          : {}),
        ...(action.kind === 'interactive_list'
          ? {
              interactiveDetails: {
                type: 'list',
                bodyText: action.bodyText,
                buttons: action.sections.flatMap((s) =>
                  s.rows.map((r) => ({ id: r.id, title: r.title }))
                ),
              },
            }
          : {}),
      });

      logger.info(
        {
          event: 'whatsapp.autoreply.sent',
          requestId,
          sessionId: sessionState.sessionId,
          triggerMessageId: parsed.id,
          messageId: outboundId,
          to: maskedTo,
          intent: detection.intent,
          step: index + 1,
          totalSteps: actions.length,
          type: action.recordType,
        },
        'Automatic WhatsApp reply sent'
      );

      // Give Meta's media fetcher a brief window so the logo arrives before following text messages
      if (
        env.NODE_ENV !== 'test' &&
        action.kind === 'image' &&
        index < actions.length - 1
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    } catch (err) {
      const isWindowOrPolicyRejection =
        err instanceof MetaApiError &&
        err.metaErrorCode !== undefined &&
        NON_RETRYABLE_POLICY_OR_WINDOW_CODES.has(err.metaErrorCode);

      logger.error(
        {
          event: isWindowOrPolicyRejection
            ? 'whatsapp.autoreply.policy_or_window_rejected'
            : 'whatsapp.autoreply.failed',
          requestId,
          sessionId: sessionState.sessionId,
          triggerMessageId: parsed.id,
          to: maskedTo,
          intent: detection.intent,
          step: index + 1,
          totalSteps: actions.length,
          error: formatErrorForLog(err),
        },
        isWindowOrPolicyRejection
          ? 'Meta rejected free-form reply due to 24-hour window or messaging policy; aborting remaining steps'
          : 'Failed to send auto-reply'
      );

      if (err instanceof MetaApiError && err.metaErrorCode === 131047) {
        await trySendReengagementTemplate(
          parsed.from,
          phoneNumberId,
          sessionState.sessionId,
          requestId
        );
        return 'skipped_window';
      }
      if (isWindowOrPolicyRejection) {
        return 'skipped_policy';
      }
      if (action.kind === 'image' && action.optional) {
        logger.warn(
          {
            event: 'whatsapp.logo.send_failed',
            requestId,
            sessionId: sessionState.sessionId,
            to: maskedTo,
          },
          'Optional logo image failed to send; continuing with welcome message'
        );
        continue;
      }
      return 'failed';
    }
  }

  return 'processed';
}
