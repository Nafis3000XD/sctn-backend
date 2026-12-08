import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import prisma from '../db';
import { requireCurrentSession, type AuthRequest } from '../middlewares/authMiddleware';
import { CorrectionError, correctionFields, currentValue, demoVerificationEnabled, displayValue,
  fieldSchema, statuses, type CorrectionField } from '../services/correctionPolicy';
import { correctionDto, getCorrection, getEvidence, listCorrections, ownedProfile, previewCorrection,
  reviewCorrection, submitCorrection } from '../services/corrections';

export const citizenCorrectionRoutes = Router();
export const adminCorrectionRoutes = Router();

for (const router of [citizenCorrectionRoutes, adminCorrectionRoutes]) {
  router.use(requireCurrentSession);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
}

const limiter = (limit: number) => rateLimit({
  windowMs: 15 * 60_000,
  limit,
  keyGenerator: (req: AuthRequest) => req.user!.userId,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many attempts. Try again in 15 minutes.' },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 4, fieldSize: 4096, parts: 6 },
}).single('evidence');

const validEvidence = (file: Express.Multer.File) => {
  const bytes = file.buffer;
  switch (file.mimetype) {
    case 'application/pdf':
      return bytes.subarray(0, 5).toString() === '%PDF-'
        && bytes.length > 20 && bytes.subarray(-1024).toString().trimEnd().endsWith('%%EOF');
    case 'image/jpeg':
      return bytes.length > 4 && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
        && bytes.subarray(-2).equals(Buffer.from([255, 217]));
    case 'image/png':
      return bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
        && bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex'));
    default: return false;
  }
};

const inputSchema = z.strictObject({
  field: fieldSchema,
  proposedValue: z.string().trim().min(1, 'Enter the requested value.').max(1000),
  reason: z.string().trim().min(5, 'Explain the reason for the correction in at least 5 characters.')
    .max(1500, 'Keep the reason to 1,500 characters.'),
});
const submitSchema = inputSchema.extend({
  confirmation: z.string().regex(/^\d{13}\.[a-f0-9]{64}$/, 'Review the correction before submitting.'),
});
const querySchema = z.object({
  field: fieldSchema.optional(),
  status: z.enum(statuses).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  sort: z.enum(['newest', 'oldest']).default('newest'),
});
const reviewSchema = z.strictObject({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(1500).optional(),
}).refine(value => value.decision !== 'REJECTED' || (value.note?.length ?? 0) >= 5,
  { message: 'Provide a rejection reason of at least 5 characters.' });

function ownerScope(req: AuthRequest) {
  return { citizen: { userId: req.user!.userId } };
}

citizenCorrectionRoutes.get('/fields', async (req: AuthRequest, res) => {
  const profile = await ownedProfile(req.user!.userId);
  const isDemo = req.user!.isDemoAccount && demoVerificationEnabled();
  const simulated = isDemo && !!req.session!.demoVerifiedUntil && req.session!.demoVerifiedUntil > new Date();
  res.json({
    citizenReference: profile.citizenId,
    demoAvailable: !!isDemo,
    fields: Object.entries(correctionFields).map(([key, config]) => {
      const field = key as CorrectionField;
      const available = !config.sensitive || simulated;
      return { field, label: config.label, kind: config.kind, available, sensitive: config.sensitive,
        currentValue: available ? displayValue(field, currentValue(profile, field)) : null };
    }),
  });
});

citizenCorrectionRoutes.post('/demo-verification', limiter(10), async (req: AuthRequest, res) => {
  if (!req.user!.isDemoAccount || !demoVerificationEnabled()) {
    throw new CorrectionError(403, 'Simulated verification is available only for enabled demo accounts.');
  }
  await ownedProfile(req.user!.userId);
  const now = new Date();
  const updated = await prisma.authSession.updateMany({
    where: { id: req.session!.id, userId: req.user!.userId, expiresAt: { gt: now } },
    data: { demoVerifiedUntil: new Date(now.getTime() + 15 * 60_000) },
  });
  if (!updated.count) throw new CorrectionError(401, 'Please sign in again.');
  res.sendStatus(204);
});

