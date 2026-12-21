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

export class StaticPayYantraService implements PayYantraService {
  public async resolveOptionResponse(
    context: PayYantraIntentContext
  ): Promise<PayYantraResponseResult> {
    return {
      replyText: `Thank you for selecting "${context.prompt}". PayYantra Innovations Pvt Ltd has received your request and will assist you shortly.`,
      source: 'static',
    };
  }
}

export const payyantraService: PayYantraService = new StaticPayYantraService();
