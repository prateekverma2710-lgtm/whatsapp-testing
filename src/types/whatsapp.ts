export interface MetaApiErrorDetail {
  message: string;
  type: string;
  code: number;
  error_subcode?: number;
  is_transient?: boolean;
  error_user_title?: string;
  error_user_msg?: string;
  error_data?: {
    messaging_product?: string;
    details?: string;
  };
  fbtrace_id?: string;
}

export interface SendMessageResponse {
  messaging_product: 'whatsapp';
  contacts?: Array<{
    input: string;
    wa_id: string;
  }>;
  messages?: Array<{
    id: string;
    message_status?: string;
  }>;
}

export interface TextMessagePayload {
  messaging_product: 'whatsapp';
  recipient_type: 'individual';
  to: string;
  type: 'text';
  text: {
    preview_url?: boolean;
    body: string;
  };
}

export interface InteractiveReplyButton {
  type: 'reply';
  reply: {
    id: string;
    title: string;
  };
}

export interface InteractiveListRow {
  id: string;
  title: string;
  description?: string;
}

export interface InteractiveListSection {
  title?: string;
  rows: InteractiveListRow[];
}

export interface InteractiveButtonPayload {
  messaging_product: 'whatsapp';
  recipient_type: 'individual';
  to: string;
  type: 'interactive';
  interactive: {
    type: 'button';
    header?:
      | { type: 'text'; text: string }
      | { type: 'image'; image: { link?: string; id?: string } };
    body: { text: string };
    footer?: { text: string };
    action: {
      buttons: InteractiveReplyButton[];
    };
  };
}

export interface InteractiveListPayload {
  messaging_product: 'whatsapp';
  recipient_type: 'individual';
  to: string;
  type: 'interactive';
  interactive: {
    type: 'list';
    header?: { type: 'text'; text: string };
    body: { text: string };
    footer?: { text: string };
    action: {
      button: string;
      sections: InteractiveListSection[];
    };
  };
}

export type TemplateParameter =
  | { type: 'text'; text: string; parameter_name?: string }
  | { type: 'currency'; currency: { fallback_value: string; code: string; amount_1000: number } }
  | { type: 'date_time'; date_time: { fallback_value: string } }
  | { type: 'image'; image: { link?: string; id?: string } }
  | { type: 'document'; document: { link?: string; id?: string; filename?: string } }
  | { type: 'video'; video: { link?: string; id?: string } };

export interface TemplateComponentPayload {
  type: 'header' | 'body' | 'button';
  sub_type?: 'quick_reply' | 'url';
  index?: string | number;
  parameters?: TemplateParameter[];
}

export interface TemplateMessagePayload {
  messaging_product: 'whatsapp';
  recipient_type: 'individual';
  to: string;
  type: 'template';
  template: {
    name: string;
    language: {
      code: string;
    };
    components?: TemplateComponentPayload[];
  };
}

export type OutgoingMessagePayload =
  | TextMessagePayload
  | InteractiveButtonPayload
  | InteractiveListPayload
  | TemplateMessagePayload;

export type TemplateApprovalStatus =
  | 'APPROVED'
  | 'PENDING'
  | 'REJECTED'
  | 'PAUSED'
  | 'DISABLED'
  | 'IN_APPEAL'
  | 'PENDING_DELETION'
  | 'DELETED'
  | 'LIMIT_EXCEEDED';

export interface WabaTemplateComponent {
  type: string;
  format?: string;
  text?: string;
  buttons?: Array<{
    type: string;
    text: string;
    url?: string;
    phone_number?: string;
  }>;
  example?: Record<string, unknown>;
}

export interface WabaTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: TemplateApprovalStatus | string;
  components?: WabaTemplateComponent[];
  rejected_reason?: string;
}

export interface WebhookIncomingMessage {
  from: string;
  id: string;
  timestamp: string;
  type: string;
  text?: {
    body: string;
  };
  interactive?: {
    type: 'button_reply' | 'list_reply' | string;
    button_reply?: {
      id: string;
      title: string;
    };
    list_reply?: {
      id: string;
      title: string;
      description?: string;
    };
  };
  button?: {
    payload: string;
    text: string;
  };
  context?: {
    from: string;
    id: string;
  };
}

