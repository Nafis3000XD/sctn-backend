import 'dotenv/config';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import prisma from './db';

async function bootstrapAdmin() {
  const email = z.email().parse(process.env.SCTN_ADMIN_EMAIL?.trim().toLowerCase());
  const password = process.env.SCTN_ADMIN_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Set SCTN_ADMIN_PASSWORD to at least 12 characters and at most 72 UTF-8 bytes.');
  }

  const account = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, role: 'Admin', passwordHash: await bcrypt.hash(password, 12) },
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
