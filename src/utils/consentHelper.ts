import type { Prisma } from '@prisma/client';
import prisma from '../db';

const medicalVisitScopes = new Set([
  'medical', 'medical info', 'medical records', 'health', 'medical history', 'all', 'full profile',
]);

export function allowsMedicalVisits(requestedData: string): boolean {
  let scopes: unknown;
  try {
    scopes = JSON.parse(requestedData);
  } catch {
    scopes = requestedData.split(',');
  }
  return Array.isArray(scopes) && scopes.some(scope =>
    typeof scope === 'string' && medicalVisitScopes.has(scope.trim().toLowerCase())
  );
}

export async function hasMedicalVisitConsent(requesterId: string, targetId: string): Promise<boolean> {
  const where: Prisma.ConsentRequestWhereInput = {
    requesterId,
    targetId,
    status: 'Approved',
    OR: [{ expiryTime: null }, { expiryTime: { gt: new Date() } }],
  };
  const grants = await prisma.consentRequest.findMany({ where, select: { requestedData: true } });
  return grants.some(grant => allowsMedicalVisits(grant.requestedData));
}

export const checkAndExpireRequests = async (): Promise<void> => {
  try {
    const now = new Date();
    await prisma.consentRequest.updateMany({
      where: {
        status: 'Approved',
        expiryTime: {
          lt: now
        }
      },
      data: {
        status: 'Expired'
      }
    });
  } catch (error) {
    console.error('Error auto-expiring consent requests:', error);
  }
};
