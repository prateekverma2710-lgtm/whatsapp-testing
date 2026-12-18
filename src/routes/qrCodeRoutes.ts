import { Router } from 'express';
import {
  createOrUpdateQrCode,
  deleteQrCode,
  getQrCode,
  listQrCodes,
} from '../controllers/qrCodeController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAdminAuth, listQrCodes);
router.post('/', requireAdminAuth, createOrUpdateQrCode);
router.get('/:codeId', requireAdminAuth, getQrCode);
router.delete('/:codeId', requireAdminAuth, deleteQrCode);

export default router;
