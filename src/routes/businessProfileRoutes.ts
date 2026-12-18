import { Router } from 'express';
import {
  getBusinessProfile,
  getBusinessProfileById,
  updateBusinessProfile,
  updateBusinessProfileById,
} from '../controllers/businessProfileController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAdminAuth, getBusinessProfile);
router.post('/', requireAdminAuth, updateBusinessProfile);
router.get('/:profileId', requireAdminAuth, getBusinessProfileById);
router.post('/:profileId', requireAdminAuth, updateBusinessProfileById);

export default router;
