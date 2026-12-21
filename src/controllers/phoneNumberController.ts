import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import { redisService } from '../services/redis';
import { ValidationError } from '../utils/errors';
import {
  getOptionalQueryString,
  getParam,
  numericIdSchema,
  paginationQuerySchema,
} from '../utils/validation';

const listPhoneNumbersQuerySchema = paginationQuerySchema.extend({
  wabaId: numericIdSchema.optional(),
  filtering: z.string().trim().min(1).optional(),
  sort: z
    .enum([
      'creation_time.asc',
      'creation_time.desc',
      'last_onboarded_time.asc',
      'last_onboarded_time.desc',
    ])
    .optional(),
});

const createPhoneNumberSchema = z.object({
  wabaId: numericIdSchema.optional(),
  phone_number: z.string().trim().min(7).max(20),
  verified_name: z.string().trim().min(2).max(75),
  cc: z.string().trim().min(1).max(5).optional(),
  migrate_phone_number: z.boolean().optional(),
  preverified_id: numericIdSchema.optional(),
});

const pinSchema = z.string().regex(/^\d{6}$/, 'PIN must be a 6-digit numeric string');

const updatePhoneNumberSchema = z
  .object({
    pin: pinSchema.optional(),
    new_display_name: z.string().trim().min(2).max(75).optional(),
    webhook_configuration: z
      .object({
        override_callback_uri: z.string().url(),
        verify_token: z.string().min(1).optional(),
      })
      .optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.pin !== undefined ||
      v.new_display_name !== undefined ||
      v.webhook_configuration !== undefined,
    { message: 'Provide pin, new_display_name, or webhook_configuration' }
  );

const registerPhoneNumberSchema = z.object({
  messaging_product: z.literal('whatsapp').default('whatsapp'),
  pin: pinSchema,
  backup: z
    .object({
      password: z.string().optional(),
      data: z.string().optional(),
    })
    .optional(),
  data_localization_region: z.unknown().optional(),
  meta_store_retention_minutes: z.unknown().optional(),
});

const requestCodeSchema = z.object({
  code_method: z.enum(['SMS', 'VOICE']),
  language: z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/, 'Use locale format like en_US'),
});

const verifyCodeSchema = z.object({
  code: z.string().regex(/^\d{4,8}$/, 'Verification code must be 4-8 digits'),
});

const updateSettingsSchema = z.union([
  z
    .object({
      calling: z.object({
        status: z.enum(['enabled', 'disabled']),
        call_icon_visibility: z.enum(['visible', 'hidden']).optional(),
        video: z.object({ status: z.enum(['enabled', 'disabled']) }).optional(),
        sip: z.object({ status: z.enum(['enabled', 'disabled']) }).optional(),
        srtp_key_exchange_protocol: z.enum(['DTLS-SRTP', 'SDES-SRTP']).optional(),
      }),
    })
    .strict(),
  z
    .object({
      user_identity_change: z.object({
        enabled: z.boolean(),
      }),
    })
    .strict(),
  z
    .object({
      payload_encryption: z
        .object({
          status: z.enum(['enabled', 'disabled']),
          client_encryption_key: z.string().min(1).optional(),
        })
        .refine((v) => v.status !== 'enabled' || Boolean(v.client_encryption_key), {
          message: 'client_encryption_key is required when enabling payload_encryption',
        }),
    })
    .strict(),
  z
    .object({
      storage_configuration: z.object({
        enabled: z.boolean(),
        region: z.string().min(2).max(10).optional(),
      }),
    })
    .strict(),
]);

const setEncryptionSchema = z.object({
  business_public_key: z
    .string()
    .trim()
    .refine(
      (k) => k.includes('BEGIN PUBLIC KEY') && k.includes('END PUBLIC KEY'),
      'business_public_key must be a PEM-formatted RSA public key'
    ),
});

const updateCommerceSettingsSchema = z
  .object({
    is_cart_enabled: z.boolean().optional(),
    is_catalog_visible: z.boolean().optional(),
  })
  .refine((v) => v.is_cart_enabled !== undefined || v.is_catalog_visible !== undefined, {
    message: 'Provide is_cart_enabled or is_catalog_visible',
  });

const e164PhoneSchema = z.string().regex(/^\+[1-9]\d{1,14}$/, 'Must be E.164 format (+...)');

const updateComplianceSchema = z
  .object({
    messaging_product: z.literal('whatsapp').default('whatsapp'),
    entity_name: z.string().trim().min(2).max(128),
    entity_type: z.enum([
      'LIMITED_LIABILITY_PARTNERSHIP',
      'SOLE_PROPRIETORSHIP',
      'PARTNERSHIP',
      'PUBLIC_COMPANY',
      'PRIVATE_COMPANY',
      'OTHER',
    ]),
    entity_type_custom: z.string().trim().max(1024).optional(),
    is_registered: z.boolean().optional(),
    grievance_officer_details: z.object({
      name: z.string().trim().min(1).max(128),
      email: z.string().email().max(128),
      mobile_number: e164PhoneSchema.optional(),
      landline_number: e164PhoneSchema.optional(),
    }),
    customer_care_details: z.object({
      email: z.string().email().max(128),
      mobile_number: e164PhoneSchema.optional(),
      landline_number: e164PhoneSchema.optional(),
    }),
  })
  .superRefine((val, ctx) => {
    if (val.entity_type === 'OTHER' && !val.entity_type_custom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['entity_type_custom'],
        message: 'entity_type_custom is required when entity_type is OTHER',
      });
    }
    if (
      val.is_registered !== undefined &&
      val.entity_type !== 'OTHER' &&
      val.entity_type !== 'PARTNERSHIP'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['is_registered'],
        message: 'is_registered can only be used with OTHER or PARTNERSHIP entity types',
      });
    }
  });