citizenCorrectionRoutes.post('/preview', limiter(30), upload, async (req: AuthRequest, res) => {
  if (req.file && !validEvidence(req.file)) throw new CorrectionError(400, 'Upload a valid PDF, JPG or PNG supporting document.');
  res.json(await previewCorrection(req, inputSchema.parse(req.body)));
});
citizenCorrectionRoutes.post('/', limiter(10), upload, async (req: AuthRequest, res) => {
  if (req.file && !validEvidence(req.file)) throw new CorrectionError(400, 'Upload a valid PDF, JPG or PNG supporting document.');
  const { confirmation, ...input } = submitSchema.parse(req.body);
  res.status(201).json(await submitCorrection(req, input, confirmation));
});

citizenCorrectionRoutes.get('/', async (req: AuthRequest, res) => {
  const { field, page, sort, status } = querySchema.parse(req.query);
  const { rows, hasMore } = await listCorrections({ ...ownerScope(req), field, status }, page, sort === 'newest');
  res.json({ items: rows.map(row => correctionDto(row, false)), hasMore });
});

adminCorrectionRoutes.get('/', async (req, res) => {
  const { field, status, q, page, sort } = querySchema.parse(req.query);
  const { rows, hasMore } = await listCorrections({
    field, status,
    OR: q ? [{ id: { contains: q } }, { citizen: { citizenId: { contains: q } } }] : undefined,
  }, page, sort === 'newest');
  res.json({ items: rows.map(row => correctionDto(row, true)), hasMore });
});

adminCorrectionRoutes.get('/summary', async (_req, res) => {
  const where = { status: 'PENDING_REVIEW' };
  const [pendingCount, recent] = await prisma.$transaction([
    prisma.correctionRequest.count({ where }),
    prisma.correctionRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
      select: { id: true, createdAt: true },
    }),
  ]);
  res.json({ pendingCount, recent });
});

for (const [router, admin] of [[citizenCorrectionRoutes, false], [adminCorrectionRoutes, true]] as const) {
  router.get('/:id', async (req, res) => {
    const scope = admin ? {} : ownerScope(req);
    res.json(correctionDto(await getCorrection({ ...scope, id: req.params.id }), admin));
  });
  router.get('/:id/evidence', async (req, res) => {
    const scope = admin ? {} : ownerScope(req);
    const file = await getEvidence({ ...scope, id: req.params.id });
    const extension = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[file.mimeType];
    if (!extension) throw new CorrectionError(404, 'Supporting document not found.');
    res.attachment(`supporting-document.${extension}`).type(file.mimeType).send(file.data);
  });
}

adminCorrectionRoutes.post('/:id/review', async (req: AuthRequest, res) => {
  const { decision, note } = reviewSchema.parse(req.body);
  const id = z.string().max(60).parse(req.params.id);
  res.json(await reviewCorrection(id, req.user!.userId, decision, note));
});

for (const router of [citizenCorrectionRoutes, adminCorrectionRoutes]) {
  router.use((err: unknown, req: AuthRequest, res: Response, next: import('express').NextFunction) => {
    if (err instanceof CorrectionError) {
      res.status(err.status).json({ message: err.message });
    } else if (err instanceof z.ZodError) {
      res.status(400).json({ message: err.issues[0]?.message ?? 'Check the submitted information.' });
    } else if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Supporting documents must be 2 MB or smaller.' : 'Upload one supporting document and check the form fields.';
      res.status(400).json({ message });
    } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const message = req.baseUrl.startsWith('/api/admin')
        ? 'The proposed value is already assigned to another record.'
        : 'An identical request is already pending. Check My Correction Requests.';
      res.status(409).json({ message });
    } else if (err instanceof Prisma.PrismaClientKnownRequestError && ['P2034', 'P2028', 'P1008'].includes(err.code)) {
      res.status(409).json({ message: 'A concurrent update interrupted this operation. Refresh and try again.' });
    } else {
      next(err);
    }
  });
}
