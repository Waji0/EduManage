import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required to run seed');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main(): Promise<void> {
  console.log('Seeding EduManage Phase 1 demo data...');

  const adminHash = await argon2.hash('Admin@12345!', { type: argon2.argon2id });
  const accountantHash = await argon2.hash('Accountant@12345!', {
    type: argon2.argon2id,
  });
  const teacherHash = await argon2.hash('Teacher@12345!', {
    type: argon2.argon2id,
  });

  // 1. Primary Demo School (Pakistan)
  const demoSchool = await prisma.school.upsert({
    where: { code: 'DEMO-PK' },
    update: {},
    create: {
      code: 'DEMO-PK',
      name: 'Beacon Crescent School',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
    },
  });

  const demoAdmin = await prisma.user.upsert({
    where: {
      schoolId_email: {
        schoolId: demoSchool.id,
        email: 'admin@demo.edu.pk',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      role: 'ADMIN',
      fullName: 'Principal Ayesha Malik',
      email: 'admin@demo.edu.pk',
      passwordHash: adminHash,
      totpEnabled: false,
    },
  });

  await prisma.user.upsert({
    where: {
      schoolId_email: {
        schoolId: demoSchool.id,
        email: 'accountant@demo.edu.pk',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      role: 'ACCOUNTANT',
      fullName: 'Imran Qureshi (Accounts)',
      email: 'accountant@demo.edu.pk',
      passwordHash: accountantHash,
      totpEnabled: false,
    },
  });

  await prisma.user.upsert({
    where: {
      schoolId_email: {
        schoolId: demoSchool.id,
        email: 'teacher@demo.edu.pk',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      role: 'TEACHER',
      fullName: 'Sana Farooq (Class Teacher)',
      email: 'teacher@demo.edu.pk',
      passwordHash: teacherHash,
      totpEnabled: false,
    },
  });

  const parent1 = await prisma.user.upsert({
    where: {
      schoolId_phone: {
        schoolId: demoSchool.id,
        phone: '+923001112222',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      role: 'PARENT',
      fullName: 'Tariq Khan',
      phone: '+923001112222',
      consentAcceptedAt: new Date(),
    },
  });

  const parent2 = await prisma.user.upsert({
    where: {
      schoolId_phone: {
        schoolId: demoSchool.id,
        phone: '+923003334444',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      role: 'PARENT',
      fullName: 'Nadia Ahmed',
      phone: '+923003334444',
      consentAcceptedAt: new Date(),
    },
  });

  const student1 = await prisma.student.upsert({
    where: {
      schoolId_admissionNo: {
        schoolId: demoSchool.id,
        admissionNo: 'ADM-001',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      admissionNo: 'ADM-001',
      fullName: 'Aarav Khan',
      status: 'ACTIVE',
    },
  });

  const student2 = await prisma.student.upsert({
    where: {
      schoolId_admissionNo: {
        schoolId: demoSchool.id,
        admissionNo: 'ADM-002',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      admissionNo: 'ADM-002',
      fullName: 'Zoya Ahmed',
      status: 'ACTIVE',
    },
  });

  const student3 = await prisma.student.upsert({
    where: {
      schoolId_admissionNo: {
        schoolId: demoSchool.id,
        admissionNo: 'ADM-003',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      admissionNo: 'ADM-003',
      fullName: 'Hina Khan',
      status: 'ACTIVE',
    },
  });

  // Verified guardianship: Parent 1 -> Student 1
  await prisma.guardianship.upsert({
    where: {
      schoolId_parentUserId_studentId: {
        schoolId: demoSchool.id,
        parentUserId: parent1.id,
        studentId: student1.id,
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      parentUserId: parent1.id,
      studentId: student1.id,
      relation: 'FATHER',
      status: 'VERIFIED',
      verifiedById: demoAdmin.id,
      verifiedAt: new Date(),
      consentRecordedAt: new Date(),
    },
  });

  // Pending guardianship: Parent 1 -> Student 3 (for Admin verification testing)
  await prisma.guardianship.upsert({
    where: {
      schoolId_parentUserId_studentId: {
        schoolId: demoSchool.id,
        parentUserId: parent1.id,
        studentId: student3.id,
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      parentUserId: parent1.id,
      studentId: student3.id,
      relation: 'FATHER',
      status: 'PENDING',
    },
  });

  // Verified guardianship: Parent 2 -> Student 2
  await prisma.guardianship.upsert({
    where: {
      schoolId_parentUserId_studentId: {
        schoolId: demoSchool.id,
        parentUserId: parent2.id,
        studentId: student2.id,
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      parentUserId: parent2.id,
      studentId: student2.id,
      relation: 'MOTHER',
      status: 'VERIFIED',
      verifiedById: demoAdmin.id,
      verifiedAt: new Date(),
      consentRecordedAt: new Date(),
    },
  });

  // 2. Rival School (for Cross-Tenant Isolation testing)
  const rivalSchool = await prisma.school.upsert({
    where: { code: 'RIVAL-PK' },
    update: {},
    create: {
      code: 'RIVAL-PK',
      name: 'Crescent Valley Academy',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
    },
  });

  await prisma.user.upsert({
    where: {
      schoolId_email: {
        schoolId: rivalSchool.id,
        email: 'admin@rival.edu.pk',
      },
    },
    update: {},
    create: {
      schoolId: rivalSchool.id,
      role: 'ADMIN',
      fullName: 'Rival School Admin',
      email: 'admin@rival.edu.pk',
      passwordHash: adminHash,
      totpEnabled: false,
    },
  });

  await prisma.student.upsert({
    where: {
      schoolId_admissionNo: {
        schoolId: rivalSchool.id,
        admissionNo: 'ADM-901',
      },
    },
    update: {},
    create: {
      schoolId: rivalSchool.id,
      admissionNo: 'ADM-901',
      fullName: 'Bilal Siddiqui',
      status: 'ACTIVE',
    },
  });

  console.log('Seed completed cleanly:');
  console.log('  School 1: DEMO-PK (Beacon Crescent School)');
  console.log('    ADMIN:      admin@demo.edu.pk / Admin@12345!');
  console.log('    ACCOUNTANT: accountant@demo.edu.pk / Accountant@12345!');
  console.log('    TEACHER:    teacher@demo.edu.pk / Teacher@12345!');
  console.log('    PARENT 1:   +923001112222 (Verified: ADM-001, Pending: ADM-003)');
  console.log('    PARENT 2:   +923003334444 (Verified: ADM-002)');
  console.log('  School 2: RIVAL-PK (Crescent Valley Academy)');
}

main()
  .catch((err: unknown) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
