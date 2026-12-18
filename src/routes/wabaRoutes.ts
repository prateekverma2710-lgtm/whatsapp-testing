import { Router } from 'express';
import {
  addAssignedUser,
  getWabaActivities,
  getWabaDetails,
  listAssignedUsers,
  listSubscribedApps,
  removeAssignedUser,
  subscribeToWabaWebhooks,
  unsubscribeFromWabaWebhooks,
  updateWaba,
} from '../controllers/wabaController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAdminAuth, getWabaDetails);
router.post('/', requireAdminAuth, updateWaba);
router.get('/activities', requireAdminAuth, getWabaActivities);

router.get('/subscriptions', requireAdminAuth, listSubscribedApps);
router.post('/subscriptions', requireAdminAuth, subscribeToWabaWebhooks);
router.delete('/subscriptions', requireAdminAuth, unsubscribeFromWabaWebhooks);

router.get('/users', requireAdminAuth, listAssignedUsers);
router.post('/users', requireAdminAuth, addAssignedUser);
router.delete('/users', requireAdminAuth, removeAssignedUser);

export default router;
