import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAdminAuth } from '../middleware/auth';
import { metaGraphApi } from '../services/metaGraphApi';
import { assertRecipientPermitted } from '../services/recipientPolicy';
import { redisService } from '../services/redis';
import type {
  TemplateComponentPayload,
  TemplateMessagePayload,
} from '../types/whatsapp';
import { ValidationError } from '../utils/errors';

const router = Router();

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

const sendMessageSchema = z.discriminatedUnion('type', [
  z.object({
    to: z.string().min(7),
    type: z.literal('text'),
    text: z.string().min(1).max(4096),
    previewUrl: z.boolean().optional(),
  }),
  z.object({
    to: z.string().min(7),
    type: z.literal('interactive'),
    interactive: z.discriminatedUnion('type', [
      interactiveButtonSchema,
      interactiveListSchema,
    ]),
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
  sub_type: z.enum(['quick_reply', 'url']).optional(),
  index: z.union([z.string(), z.number()]).optional(),
  parameters: z.array(templateParameterSchema).optional(),
});

const sendTemplateSchema = z.object({
  to: z.string().min(7),
  templateName: z.string().min(1),
  languageCode: z.string().min(2).default('en_US'),
  bodyVariables: z.array(z.string()).optional(),
  components: z.array(templateComponentSchema).optional(),
  previewOnly: z.boolean().optional().default(false),
  verifyApproved: z.boolean().optional().default(true),
});

router.post(
  '/send',
  requireAdminAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = sendMessageSchema.parse(req.body);
      const recipient = assertRecipientPermitted(parsed.to);

      let metaResponse;
      let preview: string;
      let recordedType: string;

      if (parsed.type === 'text') {
        metaResponse = await metaGraphApi.sendTextMessage(recipient, parsed.text, {
          previewUrl: parsed.previewUrl,
        });
        preview = parsed.text;
        recordedType = 'text';
      } else if (parsed.interactive.type === 'button') {
        metaResponse = await metaGraphApi.sendInteractiveButtons(
          recipient,
          parsed.interactive.bodyText,
          parsed.interactive.buttons,
          {
            headerText: parsed.interactive.headerText,
            footerText: parsed.interactive.footerText,
          }
        );
        preview = `[Interactive Buttons: ${parsed.interactive.bodyText}]`;
        recordedType = 'interactive:button';
      } else {
        metaResponse = await metaGraphApi.sendInteractiveList(
          recipient,
          parsed.interactive.bodyText,
          parsed.interactive.buttonLabel,
          parsed.interactive.sections,
          {
            headerText: parsed.interactive.headerText,
            footerText: parsed.interactive.footerText,
          }
        );
        preview = `[Interactive List: ${parsed.interactive.bodyText}]`;
        recordedType = 'interactive:list';
      }

      const messageId = metaResponse.messages?.[0]?.id ?? `out_${Date.now()}`;
      await redisService
        .recordMessage(recipient, {
          id: messageId,
          direction: 'outbound',
          type: recordedType,
          preview,
          timestamp: String(Math.floor(Date.now() / 1000)),
          status: 'sent',
        })
        .catch(() => undefined);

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
);

router.post(
  '/send-template',
  requireAdminAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = sendTemplateSchema.parse(req.body);
      const recipient = assertRecipientPermitted(parsed.to);

      let components: TemplateComponentPayload[] | undefined = parsed.components;
      if (!components && parsed.bodyVariables && parsed.bodyVariables.length > 0) {
        components = [
          {
            type: 'body',
            parameters: parsed.bodyVariables.map((value) => ({
              type: 'text',
              text: value,
            })),
          },
        ];
      }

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
          (t) =>
            t.name === parsed.templateName && t.language === parsed.languageCode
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
        components
      );

      const messageId = metaResponse.messages?.[0]?.id ?? `out_${Date.now()}`;
      await redisService
        .recordMessage(recipient, {
          id: messageId,
          direction: 'outbound',
          type: 'template',
          preview: `[Template: ${parsed.templateName} (${parsed.languageCode})]`,
          timestamp: String(Math.floor(Date.now() / 1000)),
          status: 'sent',
        })
        .catch(() => undefined);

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
);

export default router;
