import { createHash, randomUUID, timingSafeEqual, createHmac } from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from '../db';
import { getJwtSecret, type AuthRequest } from '../middlewares/authMiddleware';
import { CorrectionError, correctionFields, currentValue, demoVerificationEnabled, displayValue,
  fieldSchema, equivalentValue, profileSelect, validatedValue, type CorrectionField } from './correctionPolicy';

const requestSelect = {
  id: true,
  field: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  reviewedAt: true,
  reviewNote: true,
  originalValue: true,
  proposedValue: true,
  reason: true,
  verification: true,
  ipChanged: true,
  reviewedBy: true,
  citizen: { select: { citizenId: true } },
  evidence: { select: { mimeType: true } },
} satisfies Prisma.CorrectionRequestSelect;

export function correctionDto(row: Prisma.CorrectionRequestGetPayload<{ select: typeof requestSelect }>, admin: boolean) {
  const field = fieldSchema.parse(row.field);
  const { citizen, evidence, verification, ipChanged, reviewedBy, ...values } = row;
  return {
    ...values,
    label: correctionFields[field].label,
    originalValue: displayValue(field, row.originalValue),
    citizenReference: citizen.citizenId,
    hasEvidence: !!evidence,
    ...(admin ? { verification, ipChanged, reviewedBy } : {}),
  };
}

export async function ownedProfile(userId: string, db: Prisma.TransactionClient = prisma) {
  const profile = await db.citizenProfile.findUnique({ where: { userId }, select: profileSelect });
  if (!profile) throw new CorrectionError(404, 'Your citizen profile could not be found. Contact support.');
  return profile;
}

function verification(req: AuthRequest, field: CorrectionField) {
  if (!correctionFields[field].sensitive) return 'AUTHENTICATED_SESSION';
  if (!req.user!.isDemoAccount || !demoVerificationEnabled()) {
    throw new CorrectionError(403, 'This field requires additional identity verification. Contact support for assistance.');
  }
  if (!req.session?.demoVerifiedUntil || req.session.demoVerifiedUntil <= new Date()) {
    throw new CorrectionError(403, 'Complete the simulated demo verification before continuing.');
  }
  return 'SIMULATED_DEMO';
}

export interface CorrectionInput {
  field: CorrectionField;
  proposedValue: string;
  reason: string;
}

async function prepare(req: AuthRequest, input: CorrectionInput, db: Prisma.TransactionClient = prisma) {
  const profile = await ownedProfile(req.user!.userId, db);
  const method = verification(req, input.field);
  const proposedValue = validatedValue(input.field, input.proposedValue);
  const originalValue = currentValue(profile, input.field);
  if (equivalentValue(displayValue(input.field, originalValue), proposedValue)) {
    throw new CorrectionError(400, 'Enter a value different from the current information.');
  }
  const pendingKey = createHash('sha256')
    .update(JSON.stringify([profile.id, input.field, proposedValue.toLowerCase()])).digest('hex');
  const duplicate = await db.correctionRequest.findUnique({ where: { pendingKey }, select: { id: true } });
  if (duplicate) throw new CorrectionError(409, 'An identical request is already pending. Check My Correction Requests.');
  return { field: input.field, citizenProfileId: profile.id, originalValue, proposedValue,
    reason: input.reason, verification: method, pendingKey };
}

function confirmationDigest(sessionId: string, correction: Awaited<ReturnType<typeof prepare>>,
  file: Express.Multer.File | undefined, expires: number) {
  return createHmac('sha256', getJwtSecret()).update(JSON.stringify([
    'correction-preview', sessionId, correction, expires, file?.mimetype,
    file && createHash('sha256').update(file.buffer).digest('hex'),
  ])).digest();
}

export async function previewCorrection(req: AuthRequest, input: CorrectionInput) {
  const correction = await prepare(req, input);
  const expiry = Date.now() + 10 * 60_000;
  const signature = confirmationDigest(req.session!.id, correction, req.file, expiry).toString('hex');
  return {
    confirmation: `${expiry}.${signature}`,
    originalValue: displayValue(correction.field, correction.originalValue),
    proposedValue: correction.proposedValue,
    reason: correction.reason,
    hasEvidence: !!req.file,
    label: correctionFields[correction.field].label,
  };
}

