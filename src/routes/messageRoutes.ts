import { Router } from 'express';
import {
  markMessageAsRead,
  sendMarketingMessage,
  sendMessage,
  sendTemplateMessage,
} from '../controllers/messageController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.post('/send', requireAdminAuth, sendMessage);
router.post('/send-template', requireAdminAuth, sendTemplateMessage);
router.post('/mark-read', requireAdminAuth, markMessageAsRead);
router.post('/marketing', requireAdminAuth, sendMarketingMessage);

export default router;
