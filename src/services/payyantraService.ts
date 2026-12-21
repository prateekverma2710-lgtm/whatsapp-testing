import { normalizeMatchText } from './intentDetector';

export interface PayYantraIntentContext {
  customerPhone: string;
  customerName?: string;
  messageId: string;
  prompt: string;
  promptId?: string;
  selectedOptionId?: string;
  selectedOptionTitle?: string;
  rawText?: string;
  requestId?: string;
}

export interface PayYantraResponseResult {
  replyText: string;
  source: 'static' | 'api';
}

/**
 * Modular contract for future PayYantra backend API integration.
 * Implementations can call authenticated PayYantra APIs once endpoints and
 * credentials are provided, without modifying webhook parsing or WhatsApp transport.
 */
export interface PayYantraService {
  resolveOptionResponse(context: PayYantraIntentContext): Promise<PayYantraResponseResult>;
}

const KNOWN_META_PROMPT_RESPONSES = new Map<string, string>([
  [
    normalizeMatchText('Where are You?'),
    'PayYantra Innovations Pvt Ltd is here to help you with payment orchestration and related services.',
  ],
  [
    normalizeMatchText('How are you?'),
    'We are doing great! Thank you for connecting with PayYantra. How can we help you today?',
  ],
  [
    normalizeMatchText('Can I help you?'),
    'Absolutely! Please tell us what you need help with regarding PayYantra.',
  ],
]);

export class StaticPayYantraService implements PayYantraService {
  public async resolveOptionResponse(
    context: PayYantraIntentContext
  ): Promise<PayYantraResponseResult> {
    const normalizedPrompt = normalizeMatchText(context.prompt);
    const knownReply = KNOWN_META_PROMPT_RESPONSES.get(normalizedPrompt);

    return {
      replyText:
        knownReply ??
        `Thank you for selecting "${context.prompt}". PayYantra Innovations Pvt Ltd has received your request and will assist you shortly.`,
      source: 'static',
    };
  }
}

export const payyantraService: PayYantraService = new StaticPayYantraService();
