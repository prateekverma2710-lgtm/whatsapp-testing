import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import { assertRecipientPermitted } from '../services/recipientPolicy';
import { redisService } from '../services/redis';
import type { ExtendedOutgoingMessage } from '../types/metaApi';
import type {
  SendMessageResponse,
  TemplateComponentPayload,
  TemplateMessagePayload,
} from '../types/whatsapp';
import { ValidationError } from '../utils/errors';
import { logger, maskPhoneNumber } from '../utils/logger';
import { numericIdSchema } from '../utils/validation';

const interactiveButtonSchema = z.object({
  type: z.literal('button'),
  headerText: z.string().max(60).optional(),
  bodyText: z.string().min(1).max(1024),
  footerText: z.string().max(60).optional(),
  buttons: z
    .array(
      z.object({
        id: z.string().min(1).max(256),
        title: z.string().min(1).max(20),
      })
    )
    .min(1)
    .max(3),
});

const interactiveListSchema = z.object({
  type: z.literal('list'),
  headerText: z.string().max(60).optional(),
  bodyText: z.string().min(1).max(1024),
  footerText: z.string().max(60).optional(),
  buttonLabel: z.string().min(1).max(20),
  sections: z
    .array(
      z.object({
        title: z.string().max(24).optional(),
        rows: z
          .array(
            z.object({
              id: z.string().min(1).max(200),
              title: z.string().min(1).max(24),
              description: z.string().max(72).optional(),
            })
          )
          .min(1)
          .max(10),
      })
    )
    .min(1)
    .max(10),
});

const interactiveRawSchema = z.object({
  type: z.enum([
    'flow',
    'catalog_message',
    'product',
    'product_list',
    'call_permission_request',
  ]),
  header: z.record(z.unknown()).optional(),
  body: z.object({ text: z.string().min(1).max(1024) }).optional(),
  footer: z.object({ text: z.string().max(60) }).optional(),
  action: z.record(z.unknown()),
});

const mediaRefSchema = z
  .object({
    id: z.string().min(1).optional(),
    link: z.string().url().optional(),
    caption: z.string().max(1024).optional(),
    filename: z.string().max(240).optional(),
  })
  .refine((v) => Boolean(v.id) !== Boolean(v.link), {
    message: 'Provide either "id" or "link" (not both)',
  });

const contactSchema = z.object({
  addresses: z
    .array(
      z.object({
        city: z.string().optional(),
        country: z.string().optional(),
        country_code: z.string().optional(),
        state: z.string().optional(),
        street: z.string().optional(),
        type: z.enum(['HOME', 'WORK']).optional(),
        zip: z.string().optional(),
      })
    )
    .optional(),
  birthday: z.string().optional(),
  emails: z
    .array(
      z.object({
        email: z.string().email(),
        type: z.enum(['HOME', 'WORK']).optional(),
      })
    )
    .optional(),
  name: z
    .object({
      first_name: z.string().optional(),
      formatted_name: z.string().optional(),
      last_name: z.string().optional(),
      middle_name: z.string().optional(),
      prefix: z.string().optional(),
      suffix: z.string().optional(),
    })
    .optional(),
  org: z
    .object({
      company: z.string().optional(),
      department: z.string().optional(),
      title: z.string().optional(),
    })
    .optional(),
  phones: z
    .array(
      z.object({
        phone: z.string().min(1),
        type: z.enum(['HOME', 'WORK']).optional(),
        wa_id: z.string().optional(),
      })
    )
    .optional(),
  urls: z
    .array(
      z.object({
        url: z.string().url(),
        type: z.enum(['HOME', 'WORK']).optional(),
      })
    )
    .optional(),
});

const baseSendFields = {
  to: z.string().min(7),
  phoneNumberId: numericIdSchema.optional(),
  contextMessageId: z.string().min(1).optional(),
};

