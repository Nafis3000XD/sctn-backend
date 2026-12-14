import jwt from 'jsonwebtoken';
import prisma from '../db';
import { Router } from 'express';
import { clearMediaSession } from '../utils/mediaSession';
import { registerCitizen, login, uploadProfilePicture } from '../controllers/authController';
import { authenticate, getJwtSecret } from '../middlewares/authMiddleware';
import { authLimiter } from '../middlewares/rateLimiter';
import { validateBody } from '../middlewares/validate';
import { registerSchema, loginSchema } from '../validation/schemas';
import { createUpload, validateUploads } from '../utils/upload';

const upload = createUpload({
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  maxFileSizeBytes: 2 * 1024 * 1024,
  maxFiles: 1,
  fileTypeError: 'Only JPG, PNG, and WEBP images are allowed'
});

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), registerCitizen);
router.post('/login', authLimiter, validateBody(loginSchema), login);

router.post('/logout', async (req, res) => {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const claims = readLogoutClaims(header.slice(7));
    if (claims) await prisma.correctionSession.updateMany({
      where: { id: claims.id, userId: claims.userId, revokedAt: null }, data: { revokedAt: new Date() }
    });
  }
  clearMediaSession(res);
  res.sendStatus(204);
});

router.post('/profile-picture', authenticate, validateUploads(upload.single('profilePic')), uploadProfilePicture);

function readLogoutClaims(token: string) {
  try {
    const claims = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
    if (typeof claims !== 'string' && typeof claims.userId === 'string' && typeof claims.jti === 'string') {
      return { id: claims.jti, userId: claims.userId };
    }
  } catch {
    // A missing or expired session can still clear the media cookie.
  }
  return null;
}

export default router;
