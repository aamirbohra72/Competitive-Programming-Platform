import { Router } from 'express';
import { companionController } from '../controllers/companionController';
import { authenticate, requireAdmin } from '../middleware/auth';
import { companionRateLimit } from '../middleware/companionRateLimit';
import multer from 'multer';

export const companionRoutes = Router();
const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, fieldSize: 1200 } });

companionRoutes.get('/status', authenticate, requireAdmin, (req, res, next) => {
  void companionController.status(req, res).catch(next);
});

// Reading and deleting one's own history costs no model tokens, so it does not use the chat quota.
companionRoutes.get('/history', authenticate, (req, res, next) => {
  void companionController.history(req, res).catch(next);
});

companionRoutes.delete('/memory', authenticate, (req, res, next) => {
  void companionController.forget(req, res).catch(next);
});

companionRoutes.post('/chat', authenticate, companionRateLimit, (req, res, next) => {
  void companionController.chat(req, res).catch(next);
});

companionRoutes.post('/image', authenticate, companionRateLimit, (req, res, next) => {
  imageUpload.single('image')(req, res, (error) => {
    if (error) {
      res.status(400).json({ error: 'Upload one PNG or JPEG screenshot up to 2 MB.' });
      return;
    }
    void companionController.image(req, res).catch(next);
  });
});