export async function submitCorrection(req: AuthRequest, input: CorrectionInput, confirmation: string) {
  const loginIp = req.session!.loginIp;
  const requestIp = req.ip;
  return prisma.$transaction(async db => {
    const correction = await prepare(req, input, db);
    const [expiry, signature] = confirmation.split('.');
    const expected = confirmationDigest(req.session!.id, correction, req.file, Number(expiry));
    if (Number(expiry) <= Date.now() || !timingSafeEqual(Buffer.from(signature, 'hex'), expected)) {
      throw new CorrectionError(409, 'The preview has expired or the information changed. Review the form again.');
    }
    const row = await db.correctionRequest.create({
      data: {
        ...correction,
        id: `SCTN-CR-${randomUUID()}`,
        requestIp,
        ipChanged: loginIp && requestIp ? loginIp !== requestIp : null,
        evidence: req.file && { create: { mimeType: req.file.mimetype, data: req.file.buffer } },
      },
      select: requestSelect,
    });
    await db.auditLog.create({
      data: { userId: req.user!.userId, action: 'SUBMIT_CORRECTION', entity: row.id },
    });
    return correctionDto(row, false);
  });
}

export async function listCorrections(where: Prisma.CorrectionRequestWhereInput, page: number, newestFirst: boolean) {
  const pageSize = 20;
  const order = newestFirst ? 'desc' : 'asc';
  const rows = await prisma.correctionRequest.findMany({
    where, select: requestSelect, orderBy: [{ createdAt: order }, { id: order }],
    skip: (page - 1) * pageSize, take: pageSize + 1,
  });
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

export async function getCorrection(where: Prisma.CorrectionRequestWhereInput) {
  const row = await prisma.correctionRequest.findFirst({ where, select: requestSelect });
  if (!row) throw new CorrectionError(404, 'Correction request not found.');
  return row;
}

export async function getEvidence(where: Prisma.CorrectionRequestWhereInput) {
  const evidence = await prisma.correctionEvidence.findFirst({
    where: { request: where }, select: { mimeType: true, data: true },
  });
  if (!evidence) throw new CorrectionError(404, 'Supporting document not found.');
  return evidence;
}

async function applyCorrection(db: Prisma.TransactionClient, row: {
  citizenProfileId: string; originalValue: string | null; proposedValue: string; field: string;
}) {
  const field = fieldSchema.parse(row.field);
  const value = validatedValue(field, row.proposedValue);
  const profile = await db.citizenProfile.findUniqueOrThrow({
    where: { id: row.citizenProfileId }, select: profileSelect,
  });
  if (row.originalValue !== currentValue(profile, field)) {
    throw new CorrectionError(409, 'The official value changed after submission. Reject this request with an explanation so the citizen can submit a new one.');
  }
  switch (field) {
    case 'dob':
      await db.citizenProfile.update({ where: { id: profile.id }, data: { dob: new Date(value) } });
      break;
    case 'university':
    case 'degree': {
      const data = { [field]: value, universityStatus: 'Pending Review', status: 'Pending Review' };
      await db.educationInfo.upsert({
        where: { citizenProfileId: profile.id }, update: data, create: { citizenProfileId: profile.id, ...data },
      });
      break;
    }
    case 'passport':
    case 'drivingLicense': {
      const column = field === 'passport' ? Prisma.sql`passport` : Prisma.sql`drivingLicense`;
      const duplicate = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM IdentityInfo
        WHERE ${column} = ${value} COLLATE NOCASE AND citizenProfileId <> ${profile.id}
        LIMIT 1
      `;
      if (duplicate.length) throw new CorrectionError(409, 'The proposed value is already assigned to another record.');
      const data = { [field]: value, [`${field}Status`]: 'Pending Review', status: 'Pending Review' };
      await db.identityInfo.upsert({
        where: { citizenProfileId: profile.id }, update: data, create: { citizenProfileId: profile.id, ...data },
      });
      break;
    }
    default:
      await db.citizenProfile.update({ where: { id: profile.id }, data: { [field]: value } });
  }
}

export async function reviewCorrection(id: string, reviewer: string, decision: 'APPROVED' | 'REJECTED', note?: string) {
  return prisma.$transaction(async db => {
    const claimed = await db.correctionRequest.updateMany({
      where: { id, status: 'PENDING_REVIEW' },
      data: { status: decision, pendingKey: null, reviewedBy: reviewer, reviewedAt: new Date(), reviewNote: note },
    });
    if (claimed.count === 0) {
      const exists = await db.correctionRequest.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new CorrectionError(404, 'Correction request not found.');
      throw new CorrectionError(409, 'This request has already been reviewed. Refresh to see the current decision.');
    }
    const row = await db.correctionRequest.findUniqueOrThrow({
      where: { id }, select: { ...requestSelect, citizenProfileId: true },
    });
    if (decision === 'APPROVED') await applyCorrection(db, row);
    await db.auditLog.create({ data: { userId: reviewer, action: `CORRECTION_${decision}`, entity: id } });
    const { citizenProfileId: _citizenProfileId, ...details } = row;
    return correctionDto(details, true);
  });
}
