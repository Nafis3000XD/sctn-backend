import path from 'node:path';
import type { Request, Response } from 'express';
import prisma from '../db';
import type { AuthRequest } from '../middlewares/authMiddleware';
import { hasMedicalVisitConsent } from '../utils/consentHelper';
import { uploadDir } from '../utils/upload';

function sendPrivateFile(req: Request, res: Response, storedPath: string | null) {
  const filename = storedPath?.match(/^\/uploads\/([\w.-]+\.(?:pdf|jpe?g|png|webp))$/i)?.[1];
  if (!filename) {
    res.status(404).json({ message: 'File not found.' });
    return;
  }
  res.set('Cache-Control', 'no-store');
  res.attachment(path.basename(filename));
  res.sendFile(filename, { root: uploadDir, cacheControl: false }, error => {
    if (error && !res.headersSent) res.status(404).json({ message: 'File not found.' });
    else if (error) req.socket.destroy();
  });
}

export async function getStoredDocument(req: AuthRequest, res: Response) {
  const user = req.user!;
  const authority = ['Admin', 'IntelligenceDepartment'].includes(user.role);
  const document = await prisma.document.findFirst({
    where: { id: req.params.id as string, citizenProfile: authority ? undefined : { userId: user.userId } },
    select: { fileUrl: true },
  });
  sendPrivateFile(req, res, document?.fileUrl ?? null);
}

export async function getStoredPrescription(req: AuthRequest, res: Response) {
  const user = req.user!;
  if (req.params.kind !== 'image' && req.params.kind !== 'document') {
    res.status(404).json({ message: 'File not found.' });
    return;
  }
  const visit = await prisma.hospitalVisitLog.findUnique({
    where: { id: req.params.id as string },
    select: {
      prescriptionPic: true,
      prescriptionPdf: true,
      medicalInfo: { select: { citizenProfile: { select: { userId: true } } } },
    },
  });
  const ownerId = visit?.medicalInfo.citizenProfile.userId;
  if (!ownerId || (user.role === 'Citizen' && ownerId !== user.userId)
    || (user.role === 'Doctor' && !await hasMedicalVisitConsent(user.userId, ownerId))) {
    res.status(404).json({ message: 'File not found.' });
    return;
  }
  sendPrivateFile(req, res, (req.params.kind === 'image' ? visit?.prescriptionPic : visit?.prescriptionPdf) ?? null);
}
