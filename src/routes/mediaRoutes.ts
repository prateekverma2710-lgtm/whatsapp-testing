import { Router } from 'express';
import {
  deleteMedia,
  downloadMedia,
  retrieveMediaUrl,
  uploadMedia,
} from '../controllers/mediaController';
import { requireAdminAuth } from '../middleware/auth';

const router = Router();

router.post('/upload', requireAdminAuth, uploadMedia);
router.get('/:mediaId', requireAdminAuth, retrieveMediaUrl);
router.get('/:mediaId/download', requireAdminAuth, downloadMedia);
router.delete('/:mediaId', requireAdminAuth, deleteMedia);

export default router;
