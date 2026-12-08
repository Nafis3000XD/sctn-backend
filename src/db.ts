import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({ datasourceUrl: process.env.SCTN_DATABASE_URL });

export default prisma;
