import { Response } from 'express';
import prisma from '../db';
import { AuthRequest } from '../middlewares/authMiddleware';

export const uploadDocument = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    const profile = await prisma.citizenProfile.findUnique({ where: { userId } });
    
    if (!profile) {
      res.status(404).json({ message: 'Profile not found' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ message: 'No file uploaded' });
      return;
    }

    const { type } = req.body;
    if (!type) {
      res.status(400).json({ message: 'Document type is required' });
      return;
    }

    const fileUrl = `/uploads/${req.file.filename}`;

    const document = await prisma.document.create({
      data: {
        citizenProfileId: profile.id,
        type,
        fileUrl,
        status: 'Pending Review'
      }
    });

    // Audit document upload
    await prisma.auditLog.create({
      data: {
        userId,
        action: `UPLOAD_DOCUMENT_${type.toUpperCase()}`,
        entity: 'Document'
      }
    });

    res.status(201).json({ message: 'Document uploaded successfully', document });
  } catch (error: any) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getDocuments = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    const profile = await prisma.citizenProfile.findUnique({ where: { userId } });
    
    if (!profile) {
      res.status(404).json({ message: 'Profile not found' });
      return;
    }

    const documents = await prisma.document.findMany({
      where: { citizenProfileId: profile.id }
    });

    res.json(documents);
  } catch (error: any) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
