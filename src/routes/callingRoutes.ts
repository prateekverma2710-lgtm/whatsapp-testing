import { Router } from 'express';
import { checkCallPermissions, manageCall } from '../controllers/callingController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/permissions', requireAdminAuth, checkCallPermissions);
router.post('/', requireAdminAuth, manageCall);

export default router;
