import { env } from '../config/env';
import { formatErrorForLog, logger } from '../utils/logger';
import { metaGraphApi } from './metaGraphApi';
import { redisService } from './redis';

/**
 * Fetches Icebreaker prompts configured in Meta Business Suite / WhatsApp Manager
 * via Graph API (`GET /{phoneNumberId}?fields=conversational_automation`), with
 * Redis caching. Never invents fallback/custom icebreakers.
 */
export async function getMetaIcebreakerPrompts(
  phoneNumberId?: string,
  requestId?: string
): Promise<string[]> {
  const effectivePhoneId = phoneNumberId || env.META_PHONE_NUMBER_ID;
  if (!effectivePhoneId) {
    logger.warn(
      {
        event: 'meta.icebreakers.phone_id_missing',
        requestId,
      },
      'Cannot fetch Meta icebreakers: phoneNumberId is not configured'
    );
    return [];
  }

  const cached = await redisService
    .getCachedConversationalAutomation(effectivePhoneId)
    .catch(() => null);

  if (cached) {
    const prompts = (cached.prompts ?? []).map((p) => p.trim()).filter((p) => p.length > 0);
    logger.debug(
      {
        event: 'meta.icebreakers.cache_hit',
        requestId,
        phoneNumberId: effectivePhoneId,
        count: prompts.length,
      },
      'Loaded Meta icebreaker prompts from Redis cache'
    );
    return prompts;
  }

  try {
    const settings = await metaGraphApi.getConversationalAutomation(effectivePhoneId);
    await redisService
      .cacheConversationalAutomation(effectivePhoneId, settings)
      .catch(() => undefined);

    const prompts = (settings.prompts ?? [])
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    if (prompts.length === 0) {
      logger.debug(
        {
          event: 'meta.icebreakers.empty',
          requestId,
          phoneNumberId: effectivePhoneId,
        },
        'No icebreaker prompts are configured in Meta Suite for this phone number'
      );
    } else {
      logger.debug(
        {
          event: 'meta.icebreakers.fetched',
          requestId,
          phoneNumberId: effectivePhoneId,
          count: prompts.length,
        },
        'Fetched Meta icebreaker prompts from Meta Suite'
      );
    }

    return prompts;
  } catch (err) {
    logger.warn(
      {
        event: 'meta.icebreakers.fetch_failed',
        requestId,
        phoneNumberId: effectivePhoneId,
        error: formatErrorForLog(err),
      },
      'Failed to fetch icebreaker prompts from Meta Suite'
    );
    return [];
  }
}
