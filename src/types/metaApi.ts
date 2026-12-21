import type {
  SendMessageResponse,
  TemplateComponentPayload,
  WabaTemplate,
  WabaTemplateComponent,
} from './whatsapp';

// ============================================================================
// Common & Pagination Types
// ============================================================================

export interface CursorPaging {
  cursors?: {
    before?: string;
    after?: string;
  };
  previous?: string;
  next?: string;
}

export interface CursorPagedResponse<T> {
  data: T[];
  paging?: CursorPaging;
  summary?: {
    total_count?: number;
  };
}

export interface PaginationParams {
  fields?: string;
  limit?: number;
  after?: string;
  before?: string;
}

export interface MetaSuccessResponse {
  success: boolean;
}

// ============================================================================
// Module 1: WhatsApp Business Account Management
// ============================================================================

export interface WhatsAppBusinessAccount {
  id: string;
  name?: string;
  account_review_status?: 'APPROVED' | 'PENDING' | 'REJECTED' | 'RESTRICTED' | string;
  purchase_order_number?: string;
  ownership_type?: 'SELF_OWNED' | 'CLIENT_OWNED' | 'AGENCY_OWNED' | string;
  business_verification_status?: 'VERIFIED' | 'UNVERIFIED' | 'PENDING' | 'REJECTED' | string;
  country?: string;
  currency?: string;
  timezone_id?: string;
  message_template_namespace?: string;
  is_enabled_for_insights?: boolean;
  on_behalf_of_business_info?: {
    id?: string;
    name?: string;
    status?: string;
    type?: string;
  };
  subscribed_apps?: { data?: SubscribedApp[] } | SubscribedApp[];
  [key: string]: unknown;
}

export interface UpdateWabaRequest {
  name?: string;
  timezone_id?: string;
}

