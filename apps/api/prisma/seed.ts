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
  console.log('Seeding EduManage Phase 1 + Phase 2 demo data...');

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

  const demoAccountant = await prisma.user.upsert({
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

  const demoTeacher = await prisma.user.upsert({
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

  // Staff Profiles
  await prisma.staffProfile.upsert({
    where: { userId: demoTeacher.id },
    update: {},
    create: {
      schoolId: demoSchool.id,
      userId: demoTeacher.id,
      employeeCode: 'EMP-001',
      designation: 'Senior Class Teacher',
      qualification: 'M.Sc Mathematics, B.Ed',
      phone: '+923005556666',
    },
  });

  await prisma.staffProfile.upsert({
    where: { userId: demoAccountant.id },
    update: {},
    create: {
      schoolId: demoSchool.id,
      userId: demoAccountant.id,
      employeeCode: 'EMP-002',
      designation: 'School Accountant',
      qualification: 'ACCA Part-Qualified',
      phone: '+923007778888',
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

  // Phase 2: Academic Year, Holidays, Classes, Subjects
  const academicYear = await prisma.academicYear.upsert({
    where: {
      schoolId_name: {
        schoolId: demoSchool.id,
        name: '2026-2027',
      },
    },
    update: { isCurrent: true },
    create: {
      schoolId: demoSchool.id,
      name: '2026-2027',
      startDate: new Date('2026-08-01'),
      endDate: new Date('2027-05-31'),
      isCurrent: true,
    },
  });

  await prisma.schoolCalendarEvent.upsert({
    where: {
      schoolId_academicYearId_date: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        date: new Date('2026-08-14'),
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      academicYearId: academicYear.id,
      date: new Date('2026-08-14'),
      title: 'Independence Day (Pakistan)',
      type: 'HOLIDAY',
      isNonWorkingDay: true,
    },
  });

  await prisma.schoolCalendarEvent.upsert({
    where: {
      schoolId_academicYearId_date: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        date: new Date('2027-03-23'),
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      academicYearId: academicYear.id,
      date: new Date('2027-03-23'),
      title: 'Pakistan Day',
      type: 'HOLIDAY',
      isNonWorkingDay: true,
    },
  });

  const grade5A = await prisma.classSection.upsert({
    where: {
      schoolId_academicYearId_gradeName_sectionName: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        gradeName: 'Grade 5',
        sectionName: 'A',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      academicYearId: academicYear.id,
      gradeName: 'Grade 5',
      sectionName: 'A',
      capacity: 35,
      roomNumber: 'Room 101',
    },
  });

  const grade5B = await prisma.classSection.upsert({
    where: {
      schoolId_academicYearId_gradeName_sectionName: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        gradeName: 'Grade 5',
        sectionName: 'B',
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      academicYearId: academicYear.id,
      gradeName: 'Grade 5',
      sectionName: 'B',
      capacity: 35,
      roomNumber: 'Room 102',
    },
  });

  const subjects = [
    { code: 'MATH', name: 'Mathematics', isElective: false, isCoScholastic: false },
    { code: 'ENG', name: 'English', isElective: false, isCoScholastic: false },
    { code: 'SCI', name: 'General Science', isElective: false, isCoScholastic: false },
    { code: 'URDU', name: 'Urdu', isElective: false, isCoScholastic: false },
    { code: 'CS', name: 'Computer Science', isElective: true, isCoScholastic: false },
    { code: 'ART', name: 'Art & Craft', isElective: false, isCoScholastic: true },
  ];

  const subjectMap = new Map<string, string>();
  for (const subj of subjects) {
    const created = await prisma.subject.upsert({
      where: {
        schoolId_code: {
          schoolId: demoSchool.id,
          code: subj.code,
        },
      },
      update: {},
      create: {
        schoolId: demoSchool.id,
        ...subj,
      },
    });
    subjectMap.set(subj.code, created.id);
  }

  // Teacher Assignments (Class Teacher + Subject Teacher)
  const existingClassTeacher = await prisma.teacherAssignment.findFirst({
    where: {
      schoolId: demoSchool.id,
      academicYearId: academicYear.id,
      classSectionId: grade5A.id,
      assignmentRole: 'CLASS_TEACHER',
    },
  });
  if (!existingClassTeacher) {
    await prisma.teacherAssignment.create({
      data: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        teacherUserId: demoTeacher.id,
        classSectionId: grade5A.id,
        assignmentRole: 'CLASS_TEACHER',
      },
    });
  }

  const mathId = subjectMap.get('MATH');
  if (mathId) {
    const existingMathTeacher = await prisma.teacherAssignment.findFirst({
      where: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        teacherUserId: demoTeacher.id,
        classSectionId: grade5A.id,
        subjectId: mathId,
        assignmentRole: 'SUBJECT_TEACHER',
      },
    });
    if (!existingMathTeacher) {
      await prisma.teacherAssignment.create({
        data: {
          schoolId: demoSchool.id,
          academicYearId: academicYear.id,
          teacherUserId: demoTeacher.id,
          classSectionId: grade5A.id,
          subjectId: mathId,
          assignmentRole: 'SUBJECT_TEACHER',
        },
      });
    }
  }

  // Students with SIS Profile fields
  const student1 = await prisma.student.upsert({
    where: {
      schoolId_admissionNo: {
        schoolId: demoSchool.id,
        admissionNo: 'ADM-001',
      },
    },
    update: {
      medicalFlags: 'Peanut Allergy (carry EpiPen)',
      gender: 'MALE',
      bloodGroup: 'B+',
      emergencyContacts: [
        { name: 'Tariq Khan', relation: 'Father', phone: '+923001112222' },
      ],
      authorizedPickups: [
        {
          name: 'Tariq Khan',
          relation: 'Father',
          phone: '+923001112222',
          cnicLast4: '4821',
        },
      ],
    },
    create: {
      schoolId: demoSchool.id,
      admissionNo: 'ADM-001',
      fullName: 'Aarav Khan',
      gender: 'MALE',
      bloodGroup: 'B+',
      medicalFlags: 'Peanut Allergy (carry EpiPen)',
      emergencyContacts: [
        { name: 'Tariq Khan', relation: 'Father', phone: '+923001112222' },
      ],
      authorizedPickups: [
        {
          name: 'Tariq Khan',
          relation: 'Father',
          phone: '+923001112222',
          cnicLast4: '4821',
        },
      ],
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
    update: { gender: 'FEMALE', bloodGroup: 'O+' },
    create: {
      schoolId: demoSchool.id,
      admissionNo: 'ADM-002',
      fullName: 'Zoya Ahmed',
      gender: 'FEMALE',
      bloodGroup: 'O+',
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
    update: { gender: 'FEMALE', bloodGroup: 'A+' },
    create: {
      schoolId: demoSchool.id,
      admissionNo: 'ADM-003',
      fullName: 'Hina Khan',
      gender: 'FEMALE',
      bloodGroup: 'A+',
      status: 'ACTIVE',
    },
  });

  // Immutable StudentEnrollments for 2026-2027
  await prisma.studentEnrollment.upsert({
    where: {
      schoolId_studentId_academicYearId: {
        schoolId: demoSchool.id,
        studentId: student1.id,
        academicYearId: academicYear.id,
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      studentId: student1.id,
      academicYearId: academicYear.id,
      classSectionId: grade5A.id,
      rollNumber: 1,
      status: 'ENROLLED',
    },
  });

  await prisma.studentEnrollment.upsert({
    where: {
      schoolId_studentId_academicYearId: {
        schoolId: demoSchool.id,
        studentId: student2.id,
        academicYearId: academicYear.id,
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      studentId: student2.id,
      academicYearId: academicYear.id,
      classSectionId: grade5A.id,
      rollNumber: 2,
      status: 'ENROLLED',
    },
  });

  await prisma.studentEnrollment.upsert({
    where: {
      schoolId_studentId_academicYearId: {
        schoolId: demoSchool.id,
        studentId: student3.id,
        academicYearId: academicYear.id,
      },
    },
    update: {},
    create: {
      schoolId: demoSchool.id,
      studentId: student3.id,
      academicYearId: academicYear.id,
      classSectionId: grade5B.id,
      rollNumber: 1,
      status: 'ENROLLED',
    },
  });

  // Sample Admission Application (APPLIED — ready for Admin enrollment test)
  const existingApp = await prisma.admissionApplication.findFirst({
    where: {
      schoolId: demoSchool.id,
      applicantName: 'Hamza Raza',
    },
  });
  if (!existingApp) {
    await prisma.admissionApplication.create({
      data: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        targetClassSectionId: grade5A.id,
        applicantName: 'Hamza Raza',
        gender: 'MALE',
        guardianName: 'Salman Raza',
        guardianPhone: '+923009998877',
        guardianRelation: 'FATHER',
        previousSchool: 'Lahore Grammar Prep',
        status: 'VERIFIED',
        notes: 'B-Form and transfer certificate verified at front desk.',
      },
    });
  }

  // Phase 4: Sample Timetable Slots & Daily Homework Entry for Grade 5 - A
  const engId = subjectMap.get('ENG');
  if (mathId) {
    const existingSlot = await prisma.timetableSlot.findFirst({
      where: {
        schoolId: demoSchool.id,
        classSectionId: grade5A.id,
        dayOfWeek: 'MONDAY',
        startTime: '08:00',
      },
    });
    if (!existingSlot) {
      await prisma.timetableSlot.createMany({
        data: [
          {
            schoolId: demoSchool.id,
            academicYearId: academicYear.id,
            classSectionId: grade5A.id,
            subjectId: mathId,
            teacherUserId: demoTeacher.id,
            dayOfWeek: 'MONDAY',
            startTime: '08:00',
            endTime: '08:45',
            roomNumber: 'Room 101',
          },
          {
            schoolId: demoSchool.id,
            academicYearId: academicYear.id,
            classSectionId: grade5A.id,
            subjectId: engId ?? mathId,
            teacherUserId: demoTeacher.id,
            dayOfWeek: 'TUESDAY',
            startTime: '08:00',
            endTime: '08:45',
            roomNumber: 'Room 101',
          },
          {
            schoolId: demoSchool.id,
            academicYearId: academicYear.id,
            classSectionId: grade5A.id,
            subjectId: mathId,
            teacherUserId: demoTeacher.id,
            dayOfWeek: 'WEDNESDAY',
            startTime: '08:45',
            endTime: '09:30',
            roomNumber: 'Room 101',
          },
        ],
      });
    }

    const existingHw = await prisma.homeworkEntry.findFirst({
      where: {
        schoolId: demoSchool.id,
        classSectionId: grade5A.id,
        title: 'Chapter 4: Fractions Practice Worksheet',
      },
    });
    if (!existingHw) {
      await prisma.homeworkEntry.create({
        data: {
          schoolId: demoSchool.id,
          academicYearId: academicYear.id,
          classSectionId: grade5A.id,
          subjectId: mathId,
          teacherUserId: demoTeacher.id,
          assignedDate: new Date('2026-12-26'),
          dueDate: new Date('2026-12-29'),
          title: 'Chapter 4: Fractions Practice Worksheet',
          instructions:
            'Solve Exercise 4.2 questions 1–8 neatly in your Mathematics notebook and bring it for review on Tuesday.',
        },
      });
    }

    // Phase 5: Default Pakistan K-12 Grading Scheme + Mid-Term Exam Term & Papers
    const gradingScheme = await prisma.gradingScheme.upsert({
      where: {
        schoolId_name: {
          schoolId: demoSchool.id,
          name: 'Pakistan Standard K-12 Grading',
        },
      },
      update: {},
      create: {
        schoolId: demoSchool.id,
        name: 'Pakistan Standard K-12 Grading',
        isDefault: true,
        bands: [
          { minPercent: 90, maxPercent: 100, grade: 'A+', gpa: 4.0, remark: 'Outstanding' },
          { minPercent: 80, maxPercent: 89.99, grade: 'A', gpa: 3.7, remark: 'Excellent' },
          { minPercent: 70, maxPercent: 79.99, grade: 'B', gpa: 3.0, remark: 'Very Good' },
          { minPercent: 60, maxPercent: 69.99, grade: 'C', gpa: 2.3, remark: 'Good' },
          { minPercent: 50, maxPercent: 59.99, grade: 'D', gpa: 1.7, remark: 'Satisfactory' },
          { minPercent: 0, maxPercent: 49.99, grade: 'F', gpa: 0.0, remark: 'Needs Improvement' },
        ],
      },
    });

    const midTerm = await prisma.examTerm.upsert({
      where: {
        schoolId_academicYearId_name: {
          schoolId: demoSchool.id,
          academicYearId: academicYear.id,
          name: 'Mid-Term Examination 2026',
        },
      },
      update: {},
      create: {
        schoolId: demoSchool.id,
        academicYearId: academicYear.id,
        gradingSchemeId: gradingScheme.id,
        name: 'Mid-Term Examination 2026',
        weightagePercent: 40,
        startDate: new Date('2026-12-10'),
        endDate: new Date('2026-12-20'),
        status: 'DRAFT',
      },
    });

    const artId = subjectMap.get('ART');
    const paperSubjects = [
      { subjectId: mathId, maxMarks: 100, passingMarks: 40 },
      ...(engId ? [{ subjectId: engId, maxMarks: 100, passingMarks: 40 }] : []),
      ...(artId ? [{ subjectId: artId, maxMarks: 50, passingMarks: 20 }] : []),
    ];

    for (const ps of paperSubjects) {
      await prisma.examSubjectPaper.upsert({
        where: {
          schoolId_examTermId_classSectionId_subjectId: {
            schoolId: demoSchool.id,
            examTermId: midTerm.id,
            classSectionId: grade5A.id,
            subjectId: ps.subjectId,
          },
        },
        update: {},
        create: {
          schoolId: demoSchool.id,
          examTermId: midTerm.id,
          classSectionId: grade5A.id,
          subjectId: ps.subjectId,
          maxMarks: ps.maxMarks,
          passingMarks: ps.passingMarks,
          workflowStatus: 'DRAFT',
        },
      });
    }
  }

  // Guardianships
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

  console.log('Seed completed cleanly (Phase 1 + Phase 2 data ready).');
}

main()
  .catch((err: unknown) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