const conversationalAutomationSchema = z.object({
  enable_welcome_message: z.boolean().optional(),
  prompts: z.array(z.string().min(1).max(80)).max(3).optional(),
  commands: z
    .array(
      z.object({
        command_name: z
          .string()
          .min(1)
          .max(30)
          .regex(/^[a-zA-Z0-9_]+$/),
        command_description: z.string().min(1).max(256),
      })
    )
    .max(30)
    .optional(),
});

const updateObaSchema = z.object({
  business_website_url: z.string().url(),
  primary_country_of_operation: z.string().trim().min(2).max(64),
  primary_language: z.string().trim().min(2).max(32).optional(),
  parent_business_or_brand: z.string().trim().max(255).optional(),
  supporting_links: z.array(z.string().url()).min(5).max(10).optional(),
  additional_supporting_information: z.string().trim().max(1000).optional(),
});

const messageHistoryQuerySchema = paginationQuerySchema.extend({
  message_id: z.string().trim().min(1).optional(),
});

const messageHistoryEventsQuerySchema = paginationQuerySchema.extend({
  status_filter: z
    .enum(['SENT', 'DELIVERED', 'READ', 'FAILED', 'DELETED'])
    .optional(),
});

export async function listPhoneNumbers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listPhoneNumbersQuerySchema.parse(req.query);
    const { wabaId, ...params } = query;
    const result = await metaGraphApi.listWabaPhoneNumbers(params, wabaId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function createPhoneNumber(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = createPhoneNumberSchema.parse(req.body);
    const { wabaId, ...payload } = parsed;
    const result = await metaGraphApi.createWabaPhoneNumber(payload, wabaId);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getPhoneNumberById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getPhoneNumberById(phoneNumberId, fields);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updatePhoneNumber(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = updatePhoneNumberSchema.parse(req.body);
    const result = await metaGraphApi.updatePhoneNumber(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function registerPhoneNumber(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const parsed = registerPhoneNumberSchema.parse(req.body);
    if (
      parsed.data_localization_region !== undefined ||
      parsed.meta_store_retention_minutes !== undefined
    ) {
      throw new ValidationError(
        'data_localization_region and meta_store_retention_minutes are deprecated in Graph API v21+; configure storage_configuration via POST /api/v1/phone-numbers/:phoneNumberId/settings instead'
      );
    }

    const result = await metaGraphApi.registerPhoneNumber(
      {
        messaging_product: parsed.messaging_product,
        pin: parsed.pin,
        ...(parsed.backup ? { backup: parsed.backup } : {}),
      },
      phoneNumberId
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function deregisterPhoneNumber(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const result = await metaGraphApi.deregisterPhoneNumber(phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function requestVerificationCode(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = requestCodeSchema.parse(req.body);
    const result = await metaGraphApi.requestVerificationCode(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function verifyPhoneNumberCode(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = verifyCodeSchema.parse(req.body);
    const result = await metaGraphApi.verifyPhoneNumberCode(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getPhoneNumberSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const includeSip =
      req.query.include_sip_credentials === 'true'
        ? true
        : req.query.include_sip_credentials === 'false'
          ? false
          : undefined;
    const result = await metaGraphApi.getPhoneNumberSettings(phoneNumberId, includeSip);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updatePhoneNumberSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = updateSettingsSchema.parse(req.body);
    const result = await metaGraphApi.updatePhoneNumberSettings(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getEncryptionPublicKey(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getBusinessEncryptionPublicKey(phoneNumberId, fields);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function setEncryptionPublicKey(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const parsed = setEncryptionSchema.parse(req.body);
    const result = await metaGraphApi.setBusinessEncryptionPublicKey(
      parsed.business_public_key,
      phoneNumberId
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getCommerceSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const result = await metaGraphApi.getCommerceSettings(phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateCommerceSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = updateCommerceSettingsSchema.parse(req.body);
    const result = await metaGraphApi.updateCommerceSettings(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getComplianceInfo(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getBusinessComplianceInfo(phoneNumberId, fields);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateComplianceInfo(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = updateComplianceSchema.parse(req.body);
    const result = await metaGraphApi.updateBusinessComplianceInfo(payload, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getConversationalAutomation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const result = await metaGraphApi.getConversationalAutomation(phoneNumberId);
    await redisService.cacheConversationalAutomation(phoneNumberId, result).catch(() => undefined);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function configureConversationalAutomation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = conversationalAutomationSchema.parse(req.body);
    const result = await metaGraphApi.configureConversationalAutomation(
      payload,
      phoneNumberId
    );
    await redisService.invalidateConversationalAutomationCache(phoneNumberId).catch(() => undefined);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getOfficialBusinessAccountStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getOfficialBusinessAccountStatus(
      phoneNumberId,
      fields
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function updateOfficialBusinessAccountStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const payload = updateObaSchema.parse(req.body);
    const result = await metaGraphApi.updateOfficialBusinessAccountStatus(
      payload,
      phoneNumberId
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getMessageHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const phoneNumberId = numericIdSchema.parse(getParam(req, 'phoneNumberId'));
    const query = messageHistoryQuerySchema.parse(req.query);
    const result = await metaGraphApi.getMessageHistory(query, phoneNumberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getMessageHistoryEvents(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const messageHistoryId = numericIdSchema.parse(getParam(req, 'messageHistoryId'));
    const query = messageHistoryEventsQuerySchema.parse(req.query);
    const result = await metaGraphApi.getMessageHistoryEvents(messageHistoryId, query);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getBotDetails(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const botId = numericIdSchema.parse(getParam(req, 'botId'));
    const fields = getOptionalQueryString(req, 'fields');
    const result = await metaGraphApi.getBotDetails(botId, fields);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
