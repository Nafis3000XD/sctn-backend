import jwt from 'jsonwebtoken';
import prisma from '../db';
import { getJwtSecret } from '../middlewares/authMiddleware';

export async function issueSession(user: { id: string; role: string }, loginIp?: string, verifiedPasswordHash?: string) {
  const secret = getJwtSecret();
  const now = new Date();
  const session = await prisma.$transaction(async db => {
    await db.authSession.deleteMany({ where: { expiresAt: { lte: now } } });
    if (verifiedPasswordHash !== undefined) {
      // Check under the same write transaction so password recovery cannot race session creation.
      const current = await db.user.findUnique({
        where: { id: user.id, passwordHash: verifiedPasswordHash, isActive: true },
        select: { id: true },
      });
      if (!current) return null;
    }
    return db.authSession.create({
      data: { userId: user.id, loginIp, expiresAt: new Date(now.getTime() + 86_400_000) },
      select: { id: true },
    });
  });
  if (!session) return null;

  return jwt.sign({ userId: user.id, role: user.role }, secret, {
    jwtid: session.id,
    expiresIn: '24h',
    algorithm: 'HS256',
  });
}
