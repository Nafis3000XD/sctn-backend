import 'dotenv/config';
import bcrypt from 'bcrypt';
import prisma from './db';
import { demoVerificationEnabled } from './services/correctionPolicy';

async function main() {
  if (!demoVerificationEnabled()) throw new Error('Enable DEMO_CORRECTION_VERIFICATION in a local environment.');
  const password = process.env.SCTN_DEMO_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Set SCTN_DEMO_PASSWORD to a local demo password between 12 and 72 bytes.');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.$transaction(async db => {
    for (const account of [
      { email: 'correction-citizen@example.test', role: 'Citizen', citizenId: 'SCTN-DEMO-CORRECTIONS' },
      { email: 'correction-admin@example.test', role: 'Admin' },
    ]) {
      const existing = await db.user.findUnique({ where: { email: account.email }, select: { isDemoAccount: true, role: true, passwordHash: true } });
      if (existing) {
        if (!existing.isDemoAccount || existing.role !== account.role || !await bcrypt.compare(password, existing.passwordHash)) {
          throw new Error('A demo email is already in use. Existing accounts were preserved.');
        }
        continue;
      }
      await db.user.create({
        data: {
          email: account.email, role: account.role, isDemoAccount: true, passwordHash,
          citizenProfile: account.citizenId ? { create: {
            citizenId: account.citizenId,
            fullName: 'Samira Example', fathersName: 'Karim Example', mothersName: 'Rupa Example',
            dob: new Date('1997-04-12'), address: '100 Sample Road, Demo City',
            phone: '', gender: '', emergencyContactName: '', emergencyContactNumber: '', bloodGroup: '',
          } } : undefined,
        },
      });
    }
  });
  console.log('Demo accounts ready: correction-citizen@example.test and correction-admin@example.test.');
}

main().catch(error => {
  console.error('Correction demo seed failed:', error instanceof Error && !error.name.startsWith('Prisma') ? error.message : 'database error');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
