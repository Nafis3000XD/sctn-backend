import { generateAuthenticationOptions, verifyAuthenticationResponse,
  type AuthenticationResponseJSON } from '@simplewebauthn/server';
import bcrypt from 'bcrypt';
import type { RequestHandler } from 'express';
import { Prisma, type NameCorrectionAttempt } from '@prisma/client';
import { z } from 'zod';
import prisma from '../db';
import type { AuthRequest } from '../middlewares/authMiddleware';
import { correctionContext, recognizeCorrectionDevice } from '../utils/correctionSession';
import { relyingParty } from '../utils/correctionPasskeys';
import { correctionPolicy, riskOrder } from '../utils/nameCorrectionPolicy';

export const passwordSchema = z.strictObject({
  password: z.string().min(1).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password is too long')
});
export const credentialSchema = z.looseObject({ id: z.string().min(1).max(1024) });
export const submissionSchema = z.strictObject({
  proposedName: z.string().trim().min(1).max(120).transform(value => value.normalize('NFC')),
  reason: z.string().trim().min(5).max(1000)
});
export const informationSchema = z.strictObject({ reason: z.string().trim().min(5).max(1000) });
export const decisionSchema = informationSchema.extend({ decision: z.enum(['APPROVED', 'REJECTED', 'NEEDS_INFORMATION']) });
const idSchema = z.uuid();
type Tx = Prisma.TransactionClient;
type Context = NonNullable<Awaited<ReturnType<typeof correctionContext>>>;

const requestSelect = {
  id: true, currentName: true, proposedName: true, reason: true, status: true,
  submittedAt: true, appliedAt: true,
  events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: {
    action: true, reason: true, createdAt: true
  } }
} satisfies Prisma.NameCorrectionRequestSelect;

const reviewSelect = {
  ...requestSelect,
  events: { ...requestSelect.events, select: { ...requestSelect.events.select, actorId: true } },
  attempt: { select: {
    id: true, risk: true, riskReasons: true, passwordAt: true, deviceVerifiedAt: true,
    flag: { select: { createdAt: true } }
  } }
} satisfies Prisma.NameCorrectionRequestSelect;

const endOfPermission = (attempt: NameCorrectionAttempt, now: Date) =>
  new Date(Math.min(+attempt.expiresAt, +now + correctionPolicy().permissionMs));

function passwordIsFresh(attempt: NameCorrectionAttempt, now: Date) {
  return !!attempt.passwordAt && +now - +attempt.passwordAt < correctionPolicy().permissionMs;
}

function nextStep(attempt: NameCorrectionAttempt, now: Date) {
  if (attempt.risk !== 'LOW' && !passwordIsFresh(attempt, now)) return 'PASSWORD';
  if (attempt.risk === 'HIGH' && !attempt.deviceVerifiedAt) return 'PASSKEY';
  if (!attempt.permissionUntil || +attempt.permissionUntil <= +now) return 'EXPIRED';
  return 'FORM';
}

const credentialFilter = (attempt: NameCorrectionAttempt) => ({
  userId: attempt.citizenId, createdAt: { lt: attempt.createdAt }
});

async function attemptView(tx: Tx, attempt: NameCorrectionAttempt, context: Context, now: Date) {
  const step = nextStep(attempt, now);
  const passkeyAvailable = attempt.risk === 'HIGH' && !!relyingParty() &&
    !!await tx.correctionPasskey.count({ where: credentialFilter(attempt) });
  return {
    id: attempt.id, risk: attempt.risk, step, passkeyAvailable,
    deviceVerified: !!attempt.deviceVerifiedAt && passwordIsFresh(attempt, now),
    ...(step === 'FORM' ? { currentName: context.fullName } : {})
  };
}

async function lockSession(tx: Tx, req: AuthRequest) {
  await tx.$queryRaw`SELECT id FROM "CorrectionSession"
    WHERE id = ${req.sessionId ?? ''} AND "userId" = ${req.user!.userId} FOR UPDATE`;
}

