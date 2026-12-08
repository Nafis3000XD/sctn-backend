import { getStoredDocument, getStoredPrescription } from '../controllers/privateFileController';
import { Router } from 'express';
import multer from 'multer';
import { authenticate, authorizeRole } from '../middlewares/authMiddleware';
import { uploadDocument, getDocuments } from '../controllers/documentController';
import { createUpload } from '../utils/upload';

const upload = createUpload({
  prefix: 'document',
  allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxFiles: 1,
  fileTypeError: 'Only PDF, JPG, PNG, and WEBP files are allowed'
});

const router = Router();

router.use(authenticate);
router.get('/:id/file', authorizeRole(['Citizen', 'Admin', 'IntelligenceDepartment']), getStoredDocument);
router.get('/visits/:id/:kind', authorizeRole(['Citizen', 'Doctor', 'Admin', 'IntelligenceDepartment']), getStoredPrescription);

router.use(authorizeRole(['Citizen']));

router.post('/upload', (req, res, next) => {
  upload.single('document')(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Document must be 5MB or smaller'
        : error.message;
      res.status(400).json({ message });
      return;
    }
    if (error instanceof Error) {
      res.status(400).json({ message: error.message });
      return;
    }
    next();
  });
}, uploadDocument);
router.get('/', getDocuments);

export default router;