const sendMessageSchema = z.discriminatedUnion('type', [
  z.object({
    ...baseSendFields,
    type: z.literal('text'),
    text: z.string().min(1).max(4096),
    previewUrl: z.boolean().optional(),
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('interactive'),
    interactive: z.discriminatedUnion('type', [
      interactiveButtonSchema,
      interactiveListSchema,
      interactiveRawSchema,
    ]),
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('image'),
    image: mediaRefSchema,
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('audio'),
    audio: mediaRefSchema,
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('video'),
    video: mediaRefSchema,
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('document'),
    document: mediaRefSchema,
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('sticker'),
    sticker: mediaRefSchema,
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('location'),
    location: z.object({
      latitude: z.union([z.number(), z.string()]),
      longitude: z.union([z.number(), z.string()]),
      name: z.string().optional(),
      address: z.string().optional(),
    }),
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('contacts'),
    contacts: z.array(contactSchema).min(1).max(5),
  }),
  z.object({
    ...baseSendFields,
    type: z.literal('reaction'),
    reaction: z.object({
      message_id: z.string().min(1),
      emoji: z.string().max(16),
    }),
  }),
]);

const templateParameterSchema = z.union([
  z.object({
    type: z.literal('text'),
    text: z.string(),
    parameter_name: z.string().optional(),
  }),
  z.object({
    type: z.literal('currency'),
    currency: z.object({
      fallback_value: z.string(),
      code: z.string(),
      amount_1000: z.number(),
    }),
  }),
  z.object({
    type: z.literal('date_time'),
    date_time: z.object({
      fallback_value: z.string(),
    }),
  }),
  z.object({
    type: z.literal('image'),
    image: z.object({ link: z.string().url().optional(), id: z.string().optional() }),
  }),
  z.object({
    type: z.literal('document'),
    document: z.object({
      link: z.string().url().optional(),
      id: z.string().optional(),
      filename: z.string().optional(),
    }),
  }),
  z.object({
    type: z.literal('video'),
    video: z.object({ link: z.string().url().optional(), id: z.string().optional() }),
  }),
]);

const templateComponentSchema = z.object({
  type: z.enum(['header', 'body', 'button']),
  sub_type: z.enum(['quick_reply', 'url', 'catalog']).optional(),
  index: z.union([z.string(), z.number()]).optional(),
  parameters: z.array(templateParameterSchema).optional(),
});

const sendTemplateSchema = z.object({
  to: z.string().min(7),
  phoneNumberId: numericIdSchema.optional(),
  templateName: z.string().min(1),
  languageCode: z.string().min(2).default('en_US'),
  bodyVariables: z.array(z.string()).optional(),
  components: z.array(templateComponentSchema).optional(),
  previewOnly: z.boolean().optional().default(false),
  verifyApproved: z.boolean().optional().default(true),
});

const markReadSchema = z.object({
  messageId: z.string().min(1),
  phoneNumberId: numericIdSchema.optional(),
});

const sendMarketingSchema = z.object({
  to: z.string().min(7),
  phoneNumberId: numericIdSchema.optional(),
  templateName: z.string().min(1),
  languageCode: z.string().min(2).default('en_US'),
  bodyVariables: z.array(z.string()).optional(),
  components: z.array(templateComponentSchema).optional(),
  productPolicy: z.enum(['CLOUD_API_FALLBACK', 'STRICT']).optional().default('CLOUD_API_FALLBACK'),
  messageActivitySharing: z.boolean().optional(),
});

function buildTemplateComponents(
  components?: TemplateComponentPayload[],
  bodyVariables?: string[]
): TemplateComponentPayload[] | undefined {
  if (components) return components;
  if (bodyVariables && bodyVariables.length > 0) {
    return [
      {
        type: 'body',
        parameters: bodyVariables.map((value) => ({
          type: 'text',
          text: value,
        })),
      },
    ];
  }
  return undefined;
}

async function recordOutboundMessage(
  recipient: string,
  messageId: string,
  type: string,
  preview: string
): Promise<void> {
  await redisService
    .recordMessage(recipient, {
      id: messageId,
      direction: 'outbound',
      type,
      preview,
      timestamp: String(Math.floor(Date.now() / 1000)),
      status: 'sent',
    })
    .catch(() => undefined);
}

