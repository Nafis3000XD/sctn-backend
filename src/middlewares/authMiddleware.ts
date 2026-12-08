import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../db';

export const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production');
  }

  return secret || 'dev_only_change_me';
};

export interface AuthRequest extends Request {
  user?: { userId: string; role: string; isDemoAccount?: boolean };
  session?: { id: string; loginIp: string | null; demoVerifiedUntil: Date | null };
}

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const match = req.headers.authorization?.match(/^Bearer (\S+)$/);
  if (!match) {
    res.status(401).json({ message: 'Authentication required' });
    return;
  }

  let decoded: jwt.JwtPayload;
  try {
    const payload = jwt.verify(match[1], getJwtSecret(), { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.userId !== 'string') {
      res.status(401).json({ message: 'Invalid session. Please sign in again.' });
      return;
    }
    decoded = payload;
  } catch {
    res.status(401).json({ message: 'Invalid or expired session. Please sign in again.' });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: { id: true, role: true, isActive: true, isDemoAccount: true },
  });

  if (!user) {
    res.status(401).json({ message: 'Session invalid: User no longer exists' });
    return;
  }
  if (!user.isActive) {
    res.status(403).json({ message: 'Account is deactivated. Contact admin.' });
    return;
  }

  if (decoded.jti) {
    const session = await prisma.authSession.findUnique({
      where: { id: decoded.jti, userId: user.id, expiresAt: { gt: new Date() } },
      select: { id: true, loginIp: true, demoVerifiedUntil: true },
    });
    if (!session) {
      res.status(401).json({ message: 'Session expired or revoked. Please sign in again.' });
      return;
    }
    req.session = session;
  }

  req.user = { userId: user.id, role: user.role, isDemoAccount: user.isDemoAccount };
  next();
};

export const requireCurrentSession = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.session) {
    res.status(401).json({ message: 'Please sign in again to start a current session.' });
    return;
  }
  next();
};

export const authorizeRole = (allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ message: 'Access denied: insufficient permissions' });
      return;
    }
    next();
  };
};
