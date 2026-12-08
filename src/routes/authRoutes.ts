import { Router } from 'express';
import multer from 'multer';
import { registerCitizen, login, logout, uploadProfilePicture } from '../controllers/authController';
import { authenticate, type AuthRequest } from '../middlewares/authMiddleware';
import { authLimiter } from '../middlewares/rateLimiter';
import { validateBody } from '../middlewares/validate';
import { registerSchema, loginSchema } from '../validation/schemas';
import { createUpload } from '../utils/upload';

const upload = createUpload({
  prefix: 'profile',
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  maxFileSizeBytes: 2 * 1024 * 1024,
  maxFiles: 1,
  fileTypeError: 'Only JPG, PNG, and WEBP images are allowed'
});

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), registerCitizen);
router.post('/login', authLimiter, validateBody(loginSchema), login);

router.post('/logout', authenticate, logout);

router.post('/profile-picture', authenticate, (req: AuthRequest, res, next) => {
  if (req.user?.role === 'Citizen') {
    res.status(403).json({ message: 'Citizen profile pictures are read-only.' });
    return;
  }
  upload.single('profilePic')(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Profile picture must be 2MB or smaller'
        : error.message;
      res.status(400).json({ message });
      return;
    }
    if (error) {
      res.status(400).json({ message: (error as Error).message });
      return;
    }
    next();
  });
}, uploadProfilePicture);

export default router;