export interface WabaActivity {
  id?: string;
  activity_type?: string;
  event_time?: string;
  actor_name?: string;
  actor_id?: string;
  extra_data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WabaActivitiesParams extends PaginationParams {
  since?: string;
  until?: string;
  activity_type?: string;
}

// ============================================================================
// Module 2: Business Management & Client Accounts
// ============================================================================

export interface BusinessPortfolio {
  id: string;
  name?: string;
  timezone_id?: number | string;
  verification_status?: string;
  [key: string]: unknown;
}

export interface ConnectedClientBusiness {
  id: string;
  name: string;
  verification_status?: 'VERIFIED' | 'UNVERIFIED' | 'PENDING' | 'REJECTED' | string;
  business_status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'PENDING_APPROVAL' | string;
  created_time?: string;
  updated_time?: string;
}

export interface BusinessWabaQueryParams extends PaginationParams {
  business_type?: Array<'STANDARD' | 'PREMIUM' | 'ENTERPRISE' | 'SMB'>;
  find?: string;
  first?: number;
  last?: number;
}

export interface ExtendedCreditLine {
  id: string;
  legal_entity_name?: string;
  credit_type?: string;
  max_balance?: {
    amount?: string;
    currency?: string;
  };
  [key: string]: unknown;
}

// ============================================================================
// Module 3 & 4: Phone Number Management, Registration & Verification
// ============================================================================

export interface WhatsAppPhoneNumber {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: 'GREEN' | 'YELLOW' | 'RED' | 'NA' | string;
  code_verification_status?: 'VERIFIED' | 'UNVERIFIED' | string;
  name_status?:
    | 'APPROVED'
    | 'AVAILABLE_WITHOUT_REVIEW'
    | 'DECLINED'
    | 'EXPIRED'
    | 'PENDING_REVIEW'
    | 'NONE'
    | string;
  status?: 'CONNECTED' | 'DISCONNECTED' | 'UNVERIFIED' | 'PENDING' | 'FLAGGED' | 'RESTRICTED' | string;
  messaging_limit_tier?: string;
  account_mode?: 'LIVE' | 'SANDBOX' | string;
  is_official_business_account?: boolean;
  country_code?: string;
  country_dial_code?: string;
  certificate?: string;
  [key: string]: unknown;
}

export interface ListPhoneNumbersParams extends PaginationParams {
  filtering?: string;
  sort?: 'creation_time.asc' | 'creation_time.desc' | 'last_onboarded_time.asc' | 'last_onboarded_time.desc';
}

export interface CreatePhoneNumberRequest {
  phone_number: string;
  verified_name: string;
  cc?: string;
  migrate_phone_number?: boolean;
  preverified_id?: string;
}

export interface CreatePhoneNumberResponse {
  id: string;
}

export interface UpdatePhoneNumberRequest {
  pin?: string;
  new_display_name?: string;
  webhook_configuration?: {
    override_callback_uri: string;
    verify_token?: string;
  };
}

export interface RegisterPhoneNumberRequest {
  messaging_product: 'whatsapp';
  pin: string;
  backup?: {
    password?: string;
    data?: string;
  };
}

export interface RequestVerificationCodeRequest {
  code_method: 'SMS' | 'VOICE';
  language: string;
}

export interface VerifyPhoneNumberCodeRequest {
  code: string;
}

export interface VerifyPhoneNumberCodeResponse {
  success: boolean;
  id?: string;
}

export interface PhoneNumberSettingsResponse {
  calling?: {
    status: 'enabled' | 'disabled';
    call_icon_visibility?: 'visible' | 'hidden';
    ip_addresses?: { default: string[] };
    callback_permission_status?: 'enabled' | 'disabled';
    srtp_key_exchange_protocol?: 'DTLS-SRTP' | 'SDES-SRTP';
    call_hours?: Record<string, unknown>;
    call_icons?: Record<string, unknown>;
    sip?: Record<string, unknown>;
    video?: { status: 'enabled' | 'disabled' };
    audio?: { status: 'enabled' | 'disabled' };
    restrictions?: Record<string, unknown>;
  };
  payload_encryption?: {
    status: 'enabled' | 'disabled';
    client_encryption_key_fingerprint?: string;
    cloud_encryption_key?: string;
  };
  storage_configuration?: {
    status: 'default' | 'in_country_storage_enabled';
    data_localization_region?: string;
  };
  user_identity_change?: {
    enabled: boolean;
  };
}

export type UpdatePhoneNumberSettingsRequest =
  | {
      calling: {
        status: 'enabled' | 'disabled';
        call_icon_visibility?: 'visible' | 'hidden';
        video?: { status: 'enabled' | 'disabled' };
        sip?: { status: 'enabled' | 'disabled' };
        srtp_key_exchange_protocol?: 'DTLS-SRTP' | 'SDES-SRTP';
      };
    }
  | {
      user_identity_change: {
        enabled: boolean;
      };
    }
  | {
      payload_encryption: {
        status: 'enabled' | 'disabled';
        client_encryption_key?: string;
      };
    }
  | {
      storage_configuration: {
        enabled: boolean;
        region?: string;
      };
    };

// ============================================================================
// Module 5: Business Profile Management
// ============================================================================

export type WhatsAppBusinessVertical =
  | 'OTHER'
  | 'AUTO'
  | 'BEAUTY'
  | 'APPAREL'
  | 'EDU'
  | 'ENTERTAIN'
  | 'EVENT_PLAN'
  | 'FINANCE'
  | 'GROCERY'
  | 'GOVT'
  | 'HOTEL'
  | 'HEALTH'
  | 'NONPROFIT'
  | 'PROF_SERVICES'
  | 'RETAIL'
  | 'TRAVEL'
  | 'RESTAURANT'
  | 'ALCOHOL'
  | 'ONLINE_GAMBLING'
  | 'PHYSICAL_GAMBLING'
  | 'OTC_DRUGS';

export interface WhatsAppBusinessProfile {
  id?: string;
  account_name?: string;
  messaging_product: 'whatsapp';
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  profile_picture_url?: string;
  profile_picture_handle?: string;
  websites?: string[];
  vertical?: WhatsAppBusinessVertical | string;
}

export interface WhatsAppBusinessProfileResponse {
  data: Array<WhatsAppBusinessProfile | { business_profile: WhatsAppBusinessProfile }>;
}

export interface UpdateBusinessProfileRequest {
  messaging_product: 'whatsapp';
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  profile_picture_handle?: string;
  websites?: string[];
  vertical?: WhatsAppBusinessVertical;
}

// ============================================================================
// Module 6: Extended Messaging & Marketing Messages
// ============================================================================

export interface MediaReference {
  id?: string;
  link?: string;
  caption?: string;
  filename?: string;
}

export interface ContactPayload {
  addresses?: Array<{
    city?: string;
    country?: string;
    country_code?: string;
    state?: string;
    street?: string;
    type?: 'HOME' | 'WORK';
    zip?: string;
  }>;
  birthday?: string;
  emails?: Array<{ email: string; type?: 'HOME' | 'WORK' }>;
  name?: {
    first_name?: string;
    formatted_name?: string;
    last_name?: string;
    middle_name?: string;
    prefix?: string;
    suffix?: string;
  };
  org?: {
    company?: string;
    department?: string;
    title?: string;
  };
  phones?: Array<{ phone: string; type?: 'HOME' | 'WORK'; wa_id?: string }>;
  urls?: Array<{ url: string; type?: 'HOME' | 'WORK' }>;
}

export interface ExtendedOutgoingMessage {
  messaging_product: 'whatsapp';
  recipient_type?: 'individual' | 'group';
  to: string;
  type:
    | 'text'
    | 'image'
    | 'audio'
    | 'video'
    | 'document'
    | 'sticker'
    | 'location'
    | 'contacts'
    | 'reaction'
    | 'interactive'
    | 'template';
  context?: { message_id: string };
  text?: { body: string; preview_url?: boolean };
  image?: { id?: string; link?: string; caption?: string };
  audio?: { id?: string; link?: string };
  video?: { id?: string; link?: string; caption?: string };
  document?: { id?: string; link?: string; caption?: string; filename?: string };
  sticker?: { id?: string; link?: string };
  location?: {
    latitude: number | string;
    longitude: number | string;
    name?: string;
    address?: string;
  };
  contacts?: ContactPayload[];
  reaction?: {
    message_id: string;
    emoji: string;
  };
  interactive?: Record<string, unknown>;
  template?: {
    name: string;
    language: { code: string; policy?: 'deterministic' };
    components?: TemplateComponentPayload[];
  };
}

export interface MarketingMessageRequest {
  messaging_product: 'whatsapp';
  recipient_type: 'individual';
  to: string;
  type: 'template';
  template: {
    name: string;
    language: { code: string; policy?: 'deterministic' };
    components?: TemplateComponentPayload[];
  };
  product_policy?: 'CLOUD_API_FALLBACK' | 'STRICT';
  message_activity_sharing?: boolean;
}

export type MarketingMessageResponse = SendMessageResponse;

// ============================================================================
// Module 7: Message Template Management
// ============================================================================

export interface CreateTemplateRequest {
  name: string;
  language: string;
  category: 'AUTHENTICATION' | 'MARKETING' | 'UTILITY';
  components: Array<WabaTemplateComponent | Record<string, unknown>>;
  allow_category_change?: boolean;
  parameter_format?: 'POSITIONAL' | 'NAMED';
}

export interface CreateTemplateResponse {
  id: string;
  status: string;
  category: string;
}

export interface EditTemplateRequest {
  category?: 'AUTHENTICATION' | 'MARKETING' | 'UTILITY';
  components?: Array<WabaTemplateComponent | Record<string, unknown>>;
}

export type TemplateDetailResponse = WabaTemplate;

// ============================================================================
// Module 8: Media Management
// ============================================================================

export interface UploadMediaResponse {
  id: string;
}

export interface MediaMetadataResponse {
  id: string;
  url: string;
  mime_type: string;
  sha256: string;
  file_size: number | string;
  messaging_product?: 'whatsapp' | string;
}

export interface DownloadedMediaResult {
  buffer: Buffer;
  contentType: string;
  contentLength?: number;
  metadata: MediaMetadataResponse;
}

// ============================================================================
// Module 9: Webhook Subscriptions
// ============================================================================

export interface SubscribedApp {
  id?: string;
  name?: string;
  whatsapp_business_api_data?: {
    id?: string;
    name?: string;
    link?: string;
  };
}

export interface SubscribeWabaWebhookRequest {
  override_callback_uri?: string;
  verify_token?: string;
}

export interface WabaSubscriptionMutationResponse {
  success: boolean;
  data?: SubscribedApp[];
}

// ============================================================================
// Module 10: QR Code Management
// ============================================================================

export interface QrCodeDetails {
  code: string;
  prefilled_message: string;
  deep_link_url: string;
  creation_time?: number;
  qr_image_url?: string;
}

export interface ListQrCodesParams extends PaginationParams {
  code?: string;
}

export interface CreateQrCodeRequest {
  prefilled_message: string;
  generate_qr_image?: 'PNG' | 'SVG';
}

export interface UpdateQrCodeRequest {
  code: string;
  prefilled_message: string;
}

// ============================================================================
// Module 11: Calling APIs
// ============================================================================

export interface CallPermissionResponse {
  messaging_product: 'whatsapp' | string;
  permission: {
    status: 'granted' | 'pending' | 'denied' | 'expired' | string;
    expiration_time?: number;
  };
  actions?: Array<{
    action_name: 'start_call' | 'send_call_permission_request' | string;
    can_perform_action: boolean;
    limits?: Array<{
      time_period: string;
      current_usage: number;
      max_allowed: number;
      limit_expiration_time?: number;
    }>;
  }>;
}

export type ManageCallRequest =
  | {
      messaging_product: 'whatsapp';
      to: string;
      action: 'connect' | 'pre_accept' | 'accept' | 'reject';
      session?: {
        sdp_type: 'offer' | 'answer';
        sdp: string;
      };
      biz_opaque_callback_data?: string;
    }
  | {
      messaging_product: 'whatsapp';
      call_id: string;
      action: 'terminate';
    };

export interface ManageCallResponse {
  messaging_product?: 'whatsapp' | string;
  calls?: Array<{ id: string }>;
  success?: boolean;
}

// ============================================================================
// Module 12: Blocked User Management
// ============================================================================

export interface BlockedUser {
  messaging_product: 'whatsapp' | string;
  wa_id: string;
}

export interface BlockUsersRequest {
  messaging_product: 'whatsapp';
  block_users: Array<{ user: string }>;
}

export interface BlockUsersMutationResponse {
  messaging_product?: 'whatsapp' | string;
  block_users: {
    added_users?: Array<{ input: string; wa_id: string }>;
    removed_users?: Array<{ input: string; wa_id: string }>;
  };
}

// ============================================================================
// Module 13: WABA Users & Permissions
// ============================================================================

export type WabaPermissionTask =
  | 'MANAGE'
  | 'DEVELOP'
  | 'MANAGE_TEMPLATES'
  | 'MANAGE_PHONE'
  | 'VIEW_COST'
  | 'MANAGE_EXTENSIONS'
  | 'VIEW_PHONE_ASSETS'
  | 'MANAGE_PHONE_ASSETS'
  | 'VIEW_TEMPLATES'
  | 'VIEW_INSIGHTS'
  | 'RECEIVE_INCOMING_MESSAGES'
  | 'MANAGE_BILLING'
  | 'MANAGE_USERS'
  | 'MESSAGING'
  | 'FULL_CONTROL';

export interface AssignedUser {
  id: string;
  name?: string;
  user_type?: 'BUSINESS_USER' | 'SYSTEM_USER' | 'PERSONAL_USER' | string;
  business?: { id: string; name?: string };
  tasks?: string[];
}

export interface AddAssignedUserRequest {
  user: string;
  tasks: WabaPermissionTask[];
}

export interface RemoveAssignedUserRequest {
  user: string;
}

export interface AssignedWhatsAppBusinessAccount {
  id: string;
  name: string;
  status?: string;
  assignment_date?: string;
  permissions?: string[];
  business_id?: string;
  phone_numbers?: WhatsAppPhoneNumber[];
}

// ============================================================================
// Module 15: Flows, Encryption, Commerce, Compliance, Automation, OBA, History
// ============================================================================

export type FlowCategory =
  | 'SIGN_UP'
  | 'SIGN_IN'
  | 'APPOINTMENT_BOOKING'
  | 'LEAD_GENERATION'
  | 'CONTACT_US'
  | 'CUSTOMER_SUPPORT'
  | 'SURVEY'
  | 'OTHER';

export interface WhatsAppFlow {
  id: string;
  name?: string;
  status?: 'DRAFT' | 'PUBLISHED' | 'DEPRECATED' | 'BLOCKED' | 'THROTTLED' | string;
  categories?: FlowCategory[] | string[];
  validation_errors?: unknown[];
  json_version?: string;
  data_api_version?: string;
  data_channel_uri?: string;
  endpoint_uri?: string;
  preview?: { preview_url?: string; expires_at?: string };
  health_status?: Record<string, unknown>;
  metric?: Record<string, unknown>;
  application?: { id?: string; name?: string; link?: string };
}

export interface CreateFlowRequest {
  name: string;
  categories: FlowCategory[];
  endpoint_uri?: string;
  clone_flow_id?: string;
  flow_json?: string;
  publish?: boolean;
}

export interface UpdateFlowMetadataRequest {
  name?: string;
  categories?: FlowCategory[];
  endpoint_uri?: string;
}

export interface MigrateFlowsRequest {
  source_waba_id: string;
  source_flow_names?: string[];
}

export interface MigrateFlowsResponse {
  migrated_flows?: Array<{ source_id?: string; source_name?: string; migrated_id?: string }>;
  failed_flows?: Array<{ source_name?: string; error_code?: string; error_message?: string }>;
}

export interface FlowAsset {
  name: string;
  asset_type: string;
  download_url: string;
}

export interface UpdateFlowJsonResponse {
  success: boolean;
  validation_errors?: unknown[];
}

export interface BusinessEncryptionInfo {
  business_public_key: string;
  business_public_key_signature_status: 'VALID' | 'MISMATCH' | string;
}

export interface CommerceSettingsItem {
  id?: string;
  is_cart_enabled: boolean;
  is_catalog_visible: boolean;
}

export interface UpdateCommerceSettingsRequest {
  is_cart_enabled?: boolean;
  is_catalog_visible?: boolean;
}

export interface BusinessComplianceInfo {
  whatsapp_business_account_id?: string;
  messaging_product?: 'whatsapp' | string;
  entity_name?: string;
  entity_type?: string;
  entity_type_custom?: string;
  is_registered?: boolean;
  grievance_officer_details?: {
    name?: string;
    email?: string;
    mobile_number?: string;
    landline_number?: string;
  };
  customer_care_details?: {
    email?: string;
    mobile_number?: string;
    landline_number?: string;
  };
}

export interface UpdateBusinessComplianceRequest {
  messaging_product: 'whatsapp';
  entity_name: string;
  entity_type:
    | 'LIMITED_LIABILITY_PARTNERSHIP'
    | 'SOLE_PROPRIETORSHIP'
    | 'PARTNERSHIP'
    | 'PUBLIC_COMPANY'
    | 'PRIVATE_COMPANY'
    | 'OTHER';
  entity_type_custom?: string;
  is_registered?: boolean;
  grievance_officer_details: {
    name: string;
    email: string;
    mobile_number?: string;
    landline_number?: string;
  };
  customer_care_details: {
    email: string;
    mobile_number?: string;
    landline_number?: string;
  };
}

export interface ConversationalAutomationRequest {
  enable_welcome_message?: boolean;
  prompts?: string[];
  commands?: Array<{
    command_name: string;
    command_description: string;
  }>;
}

export interface ConversationalAutomationSettings {
  id?: string;
  enable_welcome_message?: boolean;
  prompts?: string[];
  commands?: Array<{
    command_name: string;
    command_description: string;
  }>;
}

export interface PhoneNumberConversationalAutomationResponse {
  id: string;
  conversational_automation?: ConversationalAutomationSettings;
}

export interface WhatsAppBusinessBot {
  id: string;
  prompts?: string[];
  commands?: Array<{
    command_name: string;
    command_description: string;
  }>;
  enable_welcome_message?: boolean;
}

export interface OfficialBusinessAccountStatus {
  id: string;
  oba_status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'UNDER_REVIEW' | 'EXPIRED' | 'CANCELLED' | string;
  status_message?: string;
}

export interface UpdateOfficialBusinessAccountRequest {
  business_website_url: string;
  primary_country_of_operation: string;
  primary_language?: string;
  parent_business_or_brand?: string;
  supporting_links?: string[];
  additional_supporting_information?: string;
}

export interface OfficialBusinessAccountUpdateResponse {
  success: boolean;
  message?: string;
  updated_status?: OfficialBusinessAccountStatus;
  tracking_id?: string;
}

export interface MessageHistoryEntry {
  id: string;
  message_id: string;
  events?: CursorPagedResponse<MessageDeliveryStatusEvent>;
}

export interface MessageDeliveryStatusEvent {
  id: string;
  delivery_status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'DELETED' | 'ACCEPTED' | 'ERROR' | string;
  webhook_update_state?: 'PENDING' | 'DELIVERED' | 'FAILED' | 'RETRYING' | string;
  timestamp?: number;
  occurrence_timestamp?: number;
  status_timestamp?: number;
  webhook_uri?: string;
  error_description?: string;
  application?: { id?: string; name?: string };
}
