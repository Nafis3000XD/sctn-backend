import { generateRegistrationOptions, verifyRegistrationResponse,
  type RegistrationResponseJSON } from '@simplewebauthn/server';
import type { RequestHandler } from 'express';
import bcrypt from 'bcrypt';
import prisma from '../db';
import type { AuthRequest } from '../middlewares/authMiddleware';
import { correctionContext, recognizeCorrectionDevice } from './correctionSession';
import { correctionPolicy } from './nameCorrectionPolicy';

export function relyingParty() {
  const origin = process.env.SCTN_WEBAUTHN_ORIGIN ??
    (process.env.NODE_ENV === 'production' ? undefined : 'http://localhost:5173');
  if (!origin) return null;
  const url = new URL(origin);
  if (origin !== url.origin ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost' && process.env.NODE_ENV !== 'production'))) {
    throw new Error('SCTN_WEBAUTHN_ORIGIN must be the exact HTTPS portal origin.');
  }
  return { origin, rpID: url.hostname };
}

export const passkeyEnrollmentOptions: RequestHandler = async (req: AuthRequest, res) => {
  const now = new Date();
  const context = await correctionContext(req, prisma, now);
  const rp = relyingParty();
  if (!rp || !context || context.risk.risk === 'HIGH') {
    res.status(403).json({ message: 'Passkey setup is unavailable. Contact Support for assisted verification.' });
    return;
  }
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: context.session.userId },
    select: { id: true, email: true, passwordHash: true, correctionPasskeys: { select: { id: true } } }
  });
  if (!await bcrypt.compare(req.body.password, user.passwordHash)) {
    res.status(403).json({ message: 'Password verification failed.' });
    return;
  }
  const options = await generateRegistrationOptions({
    rpName: 'SCTN', rpID: rp.rpID, userID: new TextEncoder().encode(user.id), userName: user.email,
    attestationType: 'none', timeout: correctionPolicy().challengeMs,
    authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
    excludeCredentials: user.correctionPasskeys
  });
  const data = { challenge: options.challenge, expiresAt: new Date(+now + correctionPolicy().challengeMs) };
  await prisma.correctionPasskeyEnrollment.upsert({
    where: { id: context.session.id }, update: data, create: { ...data, id: context.session.id, userId: user.id }
  });
  res.json(options);
};

export const finishPasskeyEnrollment: RequestHandler = async (req: AuthRequest, res) => {
  const rp = relyingParty();
  const now = new Date();
  const context = await correctionContext(req, prisma, now);
  if (!rp || !context || context.risk.risk === 'HIGH') {
    res.status(403).json({ message: 'Passkey setup is unavailable. Contact Support for assisted verification.' });
    return;
  }
  const pending = await prisma.correctionPasskeyEnrollment.findFirst({
    where: { id: context.session.id, userId: context.session.userId, expiresAt: { gt: now } }
  });
  if (!pending) {
    res.status(403).json({ message: 'Passkey setup expired. Restart setup.' });
    return;
  }
  const result = await verifyRegistrationResponse({
    response: req.body as RegistrationResponseJSON, expectedChallenge: pending.challenge,
    expectedOrigin: rp.origin, expectedRPID: rp.rpID, requireUserVerification: true
  }).catch(() => null);
  if (!result?.verified || !result.registrationInfo.userVerified) {
    res.status(403).json({ message: 'Passkey setup could not be verified.' });
    return;
  }
  const { credential } = result.registrationInfo;
  const saved = await prisma.$transaction(async tx => {
    const current = await correctionContext(req, tx, new Date());
    if (!current || current.risk.risk === 'HIGH') return false;
    const consumed = await tx.correctionPasskeyEnrollment.deleteMany({
      where: { id: pending.id, userId: pending.userId, challenge: pending.challenge, expiresAt: { gt: new Date() } }
    });
    if (!consumed.count) return false;
    const create = await tx.correctionPasskey.createMany({ skipDuplicates: true, data: [{
      id: credential.id, userId: pending.userId, publicKey: Buffer.from(credential.publicKey),
      counter: BigInt(credential.counter), transports: credential.transports ?? []
    }] });
    if (create.count) {
      await recognizeCorrectionDevice(tx, current, new Date());
      await tx.auditLog.create({
        data: { userId: pending.userId, action: 'ENROLL_CORRECTION_PASSKEY', entity: 'CorrectionPasskey' }
      });
    }
    return !!create.count;
  });
  if (!saved) {
    res.status(409).json({ message: 'Passkey setup expired or this passkey is already enrolled.' });
    return;
  }
  res.sendStatus(204);
};
