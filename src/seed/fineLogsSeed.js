// src/seed/fineLogsSeed.js
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const crimeInfos = await prisma.crimeInfo.findMany({
    include: { citizenProfile: true }
  });

  for (const crimeInfo of crimeInfos) {
    // Delete existing fine logs to avoid duplicates
    await prisma.fineLog.deleteMany({
      where: { crimeInfoId: crimeInfo.id }
    });

    const sampleFines = [
      {
        fineAmount: 2500,
        fineReason: 'Speeding Violation (Dhaka-Mymensingh Highway)',
        fineDate: new Date('2025-11-12'),
        isCleared: true,
        clearanceDate: new Date('2025-11-15')
      },
      {
        fineAmount: 5000,
        fineReason: 'Illegal Parking in Commercial Area',
        fineDate: new Date('2026-02-18'),
        isCleared: false,
        clearanceDate: null
      },
      {
        fineAmount: 1200,
        fineReason: 'Noise Pollution (Driving with High-beam Horn)',
        fineDate: new Date('2026-05-01'),
        isCleared: false,
        clearanceDate: null
      }
    ];

    for (const fine of sampleFines) {
      await prisma.fineLog.create({
        data: {
          crimeInfoId: crimeInfo.id,
          fineAmount: fine.fineAmount,
          fineReason: fine.fineReason,
          fineDate: fine.fineDate,
          isCleared: fine.isCleared,
          clearanceDate: fine.clearanceDate
        }
      });
    }
    console.log(`Added 3 demo fines for citizen ${crimeInfo.citizenProfile.fullName || crimeInfo.id}`);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
