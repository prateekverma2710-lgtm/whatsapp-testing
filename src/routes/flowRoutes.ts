import { Router } from 'express';
import {
  createFlow,
  deleteFlow,
  deprecateFlow,
  getFlow,
  listFlowAssets,
  listFlows,
  migrateFlows,
  publishFlow,
  updateFlowJson,
  updateFlowMetadata,
} from '../controllers/flowController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAdminAuth, listFlows);
router.post('/', requireAdminAuth, createFlow);
router.post('/migrate', requireAdminAuth, migrateFlows);

router.get('/:flowId', requireAdminAuth, getFlow);
router.post('/:flowId', requireAdminAuth, updateFlowMetadata);
router.delete('/:flowId', requireAdminAuth, deleteFlow);

router.get('/:flowId/assets', requireAdminAuth, listFlowAssets);
router.post('/:flowId/assets', requireAdminAuth, updateFlowJson);
router.post('/:flowId/publish', requireAdminAuth, publishFlow);
router.post('/:flowId/deprecate', requireAdminAuth, deprecateFlow);

export default router;
