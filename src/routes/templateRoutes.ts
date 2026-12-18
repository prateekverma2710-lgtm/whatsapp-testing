import { Router } from 'express';
import {
  createTemplate,
  deleteTemplate,
  editTemplate,
  getTemplateById,
  listTemplates,
  syncTemplates,
} from '../controllers/templateController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.get('/', requireAdminAuth, listTemplates);
router.post('/', requireAdminAuth, createTemplate);
router.delete('/', requireAdminAuth, deleteTemplate);
router.post('/sync', requireAdminAuth, syncTemplates);
router.get('/:templateId', requireAdminAuth, getTemplateById);
router.post('/:templateId', requireAdminAuth, editTemplate);

export default router;
