import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import { careersController } from '../controllers/careersController';
import { authenticate } from '../middleware/auth';
import { resumeAiRateLimit } from '../middleware/companionRateLimit';

export const careersRoutes = Router();
const resumeUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

function parseResumeUpload(req: Request, res: Response, next: NextFunction): void {
  resumeUpload.single('resume')(req, res, (error) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Resume PDF must be 5 MB or smaller.' });
      return;
    }
    if (error) {
      res.status(400).json({ error: 'Could not read the uploaded resume.' });
      return;
    }
    next();
  });
}

careersRoutes.get('/hub', (req, res, next) => {
  void careersController.getHub(req, res).catch(next);
});
careersRoutes.post('/hub/refresh', (req, res, next) => {
  void careersController.refreshHub(req, res).catch(next);
});
careersRoutes.post('/resume/suggest', resumeAiRateLimit, (req, res, next) => {
  void careersController.suggestResume(req, res).catch(next);
});
careersRoutes.post('/resume/tailor', authenticate, resumeAiRateLimit, (req, res, next) => {
  void careersController.tailorResume(req, res).catch(next);
});
careersRoutes.post('/resume/import', authenticate, parseResumeUpload, (req, res, next) => {
  void careersController.importResume(req, res).catch(next);
});
