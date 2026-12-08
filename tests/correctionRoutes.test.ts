import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const citizenEmail = 'citizen@example.test';
const otherEmail = 'other@example.test';
const adminEmail = 'admin@example.test';
const password = 'Synthetic test passphrase';
const api = '/api/citizen/correction-requests';
const adminApi = '/api/admin/correction-requests';
const reason = 'Correct the synthetic account record.';
const validPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+VZ1QAAAAASUVORK5CYII=', 'base64');
let temp: string;
let db: PrismaClient;
let app: Express;
let citizen: string;
let other: string;
let admin: string;
let profileId: string;

const auth = (token: string) => 'Bearer ' + token;
const draft = (proposedValue: string, field = 'address') => ({ field, proposedValue, reason });

async function login(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password }).expect(200);
  return String(res.body.token);
}

async function submit(token: string, body: ReturnType<typeof draft>) {
  const preview = await request(app).post(api + '/preview').set('Authorization', auth(token)).send(body).expect(200);
  return request(app).post(api).set('Authorization', auth(token))
    .send({ ...body, confirmation: preview.body.confirmation }).expect(201);
}

const review = (id: string, decision: string, note?: string, token = admin) =>
  request(app).post(`${adminApi}/${id}/review`).set('Authorization', auth(token)).send({ decision, note });

beforeAll(async () => {
  temp = mkdtempSync(path.join(tmpdir(), 'sctn-corrections-'));
  cpSync('prisma/schema.prisma', path.join(temp, 'schema.prisma'));
  cpSync('prisma/migrations', path.join(temp, 'migrations'), { recursive: true });
  writeFileSync(path.join(temp, 'dev.db'), '');
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy',
    '--schema', path.join(temp, 'schema.prisma')], { stdio: 'pipe' });
  vi.stubEnv('SCTN_DATABASE_URL', 'file:' + path.join(temp, 'dev.db').replaceAll('\\', '/'));
  vi.stubEnv('DEMO_CORRECTION_VERIFICATION', 'true');
  vi.stubEnv('JWT_SECRET', 'isolated-integration-test-secret');
  db = (await import('../src/db')).default;
  app = (await import('../src/app')).default;

  const passwordHash = await bcrypt.hash(password, 4);
  const profile = {
    fullName: 'Citizen Example', fathersName: 'Father Example', mothersName: 'Mother Example',
    address: 'Original address', dob: new Date('1990-01-01'), gender: '', phone: '',
    emergencyContactName: '', emergencyContactNumber: '', bloodGroup: '',
  };
  const created = await db.user.create({ data: {
    email: citizenEmail, passwordHash, role: 'Citizen', isDemoAccount: true,
    citizenProfile: { create: { ...profile, citizenId: 'SCTN-SYNTHETIC-1' } },
  }, include: { citizenProfile: true } });
  profileId = created.citizenProfile!.id;
  await db.user.create({ data: { email: otherEmail, passwordHash, role: 'Citizen',
    citizenProfile: { create: { ...profile, citizenId: 'SCTN-SYNTHETIC-2' } } } });
  await db.user.create({ data: { email: adminEmail, passwordHash, role: 'Admin' } });

  citizen = await login(citizenEmail);
  other = await login(otherEmail);
  admin = await login(adminEmail);
}, 20_000);

