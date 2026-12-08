// src/seed/visitLogsSeed.ts
/**
 * Seed script to add three sample hospital visit logs for each citizen.
 * Run with: npm run seed:visits
 */
import prisma from '../db';

async function main() {
  const citizens = await prisma.citizenProfile.findMany({
    include: { medicalInfo: true }
  });

  for (const citizen of citizens) {
    // Ensure medicalInfo exists
    let medicalInfo = citizen.medicalInfo;
    if (!medicalInfo) {
      medicalInfo = await prisma.medicalInfo.create({
        data: { citizenProfileId: citizen.id, status: 'Pending Review' }
      });
    }

    // Add three sample logs
    const sampleLogs = [
      {
        doctorName: 'Dr. Ayesha Rahman',
        hospitalName: 'Dhaka Medical College Hospital',
        visitDate: '2024-05-12',
        prescriptionPic: null
      },
      {
        doctorName: 'Dr. John Smith',
        hospitalName: 'City General Hospital',
        visitDate: '2025-03-03',
        prescriptionPic: null
      },
      {
        doctorName: 'Dr. Maria Gomez',
        hospitalName: 'International Health Center',
        visitDate: '2026-01-20',
        prescriptionPic: null
      }
    ];

    for (const log of sampleLogs) {
      await prisma.hospitalVisitLog.create({
        data: {
          medicalInfoId: medicalInfo.id,
          doctorName: log.doctorName,
          hospitalName: log.hospitalName,
          visitDate: log.visitDate,
          prescriptionPic: log.prescriptionPic
        }
      });
    }
    console.log(`Added 3 visit logs for citizen ${citizen.id}`);
  }
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
