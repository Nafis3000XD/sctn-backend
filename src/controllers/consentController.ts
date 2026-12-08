import { Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../db';
import { AuthRequest } from '../middlewares/authMiddleware';
import { checkAndExpireRequests } from '../utils/consentHelper';

export const getConsentRequests = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await checkAndExpireRequests();
    const userId = req.user?.userId;

    const requests = await prisma.consentRequest.findMany({
      where: { targetId: userId },
      include: {
        requester: {
          select: { id: true, email: true, role: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(requests);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      res.status(409).json({ message: 'The consent request changed. Refresh and try again.' });
      return;
    }
    console.error('Consent endpoint failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ message: 'Server error' });
  }
};

export const respondToConsent = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const { requestId, status, durationMinutes } = req.body;

    if (!['Approved', 'Rejected'].includes(status)) {
      res.status(400).json({ message: 'Consent status must be Approved or Rejected.' });
      return;
    }

    const request = await prisma.consentRequest.findUnique({ where: { id: requestId } });

    if (!request || request.targetId !== userId) {
      res.status(404).json({ message: 'Request not found' });
      return;
    }

    if (request.status !== 'Pending') {
      res.status(409).json({ message: `This consent request is already ${request.status}.` });
      return;
    }

    let expiryTime = null;
    if (status === 'Approved' && durationMinutes) {
      expiryTime = new Date(Date.now() + durationMinutes * 60000);
    }

    const [updatedRequest] = await prisma.$transaction([
      prisma.consentRequest.update({
        where: { id: requestId, targetId: userId, status: 'Pending' },
        data: {
          status,
          expiryTime,
          approvedAt: status === 'Approved' ? new Date() : null
        }
      }),
      prisma.auditLog.create({
        data: {
          userId,
          action: `CONSENT_RESPONSE_${status.toUpperCase()}`,
          entity: 'ConsentRequest'
        }
      })
    ]);

    res.json({ message: `Consent ${status}`, consentRequest: updatedRequest });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      res.status(409).json({ message: 'The consent request changed. Refresh and try again.' });
      return;
    }
    console.error('Consent endpoint failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ message: 'Server error' });
  }
};

export const getPermissionHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await checkAndExpireRequests();
    const userId = req.user?.userId;

    const history = await prisma.consentRequest.findMany({
      where: { 
        targetId: userId,
        status: { in: ['Approved', 'Rejected', 'Expired'] }
      },
      include: {
        requester: {
          select: { email: true, role: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(history);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      res.status(409).json({ message: 'The consent request changed. Refresh and try again.' });
      return;
    }
    console.error('Consent endpoint failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ message: 'Server error' });
  }
};

export const revokeConsent = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.userId;
    const { requestId } = req.body;

    if (typeof requestId !== 'string' || !requestId.trim()) {
      res.status(400).json({ message: 'requestId is required' });
      return;
    }

    const request = await prisma.consentRequest.findUnique({ where: { id: requestId } });

    if (!request || request.targetId !== userId) {
      res.status(404).json({ message: 'Request not found' });
      return;
    }

    if (request.status !== 'Approved') {
      res.status(400).json({ message: 'Only approved consent requests can be revoked.' });
      return;
    }

    const [updatedRequest] = await prisma.$transaction([
      prisma.consentRequest.update({
        where: { id: requestId, targetId: userId, status: 'Approved' },
        data: {
          status: 'Expired',
          expiryTime: new Date()
        }
      }),
      prisma.auditLog.create({
        data: {
          userId,
          action: 'CONSENT_REVOKED',
          entity: 'ConsentRequest'
        }
      })
    ]);

    res.json({ message: 'Access removed successfully', consentRequest: updatedRequest });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      res.status(409).json({ message: 'The consent request changed. Refresh and try again.' });
      return;
    }
    console.error('Consent endpoint failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ message: 'Server error' });
  }
};
