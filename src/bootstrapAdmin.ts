import 'dotenv/config';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import prisma from './db';

async function bootstrapAdmin() {
  const args = process.argv.slice(2);
  const resetPassword = args[0] === '--reset-password';
  if (args.length > 0 && (!resetPassword || args.length > 1)) {
    throw new Error('Usage: node dist/bootstrapAdmin.js [--reset-password]');
  }
  const email = z.email().parse(process.env.SCTN_ADMIN_EMAIL?.trim().toLowerCase());
  const password = process.env.SCTN_ADMIN_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Set SCTN_ADMIN_PASSWORD to at least 12 characters and at most 72 UTF-8 bytes.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  if (resetPassword) {
    await prisma.$transaction(async db => {
      const result = await db.user.updateMany({
        where: { email, role: 'Admin', isActive: true },
        data: { passwordHash },
      });
      if (result.count !== 1) throw new Error('Password recovery requires an existing active administrator.');
      await db.authSession.deleteMany({ where: { user: { email } } });
    });
    console.log('Administrator password updated. Existing sessions have been revoked.');
    return;
  }

  const account = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, role: 'Admin', passwordHash },
    select: { role: true, isActive: true }
  });
  if (account.role !== 'Admin' || !account.isActive) {
    throw new Error('The email belongs to an account that cannot be bootstrapped.');
  }
  console.log('Administrator account is ready.');
}

bootstrapAdmin()
  .catch((error: unknown) => {
    console.error('Administrator setup failed:', error instanceof z.ZodError
      ? 'Set SCTN_ADMIN_EMAIL to a valid email address.'
      : error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
