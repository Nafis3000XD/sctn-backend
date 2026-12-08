import { z } from 'zod';
import type { Prisma } from '@prisma/client';

export const correctionFields = {
  fullName: { label: 'Full name', record: 'profile', kind: 'name', sensitive: true },
  fathersName: { label: "Father's name", record: 'profile', kind: 'name', sensitive: true },
  mothersName: { label: "Mother's name", record: 'profile', kind: 'name', sensitive: true },
  dob: { label: 'Date of birth', record: 'profile', kind: 'date', sensitive: true },
  address: { label: 'Address', record: 'profile', kind: 'address', sensitive: false },
  university: { label: 'University or institution', record: 'education', kind: 'text', sensitive: false },
  degree: { label: 'Degree or qualification', record: 'education', kind: 'text', sensitive: false },
  passport: { label: 'Passport number', record: 'identity', kind: 'identifier', sensitive: true },
  drivingLicense: { label: 'Driving license number', record: 'identity', kind: 'identifier', sensitive: true },
} as const;

export type CorrectionField = keyof typeof correctionFields;

export const fieldSchema = z.enum(Object.keys(correctionFields) as [CorrectionField, ...CorrectionField[]]);
export const statuses = ['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const;

export const profileSelect = {
  id: true,
  citizenId: true,
  fullName: true,
  fathersName: true,
  mothersName: true,
  dob: true,
  address: true,
  educationInfo: { select: { university: true, degree: true } },
  identityInfo: { select: { passport: true, drivingLicense: true } },
} satisfies Prisma.CitizenProfileSelect;

type CorrectionProfile = Prisma.CitizenProfileGetPayload<{ select: typeof profileSelect }>;

export function currentValue(profile: CorrectionProfile, field: CorrectionField): string | null {
  switch (field) {
    case 'dob': return profile.dob.toISOString();
    case 'degree':
    case 'university': return profile.educationInfo?.[field] ?? null;
    case 'passport':
    case 'drivingLicense': return profile.identityInfo?.[field] ?? null;
    default: return profile[field];
  }
}

export function displayValue(field: CorrectionField, value: string | null) {
  return field === 'dob' ? value?.slice(0, 10) ?? null : value;
}

export function validatedValue(field: CorrectionField, raw: string): string {
  const { label, kind } = correctionFields[field];
  const value = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const max = kind === 'address' ? 400 : kind === 'identifier' ? 30 : 150;
  if (value.length < 2 || value.length > max || /[<>\p{Cc}]/u.test(raw.replace(/[\n\r\t]/g, ''))) {
    throw new CorrectionError(400, `Enter a valid ${label.toLowerCase()} between 2 and ${max} characters.`);
  }
  if (kind === 'date') {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime())
      || date.toISOString().slice(0, 10) !== value || value < '1900-01-01' || date > new Date()) {
      throw new CorrectionError(400, 'Enter a valid date of birth from 1900 through today.');
    }
  }
  if (kind === 'name' && (!/^[\p{L}\p{M} .'’’-]+$/u.test(value) || !/\p{L}/u.test(value))) {
    throw new CorrectionError(400, 'Use letters, spaces, apostrophes, hyphens or periods for names.');
  }
  if (kind === 'identifier') {
    if (!/^[a-z0-9][a-z0-9 -]*[a-z0-9]$/i.test(value)) {
      throw new CorrectionError(400, 'Use letters, numbers, spaces or hyphens for document numbers.');
    }
    return value.toUpperCase();
  }
  return value;
}

export function equivalentValue(current: string | null, proposed: string) {
  return current?.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase() === proposed.toLowerCase();
}

export class CorrectionError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function demoVerificationEnabled() {
  return process.env.NODE_ENV !== 'production' && process.env.DEMO_CORRECTION_VERIFICATION === 'true';
}