export interface WebhookStatusError {
  code: number;
  title: string;
  message?: string;
  error_data?: {
    details?: string;
  };
}

export interface WebhookMessageStatus {
  id: string;
  status: 'sent' | 'delivered' | 'read' | 'failed' | string;
  timestamp: string;
  recipient_id: string;
  conversation?: {
    id: string;
    origin?: {
      type: string;
    };
    expiration_timestamp?: string;
  };
  pricing?: {
    billable: boolean;
    pricing_model: string;
    category: string;
  };
  errors?: WebhookStatusError[];
}

export interface WebhookChangeValue {
  messaging_product: string;
  metadata?: {
    display_phone_number: string;
    phone_number_id: string;
  };
  contacts?: Array<{
    profile?: { name?: string };
    wa_id: string;
  }>;
  messages?: WebhookIncomingMessage[];
  statuses?: WebhookMessageStatus[];
}

export interface WebhookPayload {
  object: string;
  entry?: Array<{
    id: string;
    changes?: Array<{
      field: string;
      value: WebhookChangeValue;
    }>;
  }>;
}

export interface TemporaryMessageInfo {
  id: string;
  direction: 'inbound' | 'outbound';
  type: string;
  preview: string;
  timestamp: string;
  status?: string;
  intent?: string;
  processingStatus?: string;
  selectedOptionId?: string;
  selectedOptionTitle?: string;
  interactiveDetails?: {
    type: 'button' | 'list';
    bodyText: string;
    buttons?: Array<{ id: string; title: string }>;
  };
  errors?: WebhookStatusError[];
}

export type SupportedLanguage = 'en' | 'hi';

export type ConversationFlowState =
  | 'WELCOME'
  | 'LANGUAGE_SELECTION'
  | 'MAIN_MENU'
  | 'ADDITIONAL_OPTIONS'
  | 'OTP_PENDING'
  | 'OTP_VERIFIED'
  | 'COLLECTION_PERIOD_SELECTION'
  | 'COLLECTION_RESULT'
  | 'SETTLEMENT_MENU'
  | 'SETTLEMENT_RESULT';

export type CollectionPeriodId =
  | 'PERIOD_TODAY'
  | 'PERIOD_YESTERDAY'
  | 'PERIOD_LAST_7_DAYS'
  | 'PERIOD_THIS_MONTH'
  | 'PERIOD_LAST_MONTH';

export interface DateRangeSelection {
  period: CollectionPeriodId;
  startDate: string;
  endDate: string;
  startIso: string;
  endIso: string;
  timezone: string;
}

export interface ConversationState {
  sessionId?: string;
  sessionStartedAt?: string;
  lastInboundAt?: string;
  phoneNumberId?: string;
  phone: string;
  contactName?: string;
  language?: SupportedLanguage;
  conversationState?: ConversationFlowState;
  previousState?: ConversationFlowState;
  selectedMenuOption?: string;
  pendingProtectedAction?: 'MENU_COLLECTION' | 'MENU_SETTLEMENT';
  otpVerified?: boolean;
  otpExpiresAt?: string;
  otpAttempts?: number;
  otpLastSentAt?: string;
  authExpiresAt?: string;
  selectedCollectionPeriod?: CollectionPeriodId;
  selectedDateRange?: DateRangeSelection;
  lastDirection: 'inbound' | 'outbound';
  lastMessageType: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  sessionExpiresAt: string;
  customerServiceWindowExpiresAt?: string;
  messageCount: number;
  lastIncomingMessageId?: string;
  lastIncomingMessageTimestamp?: string;
  lastOutgoingMessageId?: string;
  lastStateTransitionAt?: string;
  lastDeliveryStatus?: string;
  lastDetectedIntent?: string;
  lastProcessingStatus?: string;
  interactiveMessageIds?: string[];
  recentMessages: TemporaryMessageInfo[];
}
