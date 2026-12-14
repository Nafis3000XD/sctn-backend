import 'dotenv/config';
import bcrypt from 'bcrypt';
import prisma from './db';
import { generateCitizenId } from './utils/generateCitizenId';

const reviewers = ['reviewer', 'unassigned'];
const citizens = { low: 'Maya Tesst', medium: 'Maya Meddum', high: 'Maya Hgh', assisted: 'Maya Asssted' };
const fixtureEmail = (name: string) => 'correction-' + name + '@example.test';

function assertLocalDemo() {
  const mode = process.env.NODE_ENV;
  const host = new URL(process.env.DATABASE_URL ?? 'invalid:').hostname;
  if (process.env.SCTN_CORRECTION_DEMO !== '1' ||
      (mode !== 'development' && mode !== 'test') || !['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw new Error('Demo commands require SCTN_CORRECTION_DEMO=1 and a local development or test database.');
  }
}

async function setScope(reviewerEmail: string, citizenEmail: string, grant: boolean) {
  const [reviewer, citizen] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: reviewerEmail.toLowerCase() } }),
    prisma.user.findUniqueOrThrow({ where: { email: citizenEmail.toLowerCase() } })
  ]);
  if (reviewer.role !== 'Admin' || !reviewer.isActive || citizen.role !== 'Citizen') {
    throw new Error('An active Admin and citizen account are required.');
  }
  const key = { reviewerId: reviewer.id, citizenId: citizen.id };
  if (grant) await prisma.nameCorrectionReviewerScope.upsert({
    where: { reviewerId_citizenId: key }, update: {}, create: key
  });
  else await prisma.nameCorrectionReviewerScope.deleteMany({ where: key });
}

async function seedDemo() {
  assertLocalDemo();
  const password = process.env.SCTN_CORRECTION_DEMO_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Set SCTN_CORRECTION_DEMO_PASSWORD to 12 or more characters and at most 72 UTF-8 bytes.');
  }
  const passwordHash = await bcrypt.hash(password, 10);
  for (const name of reviewers) {
    const email = fixtureEmail(name);
    await prisma.user.upsert({ where: { email }, update: {}, create: { email, passwordHash, role: 'Admin' } });
  }
  for (const [name, fullName] of Object.entries(citizens)) {
    const email = fixtureEmail(name);
    if (!await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      await prisma.user.create({
        data: { email, passwordHash, role: 'Citizen', citizenProfile: { create: {
          fullName, citizenId: await generateCitizenId(), dob: new Date('1997-01-01'),
          phone: '', address: '', gender: '', bloodGroup: '', emergencyContactName: '', emergencyContactNumber: ''
        } } }
      });
    }
    await setScope(fixtureEmail('reviewer'), email, true);
  }
  console.log('Synthetic correction accounts are ready. High recovery is simulated only after demo-high or demo-assisted.');
}

async function markRecovery(email: string) {
  const user = await prisma.user.findFirstOrThrow({ where: { email: email.toLowerCase(), role: 'Citizen' } });
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { correctionRecoveryAt: new Date() } }),
    prisma.correctionSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    prisma.correctionDevice.deleteMany({ where: { userId: user.id } })
  ]);
}

async function main() {
  const [command, first, second] = process.argv.slice(2);
  if ((command === 'assign' || command === 'unassign') && first && second) {
    await setScope(first, second, command === 'assign');
    console.log('Reviewer scope saved.');
    return;
  }
  if (command === 'record-recovery' && first) {
    await markRecovery(first);
    console.log('Recovery timestamp recorded and correction sessions revoked.');
    return;
  }
  if (command === 'demo') {
    await seedDemo();
    return;
  }
  if (command === 'demo-high' || command === 'demo-assisted') {
    assertLocalDemo();
    const email = fixtureEmail(command === 'demo-high' ? 'high' : 'assisted');
    if (command === 'demo-high' && !await prisma.correctionPasskey.count({ where: { user: { email } } })) {
      throw new Error('Enroll a real passkey for the synthetic High citizen first.');
    }
    await markRecovery(email);
    console.log('Simulated recent recovery recorded for ' + email + '. Sign in again.');
    return;
  }
  throw new Error('Use assign <reviewer-email> <citizen-email>, unassign <reviewer-email> <citizen-email>, record-recovery <citizen-email>, demo, demo-high, or demo-assisted.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Correction operator command failed.');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());

