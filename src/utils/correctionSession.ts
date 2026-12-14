import { createHmac, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Prisma } from '@prisma/client';
import prisma from '../db';
import { getJwtSecret, type AuthRequest } from '../middlewares/authMiddleware';
import { sessionLifetimeSeconds } from './mediaSession';
import { assessCorrectionRisk, correctionPolicy } from './nameCorrectionPolicy';

const deviceCookie = 'sctn_correction_device';
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const, path: '/api' };

const digest = (purpose: string, value: string) =>
  createHmac('sha256', getJwtSecret()).update(purpose + '\0' + value).digest('base64url');

function readDevice(req: Request) {
  const value = req.headers.cookie?.split(';').map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(deviceCookie + '='))?.slice(deviceCookie.length + 1);
  return value && /^[a-zA-Z0-9_-]{43}$/.test(value) ? value : undefined;
}

export async function recordCorrectionSession(req: Request, res: Response, userId: string, id: string) {
  const priorDevice = readDevice(req);
  const device = priorDevice ?? randomBytes(32).toString('base64url');
  const deviceDigest = digest('correction-device', device);
  const now = new Date();
  const policy = correctionPolicy();
  await prisma.$transaction(async tx => {
    const key = { userId, digest: deviceDigest };
    const known = priorDevice ? await tx.correctionDevice.findUnique({ where: { userId_digest: key } }) : null;
    const recognizedDevice = !!known?.recognizedAt && +now - +known.lastSeen <= policy.deviceMs;
    await tx.correctionSession.create({
      data: { id, userId, authenticatedAt: now,
        expiresAt: new Date(+now + sessionLifetimeSeconds * 1000), deviceDigest,
        recognizedDevice,
        networkDigest: req.ip ? digest('correction-network', req.ip) : null }
    });
    await tx.correctionDevice.upsert({
      where: { userId_digest: key },
      update: { lastSeen: now, ...(known?.recognizedAt && !recognizedDevice ? { recognizedAt: null } : {}) },
      create: { ...key, lastSeen: now }
    });
  });
  res.cookie(deviceCookie, device, { ...cookieOptions, maxAge: policy.deviceMs });
}

export async function correctionContext(req: AuthRequest, db: Prisma.TransactionClient, now: Date) {
  const userId = req.user!.userId;
  const policy = correctionPolicy();
  const session = req.sessionId && await db.correctionSession.findFirst({
    where: { id: req.sessionId, userId, revokedAt: null, expiresAt: { gt: now } }
  });
  if (!session) return null;
  const [profile, failures] = await Promise.all([
    db.citizenProfile.findUnique({
      where: { userId },
      select: { fullName: true, user: { select: { correctionRecoveryAt: true, isActive: true, role: true } } }
    }),
    db.correctionLoginFailure.count({
      where: { userId, createdAt: { gte: new Date(+now - policy.failuresMs), lte: now } }
    })
  ]);
  if (!profile?.user.isActive || profile.user.role !== 'Citizen') return null;
  const device = readDevice(req);
  const bound = !!device && digest('correction-device', device) === session.deviceDigest;
  const deviceState = bound ? (session.recognizedDevice ? 'recognized' : 'unfamiliar') : 'unavailable';
  const risk = assessCorrectionRisk({
    now: +now, authenticatedAt: +session.authenticatedAt, device: deviceState, failures,
    ...(profile.user.correctionRecoveryAt ? { recoveredAt: +profile.user.correctionRecoveryAt } : {}),
    networkChanged: !!req.ip && !!session.networkDigest && digest('correction-network', req.ip) !== session.networkDigest
  }, policy);
  return { session, risk, deviceMatches: bound, fullName: profile.fullName };
}


export async function recognizeCorrectionDevice(
  db: Prisma.TransactionClient,
  context: NonNullable<Awaited<ReturnType<typeof correctionContext>>>,
  now: Date
) {
  if (!context.deviceMatches) return;
  await db.correctionDevice.updateMany({
    where: { userId: context.session.userId, digest: context.session.deviceDigest, recognizedAt: null },
    data: { recognizedAt: now }
  });
}