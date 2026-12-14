import {
  credentialSchema, informationSchema, listCitizenNameCorrections, nameCorrectionPasskeyOptions,
  nameCorrectionPassword, nameCorrectionVerifyPasskey, passwordSchema, provideMoreInformation,
  startNameCorrection, submissionSchema, submitNameCorrection
} from '../controllers/nameCorrectionController';
import { finishPasskeyEnrollment, passkeyEnrollmentOptions } from '../utils/correctionPasskeys';
import { authLimiter } from '../middlewares/rateLimiter';
import rateLimit from 'express-rate-limit';
import type { AuthRequest } from '../middlewares/authMiddleware';
import { validateBody } from '../middlewares/validate';
import { listCorrections, verifyCorrection, verifyCorrectionSchema, submitCorrection, submitCorrectionSchema } from '../controllers/changeRequestController';
import { Router } from 'express';
import { authenticate, authorizeRole } from '../middlewares/authMiddleware';
import {
  getProfile,
  getAlerts,
  getSupportMessages,
  sendSupportMessage,
  getFineLogsForCitizen,
  getCrimeLogsForCitizen
} from '../controllers/citizenController';

const router = Router();

router.use(authenticate);
router.use(authorizeRole(['Citizen']));

const correctionAttempts = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 15,
  keyGenerator: req => (req as AuthRequest).user!.userId
});
const passwordAttempts = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5, skipSuccessfulRequests: true,
  keyGenerator: req => (req as AuthRequest).user!.userId,
  message: { message: 'Too many verification attempts. Try again in 10 minutes.' }
});

router.get('/name-corrections', listCitizenNameCorrections);
router.post('/name-corrections/attempts', correctionAttempts, startNameCorrection);
router.post('/name-corrections/attempts/:id/password', authLimiter, passwordAttempts, validateBody(passwordSchema), nameCorrectionPassword);
router.post('/name-corrections/attempts/:id/passkey/options', correctionAttempts, nameCorrectionPasskeyOptions);
router.post('/name-corrections/attempts/:id/passkey/verify', correctionAttempts, validateBody(credentialSchema), nameCorrectionVerifyPasskey);
router.post('/name-corrections/attempts/:id/submit', validateBody(submissionSchema), submitNameCorrection);
router.post('/name-corrections/:id/information', validateBody(informationSchema), provideMoreInformation);
router.post('/correction-passkeys/options', authLimiter, passwordAttempts, validateBody(passwordSchema), passkeyEnrollmentOptions);
router.post('/correction-passkeys/verify', correctionAttempts, validateBody(credentialSchema), finishPasskeyEnrollment);

router.get('/profile', getProfile);
router.get('/alerts', getAlerts);
router.get('/change-requests', listCorrections(false));
router.post('/change-requests/verify', rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  keyGenerator: req => (req as AuthRequest).user!.userId,
  skipSuccessfulRequests: true,
  message: { message: 'Too many verification attempts. Try again in 10 minutes.' }
}), validateBody(verifyCorrectionSchema), verifyCorrection);
router.post('/change-requests', validateBody(submitCorrectionSchema), submitCorrection);
router.get('/support-messages', getSupportMessages);
router.post('/support-messages', sendSupportMessage);

router.get('/fines', getFineLogsForCitizen);
router.get('/crime-logs', getCrimeLogsForCitizen);

export default router;
