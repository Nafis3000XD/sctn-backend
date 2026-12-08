import 'dotenv/config';
import { once } from 'node:events';
import app from './app';
import prisma from './db';
import bcrypt from 'bcrypt';
import { getJwtSecret } from './middlewares/authMiddleware';

const PORT = process.env.PORT || 3000;

async function checkAndSeed() {
  if (process.env.NODE_ENV === 'production' || process.env.AUTO_SEED !== 'true') return;
  if (await prisma.user.count() !== 0) return;

  const passwordHash = await bcrypt.hash('1234', 10);
  await prisma.$transaction(async db => {
    if (await db.user.count() !== 0) return;
    await db.user.createMany({
      data: [
        { email: 'admin@gmail.com', role: 'Admin' },
        { email: 'interviewer@gmail.com', role: 'JobInterviewer' },
        { email: 'bank@gmail.com', role: 'BankLoanOfficer' },
        { email: 'doctor@gmail.com', role: 'Doctor' },
        { email: 'security@gmail.com', role: 'IntelligenceDepartment' },
      ].map(account => ({ ...account, passwordHash })),
    });

    await db.user.create({
      data: {
        email: 'citizen@gmail.com',
        isDemoAccount: true,
        passwordHash,
        role: 'Citizen',
        citizenProfile: {
          create: {
            citizenId: 'SCTN-987654',
            fullName: 'Md Robiul',
            phone: '+8801700000000',
            dob: new Date('1990-01-01'),
            gender: 'Male',
            address: 'Dhaka, Bangladesh',
            emergencyContactName: 'Jane Doe',
            emergencyContactNumber: '+8801800000000',
            bloodGroup: 'O+',
          },
        },
      },
    });
  });
}

async function start() {
  getJwtSecret();
  await prisma.$queryRaw`PRAGMA journal_mode = DELETE`;
  await prisma.$queryRaw`PRAGMA synchronous = FULL`;

  // Check the migrated schema even when demo seeding is disabled.
  await prisma.user.findFirst({ select: { isDemoAccount: true } });
  await prisma.authSession.findFirst({ select: { id: true } });
  await prisma.correctionRequest.findFirst({ select: { id: true } });
  await checkAndSeed();

  const server = app.listen(PORT);
  await once(server, 'listening');
  console.log(`Server is running on port ${PORT}`);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.once(signal, () => {
      server.close(error => {
        if (error) {
          console.error('Failed to close the HTTP server:', error);
          process.exitCode = 1;
        }
        void prisma.$disconnect();
      });
    });
  }
}

void start().catch(async error => {
  console.error('SCTN server could not initialize. Check the database and apply any pending Prisma migrations.', error);
  process.exitCode = 1;
  await prisma.$disconnect();
});
