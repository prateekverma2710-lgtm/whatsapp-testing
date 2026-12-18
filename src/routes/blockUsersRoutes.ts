import { Router } from 'express';
import {
  blockUsers,
  getBlockedUsers,
  unblockUsers,
} from '../controllers/blockUsersController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAdminAuth, getBlockedUsers);
router.post('/', requireAdminAuth, blockUsers);
router.delete('/', requireAdminAuth, unblockUsers);

export default router;
