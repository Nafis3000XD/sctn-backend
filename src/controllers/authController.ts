import { issueSession } from '../utils/session';
import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import prisma from '../db';
import { AuthRequest } from '../middlewares/authMiddleware';
import { generateCitizenId } from '../utils/generateCitizenId';

export const registerCitizen = async (req: Request, res: Response): Promise<void> => {
  const {
    email, password, fullName, phone, dob, gender, address,
    emergencyContactName, emergencyContactNumber, bloodGroup
  } = req.body;

  if (!email || !password || !fullName || !dob) {
    res.status(400).json({ message: 'Email, password, full name, and date of birth are required' });
    return;
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Check if user already exists
  const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existingUser) {
    res.status(400).json({ message: 'Email already in use' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const citizenId = await generateCitizenId();

  const newUser = await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash,
      role: 'Citizen',
      citizenProfile: {
        create: {
          citizenId,
          fullName,
          phone: phone ?? '',
          dob: new Date(dob),
          gender: gender ?? '',
          address: address ?? '',
          emergencyContactName: emergencyContactName ?? '',
          emergencyContactNumber: emergencyContactNumber ?? '',
          bloodGroup: bloodGroup ?? ''
        }
      }
    },
    include: {
      citizenProfile: true
    }
  });

  const token = await issueSession(newUser, req.ip);

  // Audit registration
  await prisma.auditLog.create({
    data: {
      userId: newUser.id,
      action: 'REGISTER_CITIZEN',
      entity: 'User'
    }
  });

  res.status(201).json({
    message: 'Citizen registered successfully',
    token,
    user: {
      id: newUser.id,
      email: newUser.email,
      role: newUser.role,
      profilePicture: newUser.profilePicture,
      citizenProfile: newUser.citizenProfile
    }
  });
};

export const login = async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;

  if (!email) {
    res.status(400).json({ message: 'Email is required' });
    return;
  }

  const normalizedEmail = email.toLowerCase().trim();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { citizenProfile: true }
  });

  if (!user) {
    res.status(401).json({ message: 'Invalid email or password' });
    return;
  }

  if (!user.isActive) {
    res.status(403).json({ message: 'Account is deactivated. Contact admin.' });
    return;
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    res.status(401).json({ message: 'Invalid email or password' });
    return;
  }

  const token = await issueSession(user, req.ip, user.passwordHash);
  if (!token) {
    res.status(401).json({ message: 'Invalid email or password' });
    return;
  }

  // Audit login
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: 'LOGIN',
      entity: 'User'
    }
  });

  res.json({
    message: 'Login successful',
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      profilePicture: user.profilePicture,
      citizenProfile: user.citizenProfile
    }
  });
};

export const uploadProfilePicture = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    if (!req.file) {
      res.status(400).json({ message: 'No image file uploaded' });
      return;
    }

    const fileUrl = `/uploads/${req.file.filename}`;

    await prisma.user.update({
      where: { id: userId },
      data: { profilePicture: fileUrl }
    });

    // Audit action
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'UPDATE_PROFILE_PICTURE',
        entity: 'User'
      }
    });

    res.json({
      message: 'Profile picture updated successfully',
      profilePicture: fileUrl
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const logout = async (req: AuthRequest, res: Response): Promise<void> => {
  if (req.session) {
    await prisma.authSession.deleteMany({ where: { id: req.session.id, userId: req.user!.userId } });
  }
  res.sendStatus(204);
};
