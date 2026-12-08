import { adminCorrectionRoutes } from './correctionRoutes';
import { Router } from 'express';
import { authenticate, authorizeRole } from '../middlewares/authMiddleware';
import { 
  getDashboardStats, 
  getFraudAlerts, 
  getUsers, 
  resolveFraudAlert, 
  createUser, 
  getAuditLogs, 
  getConsentRequests, 
  toggleUserStatus,
  getSupportThreads,
  getSupportThreadMessages,
  replySupportThread,
  updateSupportThreadStatus
} from '../controllers/adminController';

const router = Router();

router.use(authenticate);
router.use(authorizeRole(['Admin']));

router.use('/correction-requests', adminCorrectionRoutes);

router.get('/stats', getDashboardStats);
router.get('/fraud-alerts', getFraudAlerts);
router.post('/fraud-alerts/resolve', resolveFraudAlert);
router.get('/users', getUsers);
router.post('/users', createUser);
router.post('/users/toggle-status', toggleUserStatus);
router.get('/audit-logs', getAuditLogs);
router.get('/consent-requests', getConsentRequests);
router.get('/support-tickets', getSupportThreads);
router.get('/support-tickets/:citizenId', getSupportThreadMessages);
router.post('/support-tickets/:citizenId', replySupportThread);
router.post('/support-tickets/:citizenId/status', updateSupportThreadStatus);

export default router;
