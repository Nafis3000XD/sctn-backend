import { citizenCorrectionRoutes } from './correctionRoutes';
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

router.use('/correction-requests', citizenCorrectionRoutes);

router.get('/profile', getProfile);
router.get('/alerts', getAlerts);
router.post(['/basic', '/identity', '/education', '/financial', '/medical', '/crime'], (_req, res) => {
  res.status(409).json({ message: 'Citizen records are read-only. Use the SCTN Assistant to request a correction.' });
});
router.get('/support-messages', getSupportMessages);
router.post('/support-messages', sendSupportMessage);

router.get('/fines', getFineLogsForCitizen);
router.get('/crime-logs', getCrimeLogsForCitizen);

export default router;