export const startNameCorrection: RequestHandler = async (req: AuthRequest, res) => {
  const result = await prisma.$transaction(async tx => {
    await lockSession(tx, req);
    const now = new Date();
    const context = await correctionContext(req, tx, now);
    if (!context) return null;
    const where = { citizenId: context.session.userId, sessionId: context.session.id };
    const previous = await tx.nameCorrectionAttempt.findFirst({
      where: { ...where, expiresAt: { gt: now }, request: null },
      orderBy: { createdAt: 'desc' }
    });
    if (previous) {
      const attempt = await refreshRisk(tx, previous, context);
      if (nextStep(attempt, now) !== 'EXPIRED') return attemptView(tx, attempt, context, now);
    }
    const attempt = await tx.nameCorrectionAttempt.create({
      data: {
        ...where, risk: context.risk.risk, riskReasons: context.risk.reasons, createdAt: now,
        expiresAt: new Date(+now + correctionPolicy().attemptMs),
        permissionUntil: context.risk.risk === 'LOW' ? new Date(+now +
          Math.min(correctionPolicy().permissionMs, correctionPolicy().attemptMs)) : null,
        ...(context.risk.risk === 'HIGH' ? { flag: { create: {} } } : {})
      }
    });
    return attemptView(tx, attempt, context, now);
  });
  if (!result) {
    res.status(403).json({ message: 'Sign in again to verify your citizen profile before starting a correction.' });
    return;
  }
  res.json(result);
};

async function refreshRisk(tx: Tx, attempt: NameCorrectionAttempt, context: Context) {
  const riskRaised = riskOrder[context.risk.risk] > riskOrder[attempt.risk];
  const risk = riskRaised ? context.risk.risk : attempt.risk;
  const reasons = [...new Set([...attempt.riskReasons, ...context.risk.reasons])];
  if (!riskRaised && reasons.length === attempt.riskReasons.length) return attempt;
  return tx.nameCorrectionAttempt.update({ where: { id: attempt.id }, data: {
    risk, riskReasons: reasons,
    ...(riskRaised ? { permissionUntil: null } : {}),
    ...(riskRaised && risk === 'HIGH' ? { flag: { upsert: { create: {}, update: {} } } } : {})
  } });
}

type AttemptOperation = (tx: Tx, attempt: NameCorrectionAttempt, context: Context, now: Date,
  req: AuthRequest) => Promise<{ status: number; body: unknown }>;

function onAttempt(operation: AttemptOperation, permitRetry = false): RequestHandler {
  return async (req: AuthRequest, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) { res.status(404).json({ message: 'Correction attempt not found.' }); return; }
    const result = await prisma.$transaction(async tx => {
      await lockSession(tx, req);
      const now = new Date();
      const context = await correctionContext(req, tx, now);
      if (!context) return { status: 403, body: { message: 'Sign in again to continue.' } };
      const row = await tx.nameCorrectionAttempt.findFirst({
        where: { id: id.data, citizenId: context.session.userId, sessionId: context.session.id },
        include: { request: { select: requestSelect } }
      });
      if (!row) return { status: 404, body: { message: 'Correction attempt not found.' } };
      if (+row.expiresAt <= +now) return { status: 410, body: { message: 'Correction attempt expired.' } };
      if (row.request) return permitRetry && !!row.permissionUntil && +row.permissionUntil > +now ?
        { status: 200, body: row.request } : { status: 409, body: { message: 'This attempt has already been submitted.' } };
      const attempt = await refreshRisk(tx, row, context);
      return operation(tx, attempt, context, now, req);
    });
    res.status(result.status).json(result.body);
  };
}

export const nameCorrectionPassword = onAttempt(async (tx, attempt, context, now, req) => {
  if (nextStep(attempt, now) !== 'PASSWORD') return locked(tx, attempt, context, now);
  const user = await tx.user.findUniqueOrThrow({ where: { id: attempt.citizenId }, select: { passwordHash: true } });
  if (!await bcrypt.compare(req.body.password, user.passwordHash)) {
    return { status: 403, body: { message: 'Password verification failed.' } };
  }
  if (attempt.risk === 'MEDIUM') await recognizeCorrectionDevice(tx, context, now);
  const updated = await tx.nameCorrectionAttempt.update({
    where: { id: attempt.id }, data: {
      passwordAt: now, deviceVerifiedAt: null, challenge: null, challengeUntil: null,
      permissionUntil: attempt.risk === 'HIGH' ? null : endOfPermission(attempt, now)
    }
  });
  return { status: 200, body: await attemptView(tx, updated, context, now) };
});

