import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import prisma from './db';
import authRoutes from './routes/authRoutes';
import assistantRoutes from './routes/assistantRoutes';
import citizenRoutes from './routes/citizenRoutes';
import documentRoutes from './routes/documentRoutes';
import consentRoutes from './routes/consentRoutes';
import verifierRoutes from './routes/verifierRoutes';
import adminRoutes from './routes/adminRoutes';

const app = express();
if (process.env.SCTN_TRUST_PROXY === '1') app.set('trust proxy', 1);
const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(origin => origin.trim()).filter(Boolean)
  : process.env.NODE_ENV !== 'production';

// crossOriginResourcePolicy relaxed so the frontend (different origin) can load /uploads images
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(compression());
app.use(cors({ origin: corsOrigin, exposedHeaders: ['Content-Disposition', 'X-Support-Status'] }));
app.use(express.json({ limit: '1mb' }));

if (process.env.NODE_ENV === 'development') {
  app.use((req, res, next) => {
    res.on('finish', () => {
      console.log(`[${req.method}] ${req.route?.path || "(unmatched)"} -> ${res.statusCode}`);
    });
    next();
  });
}

// Citizen documents and prescriptions require authenticated API downloads.
const profilePictures = express.static(path.join(__dirname, '../uploads'), {
  maxAge: '7d',
  immutable: true,
});
app.use('/uploads', (req, res, next) => {
  if (!/^\/profile-[\w-]+\.(?:png|jpe?g|webp)$/i.test(req.path)) {
    res.sendStatus(404);
    return;
  }
  profilePictures(req, res, next);
});

app.get('/healthz', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/citizen', citizenRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/consent', consentRoutes);
app.use('/api/verifier', verifierRoutes);
app.use('/api/admin', adminRoutes);

// Global Error Handler
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  const status = (err as { status?: number } | null)?.status;
  if (status === 400 || status === 413) {
    res.status(status).json({ message: status === 413 ? 'Request body is too large.' : 'Invalid request body.' });
    return;
  }
  console.error('Unhandled API error:', err instanceof Error ? err.name : 'UnknownError');
  res.status(500).json({ message: 'Internal server error' });
});

export default app;
