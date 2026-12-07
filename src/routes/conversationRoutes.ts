import { Router, type NextFunction, type Request, type Response } from 'express';
import { requireAdminAuth } from '../middleware/auth';
import { assertValidPhoneNumber } from '../services/recipientPolicy';
import { redisService } from '../services/redis';
import { NotFoundError } from '../utils/errors';

const router = Router();

router.get(
  '/',
  requireAdminAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const conversations = await redisService.listConversations();
      res.status(200).json({
        success: true,
        data: {
          count: conversations.length,
          conversations,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  '/:phone',
  requireAdminAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawPhone = Array.isArray(req.params.phone)
        ? req.params.phone[0]
        : req.params.phone;
      const phone = assertValidPhoneNumber(rawPhone ?? '');
      const conversation = await redisService.getConversation(phone);

      if (!conversation) {
        throw new NotFoundError(
          `No active temporary conversation state found for ${phone}`
        );
      }

      res.status(200).json({
        success: true,
        data: conversation,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