const locked = async (tx: Tx, attempt: NameCorrectionAttempt, context: Context, now: Date) => ({
  status: 403, body: { message: 'Complete verification to continue.', attempt: await attemptView(tx, attempt, context, now) }
});

export const nameCorrectionPasskeyOptions = onAttempt(async (tx, attempt, context, now) => {
  if (nextStep(attempt, now) !== 'PASSKEY') return locked(tx, attempt, context, now);
  const rp = relyingParty();
  const keys = await tx.correctionPasskey.findMany({ where: credentialFilter(attempt), select: { id: true } });
  if (!rp || !keys.length) {
    return { status: 403, body: { message: 'An enrolled passkey is unavailable. Contact Support for assisted verification.' } };
  }
  const options = await generateAuthenticationOptions({
    rpID: rp.rpID, allowCredentials: keys, userVerification: 'required', timeout: correctionPolicy().challengeMs
  });
  await tx.nameCorrectionAttempt.update({
    where: { id: attempt.id }, data: { challenge: options.challenge,
      challengeUntil: new Date(Math.min(+attempt.expiresAt, +now + correctionPolicy().challengeMs)) }
  });
  return { status: 200, body: options };
});

export const nameCorrectionVerifyPasskey = onAttempt(async (tx, attempt, context, now, req) => {
  if (nextStep(attempt, now) !== 'PASSKEY') return locked(tx, attempt, context, now);
  const rp = relyingParty();
  const fail = { status: 403, body: { message: 'Device verification failed or expired. Try again or contact Support.' } };
  if (!rp || !attempt.challenge || !attempt.challengeUntil || +attempt.challengeUntil <= +now) return fail;
  const response = req.body as AuthenticationResponseJSON;
  if (response.response?.userHandle &&
      response.response.userHandle !== Buffer.from(attempt.citizenId).toString('base64url')) return fail;
  await tx.$queryRaw`SELECT id FROM "CorrectionPasskey"
    WHERE id = ${response.id} AND "userId" = ${attempt.citizenId} FOR UPDATE`;
  const key = await tx.correctionPasskey.findFirst({ where: { ...credentialFilter(attempt), id: response.id } });
  if (!key) return fail;
  const result = await verifyAuthenticationResponse({
    response, expectedChallenge: attempt.challenge, expectedOrigin: rp.origin, expectedRPID: rp.rpID,
    credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: Number(key.counter) },
    requireUserVerification: true
  }).catch(() => null);
  if (!result?.verified || !result.authenticationInfo.userVerified) return fail;
  await recognizeCorrectionDevice(tx, context, now);
  await tx.correctionPasskey.update({
    where: { id: key.id }, data: { counter: BigInt(result.authenticationInfo.newCounter) }
  });
  const updated = await tx.nameCorrectionAttempt.update({
    where: { id: attempt.id },
    data: { deviceVerifiedAt: now, permissionUntil: endOfPermission(attempt, now), challenge: null, challengeUntil: null }
  });
  return { status: 200, body: await attemptView(tx, updated, context, now) };
});

export const submitNameCorrection = onAttempt(async (tx, attempt, context, now, req) => {
  if (nextStep(attempt, now) !== 'FORM') return locked(tx, attempt, context, now);
  const { proposedName, reason }: z.infer<typeof submissionSchema> = req.body;
  if (proposedName === context.fullName.normalize('NFC')) {
    return { status: 400, body: { message: 'Enter a name that differs from the current name.' } };
  }
  const reviewer = await tx.nameCorrectionReviewerScope.findFirst({
    where: { citizenId: attempt.citizenId, reviewer: { role: 'Admin', isActive: true } },
    select: { reviewerId: true }
  });
  if (!reviewer) {
    return { status: 503, body: { message: 'A reviewer has not been assigned. Contact Support for help submitting this correction.' } };
  }
  const saved = await tx.nameCorrectionRequest.create({
    data: { attemptId: attempt.id, currentName: context.fullName, proposedName, reason,
      events: { create: { actorId: attempt.citizenId, action: 'SUBMITTED', reason } } },
    select: requestSelect
  });
  return { status: 201, body: saved };
}, true);