afterAll(async () => {
  await db?.$disconnect();
  if (temp) rmSync(temp, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('corrections on migrated SQLite', () => {
  it('requires a current, owned session and checks live roles, expiry and revocation', async () => {
    await request(app).get(api + '/fields').expect(401);
    await request(app).get(adminApi).set('Authorization', auth(citizen)).expect(403);
    await request(app).get(api).set('Authorization', auth(admin)).expect(403);

    const { userId } = jwt.decode(citizen) as jwt.JwtPayload;
    const legacy = jwt.sign({ userId, role: 'Admin' }, process.env.JWT_SECRET!, { expiresIn: 60 });
    await request(app).get(adminApi).set('Authorization', auth(legacy)).expect(403);
    await request(app).get(api).set('Authorization', auth(legacy)).expect(401);
    const expired = jwt.sign({ userId }, process.env.JWT_SECRET!, { expiresIn: -1 });
    await request(app).get(api).set('Authorization', auth(expired)).expect(401);

    const revoked = await login(citizenEmail);
    await request(app).post('/api/auth/logout').set('Authorization', auth(revoked)).expect(204);
    await request(app).get(api).set('Authorization', auth(revoked)).expect(401);

    const expiredSession = await login(otherEmail);
    await db.authSession.update({
      where: { id: (jwt.decode(expiredSession) as jwt.JwtPayload).jti },
      data: { expiresAt: new Date(0) },
    });
    await request(app).get(api).set('Authorization', auth(expiredSession)).expect(401);
  });

  it('checks fields server-side and limits simulated verification to explicitly enabled demo accounts', async () => {
    const fields = await request(app).get(api + '/fields').set('Authorization', auth(citizen)).expect(200);
    expect(fields.body.citizenReference).toBe('SCTN-SYNTHETIC-1');
    expect(fields.body.fields.find((field: { field: string }) => field.field === 'fathersName')).toMatchObject({ available: false, currentValue: null });
    await request(app).post(api + '/preview').set('Authorization', auth(citizen))
      .send(draft('Updated Father', 'fathersName')).expect(403);
    await request(app).post(api + '/demo-verification').set('Authorization', auth(other)).expect(403);
    await request(app).post(api + '/demo-verification').set('Authorization', auth(citizen)).expect(204);
    const verified = await request(app).get(api + '/fields').set('Authorization', auth(citizen)).expect(200);
    expect(verified.body.fields.find((field: { field: string }) => field.field === 'fathersName'))
      .toMatchObject({ available: true, currentValue: 'Father Example' });
  });

  it('rejects incomplete, unknown, malformed, same-value and cross-account fields', async () => {
    for (const body of [
      { ...draft('Updated address'), reason: '' }, draft('Original address'), draft('2024-02-31', 'dob'),
      draft('2099-01-01', 'dob'), draft('<script>Example</script>', 'fathersName'), draft('Unknown', 'nid'),
      { ...draft('Updated address'), citizenId: 'SCTN-SYNTHETIC-2' },
    ]) {
      await request(app).post(api + '/preview').set('Authorization', auth(citizen)).send(body).expect(400);
    }
    await request(app).post('/api/citizen/basic').set('Authorization', auth(citizen)).send({ address: 'Direct write' }).expect(409);
    await request(app).post('/api/citizen/identity').set('Authorization', auth(citizen)).send({ passport: 'AB12345' }).expect(409);
    await request(app).post('/api/citizen/education').set('Authorization', auth(citizen)).send({ degree: 'Direct write' }).expect(409);
    await request(app).post('/api/citizen/basic').set('Authorization', auth(citizen)).send({ phone: '12345' }).expect(409);
    for (const section of ['financial', 'medical', 'crime']) {
      await request(app).post('/api/citizen/' + section).set('Authorization', auth(citizen)).send({}).expect(409);
    }
    await request(app).post('/api/auth/profile-picture').set('Authorization', auth(citizen)).expect(403);
    expect(await db.citizenProfile.findUnique({ where: { id: profileId } })).toMatchObject({
      address: 'Original address', phone: '',
    });
  });

  it('validates upload size and type, binds attachments to previews, and keeps evidence private', async () => {
    const form = () => request(app).post(api + '/preview').set('Authorization', auth(citizen))
      .field(draft('Evidence address'));
    await form().attach('evidence', Buffer.from('plain text'), { filename: 'wrong.png', contentType: 'image/png' }).expect(400);
    await form().attach('evidence', Buffer.alloc(2 * 1024 * 1024 + 1), { filename: 'large.png', contentType: 'image/png' }).expect(400);
    const preview = await form().attach('evidence', validPng, { filename: 'test.png', contentType: 'image/png' }).expect(200);
    const send = () => request(app).post(api).set('Authorization', auth(citizen))
      .field({ ...draft('Evidence address'), confirmation: preview.body.confirmation });
    await send().expect(409);
    const created = await send().attach('evidence', validPng, { filename: 'test.png', contentType: 'image/png' }).expect(201);
    const route = `${api}/${created.body.id}/evidence`;
    await request(app).get(route).set('Authorization', auth(other)).expect(404);
    await request(app).get(route).expect(401);
    const file = await request(app).get(route).set('Authorization', auth(citizen)).expect(200);
    expect(file.headers['cache-control']).toBe('no-store');
    expect(file.headers['content-disposition']).toContain('attachment');
    expect(file.body).toEqual(validPng);
    await request(app).get(`${adminApi}/${created.body.id}/evidence`).set('Authorization', auth(admin)).expect(200);
    await request(app).get('/uploads/document-placeholder.png').expect(404);
  });

  it('prevents tampered confirmation, duplicate requests and cross-citizen tracking', async () => {
    const body = draft('Duplicate test address');
    const preview = await request(app).post(api + '/preview').set('Authorization', auth(citizen)).send(body).expect(200);
    const submitPrepared = (token: string, proposedValue = body.proposedValue) =>
      request(app).post(api).set('Authorization', auth(token))
        .send({ ...body, proposedValue, confirmation: preview.body.confirmation });
    await submitPrepared(citizen, 'Changed after preview').expect(409);
    await submitPrepared(other).expect(409);
    const results = await Promise.all([submitPrepared(citizen), submitPrepared(citizen)]);
    expect(results.map(result => result.status).sort()).toEqual([201, 409]);
    const id = results.find(result => result.status === 201)!.body.id;
    const detail = await request(app).get(`${api}/${id}`).set('Authorization', auth(citizen)).expect(200);
    expect(detail.body.status).toBe('PENDING_REVIEW');
    expect(detail.body.requestIp).toBeUndefined();
    await request(app).get(`${api}/${id}`).set('Authorization', auth(other)).expect(404);
    const list = await request(app).get(api).set('Authorization', auth(other)).expect(200);
    expect(list.body.items).toHaveLength(0);
  }, 15_000);

  it('approves once, applies the official change atomically, and records actor and IP signal', async () => {
    const summary = adminApi + '/summary';
    await request(app).get(summary).set('Authorization', auth(citizen)).expect(403);
    const { body: before } = await request(app).get(summary).set('Authorization', auth(admin)).expect(200);
    await db.authSession.update({
      where: { id: (jwt.decode(citizen) as jwt.JwtPayload).jti },
      data: { loginIp: '192.0.2.10' },
    });
    const { body: item } = await submit(citizen, draft('Updated Father', 'fathersName'));
    const { body: pending } = await request(app).get(summary).set('Authorization', auth(admin)).expect(200);
    expect(pending.pendingCount).toBe(before.pendingCount + 1);
    expect(pending.recent).toContainEqual({ id: item.id, createdAt: item.createdAt });
    expect(item.originalValue).toBe('Father Example');
    expect((await db.citizenProfile.findUnique({ where: { id: profileId } }))?.fathersName).toBe('Father Example');

    const adminList = await request(app).get(adminApi).query({ q: item.id, status: 'PENDING_REVIEW' })
      .set('Authorization', auth(admin)).expect(200);
    expect(adminList.body.items).toEqual([expect.objectContaining({
      id: item.id, verification: 'SIMULATED_DEMO', ipChanged: true,
    })]);
    await review(item.id, 'APPROVED', undefined, citizen).expect(403);
    const results = await Promise.all([review(item.id, 'APPROVED'), review(item.id, 'APPROVED')]);
    expect(results.map(result => result.status).sort()).toEqual([200, 409]);
    await request(app).get(summary).set('Authorization', auth(admin)).expect(200, before);
    const approved = await request(app).get(`${api}/${item.id}`).set('Authorization', auth(citizen)).expect(200);
    expect(approved.body.status).toBe('APPROVED');
    expect((await db.citizenProfile.findUnique({ where: { id: profileId } }))?.fathersName).toBe('Updated Father');
    expect(await db.auditLog.count({ where: { action: 'CORRECTION_APPROVED', entity: item.id } })).toBe(1);
    expect(await db.correctionRequest.findUnique({ where: { id: item.id } })).toMatchObject({
      pendingKey: null, reviewedBy: (jwt.decode(admin) as jwt.JwtPayload).userId, reviewedAt: expect.any(Date),
    });
  }, 15_000);

  it('requires a rejection reason and flags conflicting originals without overwriting the record', async () => {
    const { body: item } = await submit(citizen, draft('Rejected address'));
    await review(item.id, 'REJECTED').expect(400);
    await review(item.id, 'REJECTED', 'Supporting evidence was insufficient.').expect(200);
    const tracked = await request(app).get(`${api}/${item.id}`).set('Authorization', auth(citizen)).expect(200);
    expect(tracked.body).toMatchObject({ status: 'REJECTED', reviewNote: 'Supporting evidence was insufficient.' });
    const alerts = await request(app).get('/api/citizen/alerts').set('Authorization', auth(citizen)).expect(200);
    expect(alerts.body).toContainEqual(expect.objectContaining({
      title: 'Correction rejected', link: `/citizen/corrections?request=${item.id}`,
    }));
    const otherAlerts = await request(app).get('/api/citizen/alerts').set('Authorization', auth(other)).expect(200);
    expect(otherAlerts.body).toHaveLength(0);
    expect((await db.citizenProfile.findUnique({ where: { id: profileId } }))?.address).toBe('Original address');

    const { body: first } = await submit(citizen, draft('First address'));
    const { body: second } = await submit(citizen, draft('Second address'));
    await review(first.id, 'APPROVED').expect(200);
    await review(second.id, 'APPROVED').expect(409);
    expect((await db.citizenProfile.findUnique({ where: { id: profileId } }))?.address).toBe('First address');
    expect((await db.correctionRequest.findUnique({ where: { id: second.id } }))?.status).toBe('PENDING_REVIEW');
    expect(await db.auditLog.count({ where: { action: 'CORRECTION_APPROVED', entity: second.id } })).toBe(0);
  });

  it('creates related records on approval and rejects identifiers already assigned to another citizen', async () => {
    const otherUser = await db.citizenProfile.findUniqueOrThrow({ where: { citizenId: 'SCTN-SYNTHETIC-2' } });
    const { body: education } = await submit(other, draft('Example University', 'university'));
    await review(education.id, 'APPROVED').expect(200);
    expect(await db.educationInfo.findUnique({ where: { citizenProfileId: otherUser.id } })).toMatchObject({
      university: 'Example University',
    });

    await db.identityInfo.create({ data: { citizenProfileId: otherUser.id, passport: 'eg123456' } });
    const { body: passport } = await submit(citizen, draft('EG123456', 'passport'));
    await review(passport.id, 'APPROVED').expect(409);
    expect((await db.correctionRequest.findUnique({ where: { id: passport.id } }))?.status).toBe('PENDING_REVIEW');
    expect(await db.identityInfo.findUnique({ where: { citizenProfileId: profileId } })).toBeNull();
  });

  it('supports sign-up with optional profile fields omitted', async () => {
    const registered = await request(app).post('/api/auth/register').send({
      email: 'registered@example.test', password, fullName: 'New Example', dob: '1995-06-01', isDemoAccount: true,
    }).expect(201);
    const fields = await request(app).get(api + '/fields').set('Authorization', auth(registered.body.token)).expect(200);
    expect(fields.body.demoAvailable).toBe(false);
    expect(fields.body.fields.find((field: { field: string }) => field.field === 'address')).toMatchObject({ currentValue: '' });
  });

  it('keeps legacy documents and prescriptions private while retaining authorized downloads', async () => {
    const filename = `integration-${randomUUID()}.png`;
    const filePath = path.join('uploads', filename);
    const fileUrl = '/uploads/' + filename;
    writeFileSync(filePath, validPng);
    try {
      const document = await db.document.create({
        data: { citizenProfileId: profileId, type: 'Synthetic test image', fileUrl },
      });
      const medical = await db.medicalInfo.create({ data: { citizenProfileId: profileId } });
      const visit = await db.hospitalVisitLog.create({ data: {
        medicalInfoId: medical.id, visitDate: '2026-01-01', doctorName: 'Example Doctor',
        hospitalName: 'Example Hospital', prescriptionPic: fileUrl,
      } });
      const documentPath = `/api/documents/${document.id}/file`;
      const visitPath = `/api/documents/visits/${visit.id}/image`;
      await request(app).get(fileUrl).expect(404);
      for (const downloadPath of [documentPath, visitPath]) {
        await request(app).get(downloadPath).expect(401);
        await request(app).get(downloadPath).set('Authorization', auth(other)).expect(404);
        const response = await request(app).get(downloadPath).set('Authorization', auth(citizen)).expect(200);
        expect(response.body).toEqual(validPng);
        expect(response.headers['cache-control']).toBe('no-store');
        await request(app).get(downloadPath).set('Authorization', auth(admin)).expect(200);
      }
    } finally {
      rmSync(filePath, { force: true });
    }
  });
});
