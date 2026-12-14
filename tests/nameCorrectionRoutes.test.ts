import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const localDb = process.env.SCTN_CORRECTION_TEST_DATABASE_URL;
if (localDb) {
  const url = new URL(localDb);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !url.searchParams.get('schema')?.endsWith('_test')) {
    throw new Error('Correction integration tests require a local PostgreSQL schema ending in _test.');
  }

}

const path = '/api/citizen/name-corrections';
const adminPath = '/api/admin/name-corrections';
const password = 'LocalFixtureOnly-34!';
const network = '192.0.2.1';
const proposal = { proposedName: 'Maya Corrected', reason: 'There is a spelling error in my name.' };

describe.skipIf(!localDb)('name corrections with PostgreSQL', () => {
  let app: typeof import('../src/app').default;
  let prisma: typeof import('../src/db').default;
  let reviewerEmail: string;
  let unassignedEmail: string;
  let reviewerId: string;
  let id: string;
  let email: string;
  let otherEmail: string;
  let highEmail: string;
  let highId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = localDb!;
    ({ default: app } = await import('../src/app'));
    ({ default: prisma } = await import('../src/db'));
    app.set('trust proxy', 1);
    const hash = await bcrypt.hash(password, 4);
    async function user(role: 'Admin' | 'Citizen') {
      const uuid = randomUUID();
      return prisma.user.create({ data: {
        email: uuid + '@example.test', passwordHash: hash, role,
        ...(role === 'Citizen' ? { citizenProfile: { create: {
          fullName: 'Maya Tesst', citizenId: uuid, dob: new Date('1997-01-01'),
          phone: '', gender: '', address: '', bloodGroup: '', emergencyContactName: '', emergencyContactNumber: ''
        } } } : {})
      } });
    }
    const [reviewer, unassigned, maya, other, high] = await Promise.all([
      user('Admin'), user('Admin'), user('Citizen'), user('Citizen'), user('Citizen')
    ]);
    reviewerEmail = reviewer.email;
    unassignedEmail = unassigned.email;
    reviewerId = reviewer.id;
    id = maya.id;
    email = maya.email;
    otherEmail = other.email;
    highEmail = high.email;
    highId = high.id;
    await prisma.nameCorrectionReviewerScope.createMany({
      data: [id, highId].map(citizenId => ({ reviewerId, citizenId }))
    });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function login(address: string, cookie?: string) {
    let loginRequest = request(app).post('/api/auth/login').set('X-Forwarded-For', network);
    if (cookie) loginRequest = loginRequest.set('Cookie', cookie);
    const response = await loginRequest.send({ email: address, password }).expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    const device = cookies?.find(value => value.startsWith('sctn_correction_device='))?.split(';')[0];
    return { token: String(response.body.token), device };
  }

  function headers(session: Awaited<ReturnType<typeof login>>, ip = network) {
    return { Authorization: 'Bearer ' + session.token, 'X-Forwarded-For': ip, ...(session.device ? { Cookie: session.device } : {}) };
  }

  it('verifies Medium, recognizes the device for Low, deduplicates, and enforces reviewer scope', async () => {
    const initial = await login(email);
    const repeat = await login(email, initial.device);
    const auth = headers(repeat);
    const medium = (await request(app).post(path + '/attempts').set(auth).expect(200)).body;
    expect(medium).toMatchObject({ risk: 'MEDIUM', step: 'PASSWORD' });
    expect(medium.currentName).toBeUndefined();
    const attemptPath = path + '/attempts/' + medium.id;
    await request(app).post(attemptPath + '/submit').set(auth).send(proposal).expect(403);
    await request(app).post(attemptPath + '/password').set(auth).send({ password: 'wrong' }).expect(403);
    const verified = await request(app).post(attemptPath + '/password').set(auth).send({ password }).expect(200);
    expect(verified.body).toMatchObject({ step: 'FORM', currentName: 'Maya Tesst' });

    const lowSession = await login(email, repeat.device);
    const lowAuth = headers(lowSession, '198.51.100.5');
    const low = (await request(app).post(path + '/attempts').set(lowAuth).expect(200)).body;
    expect(low).toMatchObject({ risk: 'LOW', step: 'FORM' });
    const submitPath = path + '/attempts/' + low.id + '/submit';
    await request(app).post(submitPath).set(auth).send(proposal).expect(404);
    await request(app).post(submitPath).set(headers(await login(otherEmail))).send(proposal).expect(404);
    const results = await Promise.all([1, 2].map(() => request(app).post(submitPath).set(lowAuth).send(proposal)));
    expect(results.map(response => response.status).sort()).toEqual([200, 201]);
    const requestId = results[0].body.id;
    expect(results[1].body.id).toBe(requestId);
    expect(await prisma.nameCorrectionRequest.count({ where: { attemptId: low.id } })).toBe(1);

    const reviewer = headers(await login(reviewerEmail));
    const outsider = headers(await login(unassignedEmail));
    const detail = adminPath + '/' + requestId;
    await request(app).get(detail).set(outsider).expect(404);
    await request(app).post(detail + '/decision').set(outsider)
      .send({ decision: 'APPROVED', reason: 'Out of scope.' }).expect(404);
    const read = await request(app).get(detail).set(reviewer).expect(200);
    expect(read.body.attempt).toMatchObject({ risk: 'LOW', riskReasons: ['NETWORK_CHANGED'] });
    expect(read.body.attempt).not.toHaveProperty('networkDigest');
    await request(app).post(detail + '/decision').set(reviewer)
      .send({ decision: 'NEEDS_INFORMATION', reason: 'Please confirm the intended spelling.' }).expect(200);
    await request(app).post(path + '/' + requestId + '/information').set(lowAuth)
      .send({ reason: 'The spelling is correct as submitted.' }).expect(200);
    await request(app).post(detail + '/decision').set(reviewer)
      .send({ decision: 'APPROVED', reason: 'Spelling confirmed during review.' }).expect(200);
    const citizen = await request(app).get(path).set(lowAuth).expect(200);
    expect(citizen.body.find((row: { id: string }) => row.id === requestId))
      .toMatchObject({ status: 'APPROVED', appliedAt: null });
    expect(await prisma.citizenProfile.findUnique({ where: { userId: id } })).toMatchObject({ fullName: 'Maya Tesst' });
    expect(await prisma.nameCorrectionEvent.findFirst({ where: { requestId, action: 'APPROVED' } }))
      .toMatchObject({ actorId: reviewerId });
    await request(app).post('/api/auth/logout').set(lowAuth).expect(204);
    await request(app).get(path).set(lowAuth).expect(403);
  });

  it('flags High attempts once and holds the form when a passkey is unavailable', async () => {
    await prisma.user.update({ where: { id: highId }, data: { correctionRecoveryAt: new Date() } });
    const auth = headers(await login(highEmail));
    const responses = await Promise.all([1, 2].map(() => request(app).post(path + '/attempts').set(auth).expect(200)));
    const high = responses[0].body;
    expect(high).toMatchObject({ risk: 'HIGH', step: 'PASSWORD', passkeyAvailable: false });
    expect(responses[1].body.id).toBe(high.id);
    expect(await prisma.nameCorrectionFlag.count({ where: { attemptId: high.id } })).toBe(1);
    const attemptPath = path + '/attempts/' + high.id;
    await request(app).post(attemptPath + '/passkey/options').set(auth).expect(403);
    const verified = await request(app).post(attemptPath + '/password').set(auth).send({ password }).expect(200);
    expect(verified.body).toMatchObject({ step: 'PASSKEY', passkeyAvailable: false });
    await request(app).post(attemptPath + '/submit').set(auth).send(proposal).expect(403);
    const list = await request(app).get(adminPath).set(headers(await login(reviewerEmail))).expect(200);
    expect(list.body.incompleteFlags[0].attempt.id).toBe(high.id);
    expect(list.body.requests.some((row: { attempt: { id: string } }) => row.attempt.id === high.id)).toBe(false);
  });

  it('keeps a verified request out of the queue until a reviewer is assigned', async () => {
    const auth = headers(await login(otherEmail));
    const attempt = (await request(app).post(path + '/attempts').set(auth).expect(200)).body;
    const attemptPath = path + '/attempts/' + attempt.id;
    await request(app).post(attemptPath + '/password').set(auth).send({ password }).expect(200);
    await request(app).post(attemptPath + '/submit').set(auth).send(proposal).expect(503);
    expect(await prisma.nameCorrectionRequest.count({ where: { attemptId: attempt.id } })).toBe(0);
  });

  it('flags an unfamiliar device with repeated failed logins and excludes a credential enrolled later', async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(app).post('/api/auth/login').set('X-Forwarded-For', network)
        .send({ email: otherEmail, password: 'wrong' }).expect(401);
    }
    const auth = headers(await login(otherEmail));
    const attempt = (await request(app).post(path + '/attempts').set(auth).expect(200)).body;
    expect(attempt).toMatchObject({ risk: 'HIGH', step: 'PASSWORD' });
    const row = await prisma.nameCorrectionAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
    await prisma.correctionPasskey.create({ data: {
      id: randomUUID(), userId: row.citizenId, createdAt: new Date(+row.createdAt + 1),
      publicKey: Buffer.from('fixture-key'), counter: 0n, transports: []
    } });
    const attemptPath = path + '/attempts/' + attempt.id;
    const next = await request(app).post(attemptPath + '/password').set(auth).send({ password }).expect(200);
    expect(next.body).toMatchObject({ step: 'PASSKEY', passkeyAvailable: false });
    await request(app).post(attemptPath + '/passkey/options').set(auth).expect(403);
    expect(await prisma.nameCorrectionFlag.count({ where: { attemptId: attempt.id } })).toBe(1);
  });

  it('rejects expired permission and adds checks if risk increases before submission', async () => {
    const auth = headers(await login(email));
    const first = (await request(app).post(path + '/attempts').set(auth).expect(200)).body;
    const attemptPath = path + '/attempts/' + first.id;
    await request(app).post(attemptPath + '/password').set(auth).send({ password }).expect(200);
    await prisma.nameCorrectionAttempt.update({ where: { id: first.id }, data: { permissionUntil: new Date(0) } });
    await request(app).post(attemptPath + '/submit').set(auth).send(proposal).expect(403);
    await prisma.user.update({ where: { id }, data: { correctionRecoveryAt: new Date() } });
    const raised = await request(app).post(attemptPath + '/submit').set(auth).send(proposal).expect(403);
    expect(raised.body.attempt).toMatchObject({ risk: 'HIGH', step: 'PASSKEY' });
    expect(await prisma.nameCorrectionFlag.count({ where: { attemptId: first.id } })).toBe(1);
    await prisma.nameCorrectionAttempt.update({ where: { id: first.id }, data: { expiresAt: new Date(0) } });
    await request(app).post(attemptPath + '/submit').set(auth).send(proposal).expect(410);
  });
});

