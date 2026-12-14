import rateLimit from 'express-rate-limit';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorizeRole, type AuthRequest } from '../middlewares/authMiddleware';
import { validateBody } from '../middlewares/validate';
import { getGeneralAnswer, hasPrivateDetails } from '../services/groqAssistant';

const router = Router();
const question = z.string().trim().min(1).max(300);
const questionSchema = z.strictObject({
  question,
  history: z.array(z.strictObject({ question, answer: z.string().trim().min(1).max(800) })).max(3).default([])
});
const limit = rateLimit({
  windowMs: 60_000,
  limit: 12,
  keyGenerator: req => (req as AuthRequest).user!.userId,
  message: { message: 'Please wait a moment before asking another question.' }
});

router.post('/answer', authenticate, authorizeRole(['Citizen']), limit, validateBody(questionSchema), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (hasPrivateDetails(req.body.question)) {
    res.status(400).json({ message: 'Remove passwords, security codes, and personal identifiers before asking.' });
    return;
  }
  const answer = await getGeneralAnswer(req.body.question, req.body.history);
  if (!answer) {
    res.status(503).json({ message: 'General answers are temporarily unavailable. Try again in a moment. You can still use the correction tools.' });
    return;
  }
  res.json({ answer });
});

export default router;

