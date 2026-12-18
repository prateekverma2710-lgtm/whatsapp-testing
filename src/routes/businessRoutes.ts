import { Router } from 'express';
import {
  getBusinessPortfolio,
  getClientWabas,
  getCreditLines,
  getOwnedWabas,
} from '../controllers/businessController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/:businessId', requireAdminAuth, getBusinessPortfolio);
router.get('/:businessId/owned-wabas', requireAdminAuth, getOwnedWabas);
router.get('/:businessId/client-wabas', requireAdminAuth, getClientWabas);
router.get('/:businessId/extended-credits', requireAdminAuth, getCreditLines);

export default router;
