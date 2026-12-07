import { env, normalizePhoneNumber, parseAllowedTestNumbers } from '../config/env';
import { ForbiddenError, ValidationError } from '../utils/errors';

export function assertValidPhoneNumber(phone: string): string {
  const normalized = normalizePhoneNumber(phone);
  if (normalized.length < 7 || normalized.length > 15) {
    throw new ValidationError(
      'Phone number must contain between 7 and 15 digits (E.164 format without + or with +)'
    );
  }
  return normalized;
}

export function isRecipientPermitted(phone: string): boolean {
  const allowed = parseAllowedTestNumbers(env.ALLOWED_TEST_NUMBERS);
  if (allowed.length === 0) return true;
  const normalized = normalizePhoneNumber(phone);
  return allowed.includes(normalized);
}

export function assertRecipientPermitted(phone: string): string {
  const normalized = assertValidPhoneNumber(phone);
  if (!isRecipientPermitted(normalized)) {
    throw new ForbiddenError(
      `Recipient number ${normalized} is not in ALLOWED_TEST_NUMBERS`,
      { recipient: normalized }
    );
  }
  return normalized;
}
