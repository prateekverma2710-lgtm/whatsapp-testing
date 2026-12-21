import { Router } from 'express';
import {
  configureConversationalAutomation,
  createPhoneNumber,
  deregisterPhoneNumber,
  getComplianceInfo,
  getCommerceSettings,
  getConversationalAutomation,
  getEncryptionPublicKey,
  getMessageHistory,
  getOfficialBusinessAccountStatus,
  getPhoneNumberById,
  getPhoneNumberSettings,
  listPhoneNumbers,
  registerPhoneNumber,
  requestVerificationCode,
  setEncryptionPublicKey,
  updateCommerceSettings,
  updateComplianceInfo,
  updateOfficialBusinessAccountStatus,
  updatePhoneNumber,
  updatePhoneNumberSettings,
  verifyPhoneNumberCode,
} from '../controllers/phoneNumberController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAdminAuth, listPhoneNumbers);
router.post('/', requireAdminAuth, createPhoneNumber);

router.get('/:phoneNumberId', requireAdminAuth, getPhoneNumberById);
router.post('/:phoneNumberId', requireAdminAuth, updatePhoneNumber);

router.post('/:phoneNumberId/register', requireAdminAuth, registerPhoneNumber);
router.post('/:phoneNumberId/deregister', requireAdminAuth, deregisterPhoneNumber);
router.post('/:phoneNumberId/request-code', requireAdminAuth, requestVerificationCode);
router.post('/:phoneNumberId/verify-code', requireAdminAuth, verifyPhoneNumberCode);

router.get('/:phoneNumberId/settings', requireAdminAuth, getPhoneNumberSettings);
router.post('/:phoneNumberId/settings', requireAdminAuth, updatePhoneNumberSettings);

router.get('/:phoneNumberId/encryption', requireAdminAuth, getEncryptionPublicKey);
router.post('/:phoneNumberId/encryption', requireAdminAuth, setEncryptionPublicKey);

router.get('/:phoneNumberId/commerce-settings', requireAdminAuth, getCommerceSettings);
router.post('/:phoneNumberId/commerce-settings', requireAdminAuth, updateCommerceSettings);

router.get('/:phoneNumberId/compliance-info', requireAdminAuth, getComplianceInfo);
router.post('/:phoneNumberId/compliance-info', requireAdminAuth, updateComplianceInfo);

router.get(
  '/:phoneNumberId/conversational-automation',
  requireAdminAuth,
  getConversationalAutomation
);
router.post(
  '/:phoneNumberId/conversational-automation',
  requireAdminAuth,
  configureConversationalAutomation
);

router.get(
  '/:phoneNumberId/official-business-account',
  requireAdminAuth,
  getOfficialBusinessAccountStatus
);
router.post(
  '/:phoneNumberId/official-business-account',
  requireAdminAuth,
  updateOfficialBusinessAccountStatus
);

router.get('/:phoneNumberId/message-history', requireAdminAuth, getMessageHistory);

export default router;