export async function sendMessage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = sendMessageSchema.parse(req.body);
    const recipient = assertRecipientPermitted(parsed.to);
    const contextObj = parsed.contextMessageId
      ? { message_id: parsed.contextMessageId }
      : undefined;

    let metaResponse: SendMessageResponse;
    let preview: string;
    let recordedType: string;

    if (parsed.type === 'text') {
      metaResponse = await metaGraphApi.sendTextMessage(recipient, parsed.text, {
        previewUrl: parsed.previewUrl,
        phoneNumberId: parsed.phoneNumberId,
        contextMessageId: parsed.contextMessageId,
      });
      preview = parsed.text;
      recordedType = 'text';
    } else if (parsed.type === 'interactive') {
      if (parsed.interactive.type === 'button') {
        metaResponse = await metaGraphApi.sendInteractiveButtons(
          recipient,
          parsed.interactive.bodyText,
          parsed.interactive.buttons,
          {
            headerText: parsed.interactive.headerText,
            footerText: parsed.interactive.footerText,
            phoneNumberId: parsed.phoneNumberId,
          }
        );
        preview = `[Interactive Buttons: ${parsed.interactive.bodyText}]`;
        recordedType = 'interactive:button';
      } else if (parsed.interactive.type === 'list') {
        metaResponse = await metaGraphApi.sendInteractiveList(
          recipient,
          parsed.interactive.bodyText,
          parsed.interactive.buttonLabel,
          parsed.interactive.sections,
          {
            headerText: parsed.interactive.headerText,
            footerText: parsed.interactive.footerText,
            phoneNumberId: parsed.phoneNumberId,
          }
        );
        preview = `[Interactive List: ${parsed.interactive.bodyText}]`;
        recordedType = 'interactive:list';
      } else {
        const payload: ExtendedOutgoingMessage = {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipient,
          type: 'interactive',
          ...(contextObj ? { context: contextObj } : {}),
          interactive: parsed.interactive,
        };
        metaResponse = await metaGraphApi.sendRawPayload(payload, parsed.phoneNumberId);
        preview = `[Interactive ${parsed.interactive.type}]`;
        recordedType = `interactive:${parsed.interactive.type}`;
      }
    } else {
      const payload: ExtendedOutgoingMessage = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: parsed.type,
        ...(contextObj ? { context: contextObj } : {}),
        ...(parsed.type === 'image' ? { image: parsed.image } : {}),
        ...(parsed.type === 'audio' ? { audio: parsed.audio } : {}),
        ...(parsed.type === 'video' ? { video: parsed.video } : {}),
        ...(parsed.type === 'document' ? { document: parsed.document } : {}),
        ...(parsed.type === 'sticker' ? { sticker: parsed.sticker } : {}),
        ...(parsed.type === 'location' ? { location: parsed.location } : {}),
        ...(parsed.type === 'contacts' ? { contacts: parsed.contacts } : {}),
        ...(parsed.type === 'reaction' ? { reaction: parsed.reaction } : {}),
      };
      metaResponse = await metaGraphApi.sendRawPayload(payload, parsed.phoneNumberId);
      recordedType = parsed.type;
      preview =
        parsed.type === 'location'
          ? `[Location: ${parsed.location.name ?? `${parsed.location.latitude},${parsed.location.longitude}`}]`
          : parsed.type === 'reaction'
            ? `[Reaction: ${parsed.reaction.emoji}]`
            : `[${parsed.type}]`;
    }

    const messageId = metaResponse.messages?.[0]?.id ?? `out_${Date.now()}`;
    await recordOutboundMessage(recipient, messageId, recordedType, preview);

    logger.info(
      {
        event: 'whatsapp.message.sent',
        requestId: req.id,
        messageId,
        recipient: maskPhoneNumber(recipient),
        type: recordedType,
      },
      'WhatsApp message sent'
    );

    res.status(200).json({
      success: true,
      data: {
        recipient,
        messageId,
        metaResponse,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function sendTemplateMessage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = sendTemplateSchema.parse(req.body);
    const recipient = assertRecipientPermitted(parsed.to);
    const components = buildTemplateComponents(
      parsed.components as TemplateComponentPayload[] | undefined,
      parsed.bodyVariables
    );

    const payloadPreview: TemplateMessagePayload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'template',
      template: {
        name: parsed.templateName,
        language: {
          code: parsed.languageCode,
        },
        ...(components && components.length > 0 ? { components } : {}),
      },
    };

    if (parsed.previewOnly) {
      logger.info(
        {
          event: 'whatsapp.template.previewed',
          requestId: req.id,
          recipient: maskPhoneNumber(recipient),
          templateName: parsed.templateName,
          languageCode: parsed.languageCode,
        },
        'WhatsApp template message previewed'
      );
      res.status(200).json({
        success: true,
        data: {
          previewOnly: true,
          payload: payloadPreview,
        },
      });
      return;
    }

    if (parsed.verifyApproved) {
      const cached = await redisService.getCachedTemplates().catch(() => null);
      const templates =
        cached ?? (await metaGraphApi.fetchTemplates({ name: parsed.templateName }));
      const match = templates.find(
        (t) => t.name === parsed.templateName && t.language === parsed.languageCode
      );

      if (match && match.status !== 'APPROVED') {
        throw new ValidationError(
          `Template "${parsed.templateName}" (${parsed.languageCode}) has status "${match.status}" and is not APPROVED`,
          { template: match }
        );
      }
    }

    const metaResponse = await metaGraphApi.sendTemplateMessage(
      recipient,
      parsed.templateName,
      parsed.languageCode,
      components,
      parsed.phoneNumberId
    );

    const messageId = metaResponse.messages?.[0]?.id ?? `out_${Date.now()}`;
    await recordOutboundMessage(
      recipient,
      messageId,
      'template',
      `[Template: ${parsed.templateName} (${parsed.languageCode})]`
    );

    logger.info(
      {
        event: 'whatsapp.template.sent',
        requestId: req.id,
        messageId,
        recipient: maskPhoneNumber(recipient),
        templateName: parsed.templateName,
        languageCode: parsed.languageCode,
      },
      'WhatsApp template message sent'
    );

    res.status(200).json({
      success: true,
      data: {
        recipient,
        messageId,
        payload: payloadPreview,
        metaResponse,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function markMessageAsRead(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = markReadSchema.parse(req.body);
    const result = await metaGraphApi.markMessageAsRead(
      parsed.messageId,
      parsed.phoneNumberId
    );
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function sendMarketingMessage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = sendMarketingSchema.parse(req.body);
    const recipient = assertRecipientPermitted(parsed.to);
    const components = buildTemplateComponents(
      parsed.components as TemplateComponentPayload[] | undefined,
      parsed.bodyVariables
    );

    const metaResponse = await metaGraphApi.sendMarketingMessage(
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'template',
        template: {
          name: parsed.templateName,
          language: {
            policy: 'deterministic',
            code: parsed.languageCode,
          },
          ...(components && components.length > 0 ? { components } : {}),
        },
        product_policy: parsed.productPolicy,
        ...(parsed.messageActivitySharing !== undefined
          ? { message_activity_sharing: parsed.messageActivitySharing }
          : {}),
      },
      parsed.phoneNumberId
    );

    const messageId = metaResponse.messages?.[0]?.id ?? `out_${Date.now()}`;
    await recordOutboundMessage(
      recipient,
      messageId,
      'marketing_template',
      `[Marketing Template: ${parsed.templateName} (${parsed.languageCode})]`
    );

    logger.info(
      {
        event: 'whatsapp.marketing_template.sent',
        requestId: req.id,
        messageId,
        recipient: maskPhoneNumber(recipient),
        templateName: parsed.templateName,
        languageCode: parsed.languageCode,
      },
      'WhatsApp marketing template message sent'
    );

    res.status(200).json({
      success: true,
      data: {
        recipient,
        messageId,
        metaResponse,
      },
    });
  } catch (error) {
    next(error);
  }
}