export const listCitizenNameCorrections: RequestHandler = async (req: AuthRequest, res) => {
  if (!await correctionContext(req, prisma, new Date())) {
    res.status(403).json({ message: 'Sign in again to view your name corrections.' });
    return;
  }
  const requests = await prisma.nameCorrectionRequest.findMany({
    where: { attempt: { citizenId: req.user!.userId } }, orderBy: { submittedAt: 'desc' }, select: requestSelect
  });
  res.json(requests);
};

const scope = (reviewerId: string) => ({ citizen: { correctionCitizenScopes: { some: { reviewerId } } } });

export const reviewQueue: RequestHandler = async (req: AuthRequest, res) => {
  const access = scope(req.user!.userId);
  const [requests, incompleteFlags] = await Promise.all([
    prisma.nameCorrectionRequest.findMany({
      where: { attempt: access }, select: reviewSelect,
      orderBy: [{ attempt: { risk: 'desc' } }, { submittedAt: 'desc' }]
    }),
    prisma.nameCorrectionFlag.findMany({
      where: { attempt: { ...access, request: null } }, orderBy: { createdAt: 'desc' }, select: {
        createdAt: true, attempt: { select: {
          id: true, expiresAt: true, riskReasons: true, passwordAt: true, deviceVerifiedAt: true
        } }
      }
    })
  ]);
  const now = Date.now();
  res.json({ requests, incompleteFlags: incompleteFlags.map(flag => ({
    ...flag, expired: +flag.attempt.expiresAt <= now
  })) });
};

export const readReviewRequest: RequestHandler = async (req: AuthRequest, res) => {
  const id = idSchema.safeParse(req.params.id);
  const row = id.success ? await prisma.nameCorrectionRequest.findFirst({
    where: { id: id.data, attempt: scope(req.user!.userId) }, select: reviewSelect
  }) : null;
  if (!row) { res.status(404).json({ message: 'Correction request not found.' }); return; }
  res.json(row);
};

function updateReview(citizen: boolean): RequestHandler {
  return async (req: AuthRequest, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) { res.status(404).json({ message: 'Correction request not found.' }); return; }
    const actorId = req.user!.userId;
    const expected = citizen ? 'NEEDS_INFORMATION' : 'PENDING';
    const status = citizen ? 'PENDING' : (req.body as z.infer<typeof decisionSchema>).decision;
    const access = citizen ? { citizenId: actorId } : scope(actorId);
    const action = citizen ? 'INFORMATION_PROVIDED' : status;
    const result = await prisma.$transaction(async tx => {
      if (citizen) {
        await lockSession(tx, req);
        if (!await correctionContext(req, tx, new Date())) return 403;
      }
      const where = { id: id.data, attempt: access };
      const updated = await tx.nameCorrectionRequest.updateMany({ where: { ...where, status: expected }, data: { status } });
      if (!updated.count) return await tx.nameCorrectionRequest.count({ where }) ? 409 : 404;
      await tx.nameCorrectionEvent.create({ data: { requestId: id.data, actorId, action, reason: req.body.reason } });
      return tx.nameCorrectionRequest.findUniqueOrThrow({ where: { id: id.data }, select: requestSelect });
    });
    if (typeof result === 'number') {
      res.status(result).json({ message: result === 404 ? 'Correction request not found.' : result === 403 ? 'Sign in again to continue.' : 'The request status has changed.' });
      return;
    }
    res.json(result);
  };
}

export const provideMoreInformation = updateReview(true);
export const decideNameCorrection = updateReview(false);

