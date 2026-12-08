import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production' || await prisma.correctionRequest.count()) {
    throw new Error('The legacy demo reset requires a local database without correction requests.');
  }
  console.log('Seeding database with comprehensive test data...');

  // 1. Clean up existing data in correct dependency order
  console.log('Cleaning up old data...');
  await prisma.supportMessage.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.consentRequest.deleteMany({});
  await prisma.fraudAlert.deleteMany({});
  await prisma.document.deleteMany({});
  await prisma.identityInfo.deleteMany({});
  await prisma.educationInfo.deleteMany({});
  await prisma.financialInfo.deleteMany({});
  await prisma.medicalInfo.deleteMany({});
  await prisma.crimeInfo.deleteMany({});
  await prisma.citizenProfile.deleteMany({});
  await prisma.user.deleteMany({});

  // 2. Hash passwords
  const passwordHash = await bcrypt.hash('1234', 10);
  const passwordCitizen = passwordHash;
  const passwordAdmin = passwordHash;

  // 3. Create Admins
  console.log('Creating Admin accounts...');
  const admin1 = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-a000-000000000001',
      email: 'admin@gmail.com',
      passwordHash: passwordHash,
      role: 'Admin'
    }
  });

  // 4. Create Verifiers (Institutions)
  console.log('Creating Verifier accounts...');
  const verifierJob = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-a000-000000000002',
      email: 'interviewer@gmail.com',
      passwordHash: passwordHash,
      role: 'JobInterviewer'
    }
  });

  const verifierBank = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-a000-000000000003',
      email: 'bank@gmail.com',
      passwordHash: passwordHash,
      role: 'BankLoanOfficer'
    }
  });

  const verifierDoctor = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-a000-000000000004',
      email: 'doctor@gmail.com',
      passwordHash: passwordHash,
      role: 'Doctor'
    }
  });

  const verifierSecurity = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-a000-000000000005',
      email: 'security@gmail.com',
      passwordHash: passwordHash,
      role: 'IntelligenceDepartment'
    }
  });



  // 5. Create Citizens
  console.log('Creating Citizens and profiles...');
  
  // Citizen 1: Md Robiul (Fully Verified)
  const citizenRobiul = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-b000-000000000001',
      email: 'citizen@gmail.com',
      passwordHash: passwordCitizen,
      role: 'Citizen',
      citizenProfile: {
        create: {
          id: '00000000-0000-4000-c000-000000000001',
          citizenId: 'SCTN-987654',
          fullName: 'Md Robiul',
          phone: '+8801700000000',
          dob: new Date('1990-01-01'),
          gender: 'Male',
          address: 'Dhaka, Bangladesh',
          emergencyContactName: 'Jane Doe',
          emergencyContactNumber: '+8801800000000',
          emergencyContactRelationship: 'Spouse',
          bloodGroup: 'O+',
          fathersName: 'Md Abul Kalam',
          mothersName: 'Amena Begum',
          nationality: 'Bangladeshi',
          maritalStatus: 'Married',
          religion: 'Islam',
          identityInfo: {
            create: {
              nid: '1234567890',
              nidNameBangla: 'মোঃ রবিউল',
              nidFathersNameBangla: 'মোঃ আবুল কালাম',
              nidMothersNameBangla: 'আমেনা বেগম',
              nidStatus: 'Verified',
              
              passport: 'E1234567',
              passportType: 'Ordinary',
              passportIssueDate: '2022-05-15',
              passportExpiryDate: '2032-05-14',
              passportIssuePlace: 'DIP, Dhaka',
              passportStatus: 'Verified',
              
              drivingLicense: 'DL123456',
              drivingLicenseType: 'Non-Professional',
              drivingLicenseVehicleCategories: 'Light, Motorcycle',
              drivingLicenseIssueDate: '2020-08-10',
              drivingLicenseExpiryDate: '2030-08-09',
              drivingLicenseStatus: 'Verified',
              
              tradeLicense: 'TR-98765',
              tradeLicenseBusinessName: 'Robiul Software Solutions',
              tradeLicenseBusinessType: 'IT Services',
              tradeLicenseIssueAuthority: 'Dhaka North City Corporation',
              tradeLicenseFiscalYear: '2025-2026',
              tradeLicenseStatus: 'Verified',
              
              tin: '9876543210',
              tinCircleZone: 'Circle-150, Zone-08, Dhaka',
              tinAssessmentStatus: 'Return Filed',
              tinStatus: 'Verified',
              
              landRecord: 'BS 1045',
              landRecordDaagNumber: 'Plot No. 250',
              landRecordMouzaThana: 'Mouza-Badda, Thana-Badda',
              landRecordDistrict: 'Dhaka',
              landRecordStatus: 'Verified',
              
              familyCard: 'FAM-88776655',
              familyCardMembersCount: '4',
              familyCardStatus: 'Verified',

              farmerCard: 'FRM-11223344',
              farmerCardType: 'General Farmer',
              farmerCardStatus: 'Verified',

              status: 'Verified'
            }
          },
          educationInfo: {
            create: {
              sscRoll: '100100',
              sscReg: '999000',
              sscGpa: 5.00,
              sscGroup: 'Science',
              sscBoard: 'Dhaka',
              sscPassingYear: 2007,
              sscInstitution: 'RDA Lab School',
              sscStatus: 'Verified',
              
              hscRoll: '200200',
              hscReg: '999000',
              hscGpa: 4.80,
              hscGroup: 'Science',
              hscBoard: 'Dhaka',
              hscPassingYear: 2009,
              hscInstitution: 'Rajuk Uttara Model College',
              hscStatus: 'Verified',
              
              university: 'Dhaka University',
              degree: 'BSc in Computer Science',
              universityDepartment: 'Computer Science & Engineering',
              universityStudentId: '011103055',
              cgpa: 3.75,
              universitySemester: 'Graduated',
              graduationYear: 2013,
              universityEnrollmentYear: 2010,
              universityStatus: 'Verified',
              
              status: 'Verified'
            }
          },
          financialInfo: {
            create: {
              occupation: 'Software Engineer',
              employmentStatus: 'Full-time',
              companyName: 'Oxyverde Solutions',
              workExperience: '5 Years, 2 Months',
              officeAddressEmail: 'Gulshan-2, Dhaka; work@robiul.dev',
              occupationStatus: 'Verified',
              
              monthlyIncome: 85000,
              netTakeHomePay: 78000,
              primaryIncomeSource: 'Salary',
              secondaryIncome: 'Freelance Remittance',
              preferredPayoutMethod: 'Bank Transfer',
              incomeStatus: 'Verified',
              incomeVerificationBadge: 'Verified via Bank Statement',
              
              tin: '9876543210',
              taxZoneCircle: 'Zone-08, Circle-150, Dhaka',
              taxRegistrationStatus: 'Registered / Active',
              taxpayerAssessmentCategory: 'Individual',
              taxComplianceStatus: 'Verified',
              
              taxClearanceStatus: 'Compliant / Up-to-Date',
              lastReturnSubmissionDate: '2025-11-20',
              taxYearOfLastReturn: 'Assessment Year 2025-2026',
              acknowledgmentReceiptNumber: 'ACK-99228811',
              totalTaxPaid: 45000,
              taxClearanceStatusBadge: 'Verified',
              
              bankAccountNumber: '110228833441',
              bankNameBranch: 'City Bank Ltd., Gulshan Branch',
              routingNumber: '220150367',
              mfsWallet: '01700000000',
              wealthStatus: 'Verified',
              
              status: 'Verified'
            }
          },
          documents: {
            create: [
              { type: 'NID', fileUrl: '/uploads/fake-nid-1234567890.pdf', status: 'Verified' },
              { type: 'Passport', fileUrl: '/uploads/fake-passport-e1234567.pdf', status: 'Verified' },
              { type: 'SSC Certificate', fileUrl: '/uploads/fake-ssc-100100.pdf', status: 'Verified' },
              { type: 'HSC Certificate', fileUrl: '/uploads/fake-hsc-200200.pdf', status: 'Verified' },
              { type: 'Birth Certificate', fileUrl: '/uploads/fake-birth-certificate-robiul.pdf', status: 'Verified' },
              { type: 'Police Clearance', fileUrl: '/uploads/fake-police-clearance-pcc-2026-9911.pdf', status: 'Verified' },
              { type: 'Tax Certificate', fileUrl: '/uploads/fake-tin-9876543210.pdf', status: 'Verified' },
              { type: 'Family Card', fileUrl: '/uploads/fake-family-card.pdf', status: 'Verified' },
              { type: 'Farmer Card', fileUrl: '/uploads/fake-farmer-card.pdf', status: 'Verified' }
            ]
          },
          medicalInfo: {
            create: {
              bloodType: 'O+',
              allergies: 'Penicillin, Peanuts',
              chronicConditions: 'Asthma (Mild)',
              medicalHistory: 'Appendectomy (2018)',
              immunizationStatus: 'Fully Vaccinated',
              insuranceProvider: 'Green Delta Insurance',
              insurancePolicyNumber: 'GD-998822-X',
              status: 'Verified',
              visitLogs: {
                create: [
                  {
                    visitDate: '2026-03-10',
                    doctorName: 'Dr. Tanvir Rahman',
                    hospitalName: 'Square Hospital',
                    reason: 'Routine health checkup and physical exam',
                    prescriptionPic: '/uploads/demo-nid.png',
                    prescriptionPdf: '/uploads/demo-nid.png'
                  },
                  {
                    visitDate: '2026-04-15',
                    doctorName: 'Dr. Fahmida Yesmin',
                    hospitalName: 'Labaid Specialized Hospital',
                    reason: 'Chronic dust allergy consultation',
                    prescriptionPic: '/uploads/demo-nid.png',
                    prescriptionPdf: '/uploads/demo-nid.png'
                  },
                  {
                    visitDate: '2026-05-22',
                    doctorName: 'Dr. Amitav Chowdhury',
                    hospitalName: 'United Hospital',
                    reason: 'Asthma inhaler adjustments and lung test',
                    prescriptionPic: '/uploads/demo-nid.png',
                    prescriptionPdf: '/uploads/demo-nid.png'
                  },
                  {
                    visitDate: '2026-06-10',
                    doctorName: 'Dr. Nusrat Jahan',
                    hospitalName: 'Apollo Imperial Hospitals',
                    reason: 'Fever and general fatigue evaluation',
                    prescriptionPic: '/uploads/demo-nid.png',
                    prescriptionPdf: '/uploads/demo-nid.png'
                  }
                ]
              }
            }
          },
          crimeInfo: {
            create: {
              hasCriminalRecord: false,
              pendingCharges: 'None',
              recordDetails: 'No active or historical records',
              clearanceCertificateNumber: 'PCC-2026-9911',
              clearanceStatus: 'Cleared',
              status: 'Verified',
              fineLogs: {
                create: [
                  {
                    fineReason: 'Speeding ticket',
                    fineAmount: 1500,
                    fineDate: new Date('2026-05-10'),
                    isCleared: true,
                    clearanceDate: new Date('2026-05-12'),
                    clearanceNotes: 'Paid in full via mobile bank transfer'
                  },
                  {
                    fineReason: 'Illegal parking',
                    fineAmount: 500,
                    fineDate: new Date('2026-06-01'),
                    isCleared: true,
                    clearanceDate: new Date('2026-06-02'),
                    clearanceNotes: 'Paid online'
                  },
                  {
                    fineReason: 'Littering in public space',
                    fineAmount: 2000,
                    fineDate: new Date('2026-06-18'),
                    isCleared: false
                  }
                ]
              }
            }
          }
        }
      }
    }
  });

  // Citizen 2: Rahim Ali (Fully Verified Business Owner)
  const citizenRahim = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-b000-000000000002',
      email: 'rahim.ali@gmail.com',
      passwordHash: passwordCitizen,
      role: 'Citizen',
      citizenProfile: {
        create: {
          id: '00000000-0000-4000-c000-000000000002',
          citizenId: 'SCTN-112233',
          fullName: 'Rahim Ali',
          phone: '+8801711111111',
          dob: new Date('1985-05-15'),
          gender: 'Male',
          address: 'Sylhet, Bangladesh',
          emergencyContactName: 'Kamil Ali',
          emergencyContactNumber: '+8801811111111',
          bloodGroup: 'A+',
          identityInfo: {
            create: {
              nid: '2233445566',
              passport: 'E8899001',
              tradeLicense: 'TRADE-9900',
              status: 'Verified'
            }
          },
          educationInfo: {
            create: {
              sscRoll: '112233',
              sscReg: '888111',
              sscGpa: 4.50,
              hscRoll: '223344',
              hscReg: '888111',
              hscGpa: 4.20,
              university: 'SUST',
              degree: 'BBA',
              cgpa: 3.40,
              graduationYear: 2008,
              status: 'Verified'
            }
          },
          financialInfo: {
            create: {
              occupation: 'Merchant',
              employmentStatus: 'Self-employed',
              monthlyIncome: 120000,
              taxRegistrationStatus: 'Registered / Active',
              taxClearanceStatus: 'Compliant / Up-to-Date',
              tin: '8877665544',
              status: 'Verified'
            }
          },
          medicalInfo: {
            create: {
              bloodType: 'A+',
              allergies: 'None',
              chronicConditions: 'Hypertension',
              medicalHistory: 'None',
              immunizationStatus: 'Fully Vaccinated',
              insuranceProvider: 'MetLife Bangladesh',
              insurancePolicyNumber: 'ML-7711-A',
              status: 'Verified'
            }
          },
          documents: {
            create: [
              { type: 'NID', fileUrl: '/uploads/fake-nid-2233445566.pdf', status: 'Verified' },
              { type: 'Passport', fileUrl: '/uploads/fake-passport-e8899001.pdf', status: 'Verified' },
              { type: 'SSC Certificate', fileUrl: '/uploads/fake-ssc-112233.pdf', status: 'Verified' },
              { type: 'HSC Certificate', fileUrl: '/uploads/fake-hsc-223344.pdf', status: 'Verified' },
              { type: 'Birth Certificate', fileUrl: '/uploads/fake-birth-certificate-rahim.pdf', status: 'Verified' },
              { type: 'Trade License', fileUrl: '/uploads/fake-trade-license-trade-9900.pdf', status: 'Verified' },
              { type: 'Police Clearance', fileUrl: '/uploads/fake-police-clearance-pcc-2026-8800.pdf', status: 'Verified' }
            ]
          },
          crimeInfo: {
            create: {
              hasCriminalRecord: false,
              pendingCharges: 'None',
              recordDetails: 'No active or historical records',
              clearanceCertificateNumber: 'PCC-2026-8800',
              clearanceStatus: 'Cleared',
              status: 'Verified'
            }
          }
        }
      }
    }
  });

  // Citizen 3: Sarah Khan (Pending Review)
  const citizenSarah = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-b000-000000000003',
      email: 'sarah.khan@gmail.com',
      passwordHash: passwordCitizen,
      role: 'Citizen',
      citizenProfile: {
        create: {
          id: '00000000-0000-4000-c000-000000000003',
          citizenId: 'SCTN-445566',
          fullName: 'Sarah Khan',
          phone: '+8801722222222',
          dob: new Date('1995-10-10'),
          gender: 'Female',
          address: 'Chittagong, Bangladesh',
          emergencyContactName: 'Fatima Khan',
          emergencyContactNumber: '+8801822222222',
          bloodGroup: 'B+',
          identityInfo: {
            create: {
              nid: '9988776655',
              passport: 'E3344556',
              status: 'Pending Review'
            }
          },
          educationInfo: {
            create: {
              sscRoll: '300300',
              sscReg: '777111',
              sscGpa: 4.90,
              hscRoll: '400400',
              hscReg: '777111',
              hscGpa: 5.00,
              university: 'CUET',
              degree: 'BSc in Electrical Engineering',
              cgpa: 3.90,
              graduationYear: 2018,
              status: 'Pending Review'
            }
          },
          financialInfo: {
            create: {
              occupation: 'Electrical Engineer',
              employmentStatus: 'Full-time',
              monthlyIncome: 60000,
              taxRegistrationStatus: 'Registered / Active',
              taxClearanceStatus: 'Non-Compliant',
              tin: '1122334455',
              status: 'Pending Review'
            }
          },
          documents: {
            create: [
              { type: 'NID', fileUrl: '/uploads/fake-nid-9988776655.pdf', status: 'Pending Review' },
              { type: 'Passport', fileUrl: '/uploads/fake-passport-e3344556.pdf', status: 'Pending Review' },
              { type: 'SSC Certificate', fileUrl: '/uploads/fake-ssc-300300.pdf', status: 'Pending Review' },
              { type: 'HSC Certificate', fileUrl: '/uploads/fake-hsc-400400.pdf', status: 'Pending Review' },
              { type: 'Birth Certificate', fileUrl: '/uploads/fake-birth-certificate-sarah.pdf', status: 'Pending Review' }
            ]
          },
          medicalInfo: {
            create: {
              bloodType: 'B+',
              allergies: 'Dust, Pollen',
              chronicConditions: 'None',
              medicalHistory: 'None',
              immunizationStatus: 'Fully Vaccinated',
              status: 'Pending Review'
            }
          },
          crimeInfo: {
            create: {
              hasCriminalRecord: false,
              pendingCharges: 'None',
              recordDetails: 'No active or historical records',
              clearanceCertificateNumber: 'PCC-2026-7755',
              clearanceStatus: 'Pending Review',
              status: 'Pending Review'
            }
          }
        }
      }
    }
  });

  // Citizen 4: Tony Stark (Malibu Citizen - Verified but triggers fraud)
  const citizenTony = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-b000-000000000004',
      email: 'tony.stark@gmail.com',
      passwordHash: passwordCitizen,
      role: 'Citizen',
      citizenProfile: {
        create: {
          id: '00000000-0000-4000-c000-000000000004',
          citizenId: 'SCTN-300000',
          fullName: 'Tony Stark',
          phone: '+19000000000',
          dob: new Date('1970-05-29'),
          gender: 'Male',
          address: 'Malibu, California',
          emergencyContactName: 'Pepper Potts',
          emergencyContactNumber: '+19111111111',
          bloodGroup: 'A-',
          identityInfo: {
            create: {
              nid: '1111111111',
              passport: 'US3000',
              status: 'Verified'
            }
          },
          financialInfo: {
            create: {
              occupation: 'Industrialist',
              employmentStatus: 'Self-employed',
              monthlyIncome: 9999999,
              taxRegistrationStatus: 'Registered / Active',
              taxClearanceStatus: 'Compliant / Up-to-Date',
              tin: '3000300030',
              status: 'Verified'
            }
          },
          documents: {
            create: [
              { type: 'NID', fileUrl: '/uploads/fake-nid-1111111111.pdf', status: 'Verified' },
              { type: 'Passport', fileUrl: '/uploads/fake-passport-us3000.pdf', status: 'Verified' }
            ]
          }
        }
      }
    }
  });

  // Citizen 5: Bruce Wayne (Gotham Citizen - triggers NID Fraud)
  const citizenBruce = await prisma.user.create({
    data: {
      id: '00000000-0000-4000-b000-000000000005',
      email: 'bruce.wayne@gmail.com',
      passwordHash: passwordCitizen,
      role: 'Citizen',
      citizenProfile: {
        create: {
          id: '00000000-0000-4000-c000-000000000005',
          citizenId: 'SCTN-100001',
          fullName: 'Bruce Wayne',
          phone: '+19111111112',
          dob: new Date('1972-02-19'),
          gender: 'Male',
          address: 'Gotham City',
          emergencyContactName: 'Alfred Pennyworth',
          emergencyContactNumber: '+19111111113',
          bloodGroup: 'O-',
          identityInfo: {
            create: {
              nid: '1111111112', // Bruce NID
              passport: 'US1001',
              status: 'Pending Review'
            }
          },
          financialInfo: {
            create: {
              occupation: 'Chairman',
              employmentStatus: 'Full-time',
              monthlyIncome: 5000000,
              taxRegistrationStatus: 'Registered / Active',
              taxClearanceStatus: 'Compliant / Up-to-Date',
              tin: '1000100010',
              status: 'Pending Review'
            }
          },
          documents: {
            create: [
              { type: 'NID', fileUrl: '/uploads/fake-nid-1111111112.pdf', status: 'Pending Review' },
              { type: 'Passport', fileUrl: '/uploads/fake-passport-us1001.pdf', status: 'Pending Review' }
            ]
          }
        }
      }
    }
  });

  // 6. Create Fraud Alerts
  // involvedUserIds stores CitizenProfile IDs (despite the field name) to match
  // the comparison in citizenController.getAlerts which uses profile.id.
  console.log('Generating Fraud Alerts...');
  const tonyProfile = await prisma.citizenProfile.findUnique({ where: { userId: citizenTony.id } });
  const bruceProfile = await prisma.citizenProfile.findUnique({ where: { userId: citizenBruce.id } });
  if (tonyProfile && bruceProfile) {
    await prisma.fraudAlert.create({
      data: {
        duplicateType: 'NID',
        duplicateValue: '1111111111',
        involvedUserIds: JSON.stringify([tonyProfile.id, bruceProfile.id]),
        status: 'Open'
      }
    });
  }

  // 7. Create Consent Requests
  console.log('Seeding Consent Requests...');
  
  // Verifier Job (farhanshahriar213@gmail.com) Requests
  await prisma.consentRequest.createMany({
    data: [
      {
        requesterId: verifierJob.id,
        targetId: citizenRobiul.id,
        requestedData: JSON.stringify(['Identity Info', 'Education Info']),
        status: 'Approved',
        expiryTime: new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 hours
        approvedAt: new Date()
      },
      {
        requesterId: verifierJob.id,
        targetId: citizenSarah.id,
        requestedData: JSON.stringify(['Education Info']),
        status: 'Pending'
      },
      {
        requesterId: verifierJob.id,
        targetId: citizenRahim.id,
        requestedData: JSON.stringify(['Identity Info', 'Education Info', 'Financial Info']),
        status: 'Rejected'
      }
    ]
  });

  // Verifier Bank (nabilboss0099888@gmail.com) Requests
  await prisma.consentRequest.createMany({
    data: [
      {
        requesterId: verifierBank.id,
        targetId: citizenRobiul.id,
        requestedData: JSON.stringify(['Identity Info', 'Financial Info']),
        status: 'Approved',
        expiryTime: new Date(Date.now() + 1 * 60 * 60 * 1000), // 1 hour
        approvedAt: new Date()
      },
      {
        requesterId: verifierBank.id,
        targetId: citizenRahim.id,
        requestedData: JSON.stringify(['Financial Info']),
        status: 'Approved',
        expiryTime: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
        approvedAt: new Date()
      },
      {
        requesterId: verifierBank.id,
        targetId: citizenTony.id,
        requestedData: JSON.stringify(['Financial Info']),
        status: 'Pending'
      }
    ]
  });

  // Verifier Job Requests (using verifierJob for Education Info request)
  await prisma.consentRequest.create({
    data: {
      requesterId: verifierJob.id,
      targetId: citizenRobiul.id,
      requestedData: JSON.stringify(['Education Info']),
      status: 'Expired',
      expiryTime: new Date(Date.now() - 24 * 60 * 60 * 1000) // Expired yesterday
    }
  });

  // 8. Audit Logs
  console.log('Seeding System Audit Logs...');
  await prisma.auditLog.createMany({
    data: [
      { userId: admin1.id, action: 'LOGIN', entity: 'User' },
      { userId: citizenRobiul.id, action: 'LOGIN', entity: 'User' },
      { userId: citizenRobiul.id, action: 'UPDATE_PROFILE', entity: 'CitizenProfile' },
      { userId: verifierJob.id, action: 'LOGIN', entity: 'User' },
      { userId: verifierJob.id, action: 'REQUEST_ACCESS', entity: 'ConsentRequest' },
      { userId: citizenRobiul.id, action: 'APPROVE_CONSENT', entity: 'ConsentRequest' }
    ]
  });

  // 9. Support Messages
  console.log('Seeding Support Messages...');
  await prisma.supportMessage.createMany({
    data: [
      {
        citizenId: citizenRobiul.id,
        senderId: citizenRobiul.id,
        message: 'Hello Support, I noticed a typo in my address verification status. Can you please check?',
        createdAt: new Date(Date.now() - 3600000 * 24) // 1 day ago
      },
      {
        citizenId: citizenRobiul.id,
        senderId: admin1.id,
        message: 'Hello Md Robiul, we have reviewed your document and updated your basic profile address to verified.',
        createdAt: new Date(Date.now() - 3600000 * 23) // 23 hours ago
      },
      {
        citizenId: citizenRobiul.id,
        senderId: citizenRobiul.id,
        message: 'Thank you! It looks perfect now.',
        createdAt: new Date(Date.now() - 3600000 * 22) // 22 hours ago
      }
    ]
  });

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
