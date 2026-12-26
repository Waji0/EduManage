import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import type {
  AuthorizedPickup,
  CreateAdmissionInput,
  CsvImportError,
  CsvImportResult,
  EmergencyContact,
  EnrollAdmissionInput,
  EnrollStudentInput,
  Role,
  StudentDocumentDto,
  StudentEnrollmentDto,
  StudentRecordDto,
  UpdateAdmissionStatusInput,
  UpdateStudentProfileInput,
} from '@edumanage/shared';
import { CsvStudentRowSchema } from '@edumanage/shared';
import {
  STORAGE_ADAPTER,
  type StorageAdapter,
} from '../../common/storage/storage.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

type StudentWithEnrollments = Prisma.StudentGetPayload<{
  include: {
    enrollments: {
      include: {
        academicYear: { select: { id: true; name: true; isCurrent: true } };
        classSection: {
          select: { id: true; gradeName: true; sectionName: true };
        };
      };
    };
  };
}>;

@Injectable()
export class SisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(STORAGE_ADAPTER)
    private readonly storage: StorageAdapter,
  ) {}

  /**
   * Formats a student record according to the requester's role.
   * ACCOUNTANT strictly receives billing/identity fields only (zero medical/pickup data).
   */
  formatStudentForRole(
    student: StudentWithEnrollments,
    role: Role,
  ): StudentRecordDto {
    const mappedEnrollments: StudentEnrollmentDto[] = student.enrollments.map(
      (e) => ({
        id: e.id,
        academicYearId: e.academicYearId,
        academicYearName: e.academicYear.name,
        classSectionId: e.classSectionId,
        gradeName: e.classSection.gradeName,
        sectionName: e.classSection.sectionName,
        rollNumber: e.rollNumber,
        status: e.status,
      }),
    );

    const currentEnrollment =
      student.enrollments.find((e) => e.academicYear.isCurrent) ??
      student.enrollments[0] ??
      null;

    const currentDto: StudentEnrollmentDto | null = currentEnrollment
      ? {
          id: currentEnrollment.id,
          academicYearId: currentEnrollment.academicYearId,
          academicYearName: currentEnrollment.academicYear.name,
          classSectionId: currentEnrollment.classSectionId,
          gradeName: currentEnrollment.classSection.gradeName,
          sectionName: currentEnrollment.classSection.sectionName,
          rollNumber: currentEnrollment.rollNumber,
          status: currentEnrollment.status,
        }
      : null;

    // Strict field-level allowlist for Accountant
    if (role === 'ACCOUNTANT') {
      return {
        id: student.id,
        admissionNo: student.admissionNo,
        fullName: student.fullName,
        status: student.status,
        currentEnrollment: currentDto,
      };
    }

    return {
      id: student.id,
      admissionNo: student.admissionNo,
      fullName: student.fullName,
      status: student.status,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth
        ? student.dateOfBirth.toISOString().slice(0, 10)
        : null,
      bloodGroup: student.bloodGroup,
      address: student.address,
      medicalFlags: student.medicalFlags,
      emergencyContacts:
        (student.emergencyContacts as EmergencyContact[] | null) ?? null,
      authorizedPickups:
        (student.authorizedPickups as AuthorizedPickup[] | null) ?? null,
      currentEnrollment: currentDto,
      enrollments: mappedEnrollments,
    };
  }

  // --- Admissions Pipeline ---
  async listAdmissions(schoolId: string) {
    return this.prisma.forSchool(schoolId).admissionApplication.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async createAdmission(
    actor: AuthenticatedUser,
    input: CreateAdmissionInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const year = await db.academicYear.findFirst({
      where: { id: input.academicYearId },
    });
    if (!year) {
      throw new NotFoundException('Academic year not found');
    }

    const created = await db.admissionApplication.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        targetClassSectionId: input.targetClassSectionId ?? null,
        applicantName: input.applicantName,
        dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
        gender: input.gender ?? null,
        guardianName: input.guardianName,
        guardianPhone: input.guardianPhone,
        guardianRelation: input.guardianRelation,
        previousSchool: input.previousSchool ?? null,
        notes: input.notes ?? null,
        status: 'ENQUIRY',
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ADMISSION_CREATED',
      entityType: 'AdmissionApplication',
      entityId: created.id,
      after: { applicantName: created.applicantName, status: created.status },
    });

    return created;
  }

  async updateAdmissionStatus(
    actor: AuthenticatedUser,
    id: string,
    input: UpdateAdmissionStatusInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.admissionApplication.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Admission application not found');
    }
    if (existing.status === 'ENROLLED') {
      throw new BadRequestException(
        'Cannot change status of an already enrolled admission',
      );
    }

    const updated = await this.prisma.admissionApplication.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        notes: input.notes ?? existing.notes,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ADMISSION_STATUS_UPDATED',
      entityType: 'AdmissionApplication',
      entityId: existing.id,
      before: { status: existing.status },
      after: { status: updated.status },
    });

    return updated;
  }

  /**
   * Atomically enrolls an admission: checks section capacity, generates admissionNo
   * & rollNumber, creates Student + StudentEnrollment + Parent user + VERIFIED Guardianship.
   */
  async enrollAdmission(
    actor: AuthenticatedUser,
    id: string,
    input: EnrollAdmissionInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const app = await db.admissionApplication.findFirst({ where: { id } });
    if (!app) {
      throw new NotFoundException('Admission application not found');
    }
    if (app.status === 'ENROLLED') {
      throw new ConflictException('This admission is already enrolled');
    }

    const section = await db.classSection.findFirst({
      where: {
        id: input.classSectionId,
        academicYearId: app.academicYearId,
      },
      include: {
        _count: {
          select: { studentEnrollments: { where: { status: 'ENROLLED' } } },
        },
      },
    });
    if (!section) {
      throw new NotFoundException('Target class section not found');
    }
    if (section._count.studentEnrollments >= section.capacity) {
      throw new BadRequestException(
        `${section.gradeName} - ${section.sectionName} has reached its capacity of ${section.capacity}`,
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const studentCount = await tx.student.count({
        where: { schoolId: actor.schoolId },
      });
      const admissionNo =
        input.admissionNo ?? `ADM-${String(studentCount + 1).padStart(3, '0')}`;

      const maxRoll = await tx.studentEnrollment.aggregate({
        where: { schoolId: actor.schoolId, classSectionId: section.id },
        _max: { rollNumber: true },
      });
      const nextRollNumber = (maxRoll._max.rollNumber ?? 0) + 1;

      const student = await tx.student.create({
        data: {
          schoolId: actor.schoolId,
          admissionNo,
          fullName: app.applicantName,
          dateOfBirth: app.dateOfBirth,
          gender: app.gender,
          emergencyContacts: [
            {
              name: app.guardianName,
              relation: app.guardianRelation,
              phone: app.guardianPhone,
            },
          ],
          status: 'ACTIVE',
        },
      });

      const enrollment = await tx.studentEnrollment.create({
        data: {
          schoolId: actor.schoolId,
          studentId: student.id,
          academicYearId: app.academicYearId,
          classSectionId: section.id,
          rollNumber: nextRollNumber,
          status: 'ENROLLED',
        },
      });

      let parent = await tx.user.findFirst({
        where: {
          schoolId: actor.schoolId,
          phone: app.guardianPhone,
        },
      });
      if (!parent) {
        parent = await tx.user.create({
          data: {
            schoolId: actor.schoolId,
            role: 'PARENT',
            fullName: app.guardianName,
            phone: app.guardianPhone,
          },
        });
      }

      await tx.guardianship.upsert({
        where: {
          schoolId_parentUserId_studentId: {
            schoolId: actor.schoolId,
            parentUserId: parent.id,
            studentId: student.id,
          },
        },
        update: {
          status: 'VERIFIED',
          verifiedById: actor.userId,
          verifiedAt: new Date(),
        },
        create: {
          schoolId: actor.schoolId,
          parentUserId: parent.id,
          studentId: student.id,
          relation: app.guardianRelation,
          status: 'VERIFIED',
          verifiedById: actor.userId,
          verifiedAt: new Date(),
        },
      });

      await tx.admissionApplication.update({
        where: { id: app.id },
        data: {
          status: 'ENROLLED',
          targetClassSectionId: section.id,
          enrolledStudentId: student.id,
        },
      });

      return { student, enrollment, parentId: parent.id };
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ADMISSION_ENROLLED',
      entityType: 'Student',
      entityId: result.student.id,
      after: {
        admissionNo: result.student.admissionNo,
        classSectionId: section.id,
        rollNumber: result.enrollment.rollNumber,
        parentId: result.parentId,
      },
    });

    return result;
  }

  // --- Role-Scoped Student Directory & Profiles ---
  async listStudents(
    actor: AuthenticatedUser,
    filters: { classSectionId?: string },
  ): Promise<StudentRecordDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const where: Prisma.StudentWhereInput = {};

    if (actor.role === 'PARENT') {
      const links = await db.guardianship.findMany({
        where: { parentUserId: actor.userId, status: 'VERIFIED' },
        select: { studentId: true },
      });
      where.id = { in: links.map((l) => l.studentId) };
    } else if (actor.role === 'TEACHER') {
      const assignments = await db.teacherAssignment.findMany({
        where: { teacherUserId: actor.userId },
        select: { classSectionId: true },
      });
      const allowedSectionIds = assignments.map((a) => a.classSectionId);
      const targetSections = filters.classSectionId
        ? allowedSectionIds.filter((id) => id === filters.classSectionId)
        : allowedSectionIds;
      where.enrollments = {
        some: {
          classSectionId: { in: targetSections },
          status: 'ENROLLED',
        },
      };
    } else if (filters.classSectionId) {
      where.enrollments = {
        some: {
          classSectionId: filters.classSectionId,
          status: 'ENROLLED',
        },
      };
    }

    const students = await db.student.findMany({
      where,
      include: {
        enrollments: {
          include: {
            academicYear: { select: { id: true, name: true, isCurrent: true } },
            classSection: {
              select: { id: true, gradeName: true, sectionName: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { admissionNo: 'asc' },
    });

    return students.map((s) => this.formatStudentForRole(s, actor.role));
  }

  async getStudent(
    actor: AuthenticatedUser,
    studentId: string,
  ): Promise<StudentRecordDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const student = await db.student.findFirst({
      where: { id: studentId },
      include: {
        enrollments: {
          include: {
            academicYear: { select: { id: true, name: true, isCurrent: true } },
            classSection: {
              select: { id: true, gradeName: true, sectionName: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!student) {
      throw new NotFoundException('Student not found');
    }

    if (actor.role === 'TEACHER') {
      const assignments = await db.teacherAssignment.findMany({
        where: { teacherUserId: actor.userId },
        select: { classSectionId: true },
      });
      const assignedIds = new Set(assignments.map((a) => a.classSectionId));
      const inAssignedClass = student.enrollments.some((e) =>
        assignedIds.has(e.classSectionId),
      );
      if (!inAssignedClass) {
        throw new ForbiddenException(
          'Student is not in any of your assigned classes',
        );
      }
    }

    return this.formatStudentForRole(student, actor.role);
  }

  async updateStudentProfile(
    actor: AuthenticatedUser,
    studentId: string,
    input: UpdateStudentProfileInput,
  ): Promise<StudentRecordDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.student.findFirst({ where: { id: studentId } });
    if (!existing) {
      throw new NotFoundException('Student not found');
    }

    const updated = await this.prisma.student.update({
      where: { id: existing.id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.dateOfBirth !== undefined
          ? {
              dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
            }
          : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.bloodGroup !== undefined
          ? { bloodGroup: input.bloodGroup }
          : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.medicalFlags !== undefined
          ? { medicalFlags: input.medicalFlags }
          : {}),
        ...(input.emergencyContacts !== undefined
          ? {
              emergencyContacts:
                input.emergencyContacts as unknown as Prisma.InputJsonValue,
            }
          : {}),
        ...(input.authorizedPickups !== undefined
          ? {
              authorizedPickups:
                input.authorizedPickups as unknown as Prisma.InputJsonValue,
            }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: {
        enrollments: {
          include: {
            academicYear: { select: { id: true, name: true, isCurrent: true } },
            classSection: {
              select: { id: true, gradeName: true, sectionName: true },
            },
          },
        },
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'STUDENT_PROFILE_UPDATED',
      entityType: 'Student',
      entityId: existing.id,
      before: {
        fullName: existing.fullName,
        status: existing.status,
        medicalFlags: existing.medicalFlags,
      },
      after: {
        fullName: updated.fullName,
        status: updated.status,
        medicalFlags: updated.medicalFlags,
      },
    });

    return this.formatStudentForRole(updated, actor.role);
  }

  async enrollStudent(
    actor: AuthenticatedUser,
    studentId: string,
    input: EnrollStudentInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const [student, section] = await Promise.all([
      db.student.findFirst({ where: { id: studentId } }),
      db.classSection.findFirst({
        where: {
          id: input.classSectionId,
          academicYearId: input.academicYearId,
        },
        include: {
          _count: {
            select: { studentEnrollments: { where: { status: 'ENROLLED' } } },
          },
        },
      }),
    ]);

    if (!student) {
      throw new NotFoundException('Student not found');
    }
    if (!section) {
      throw new NotFoundException('Class section not found');
    }
    if (section._count.studentEnrollments >= section.capacity) {
      throw new BadRequestException(
        `${section.gradeName} - ${section.sectionName} has reached its capacity of ${section.capacity}`,
      );
    }

    const existingForYear = await db.studentEnrollment.findFirst({
      where: { studentId: student.id, academicYearId: input.academicYearId },
    });
    if (existingForYear) {
      throw new ConflictException(
        'Student is already enrolled for this academic year',
      );
    }

    const maxRoll = await this.prisma.studentEnrollment.aggregate({
      where: { schoolId: actor.schoolId, classSectionId: section.id },
      _max: { rollNumber: true },
    });
    const nextRollNumber = (maxRoll._max.rollNumber ?? 0) + 1;

    const created = await db.studentEnrollment.create({
      data: {
        schoolId: actor.schoolId,
        studentId: student.id,
        academicYearId: input.academicYearId,
        classSectionId: section.id,
        rollNumber: nextRollNumber,
        status: 'ENROLLED',
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'STUDENT_ENROLLED',
      entityType: 'StudentEnrollment',
      entityId: created.id,
      after: {
        studentId: student.id,
        classSectionId: section.id,
        rollNumber: nextRollNumber,
      },
    });

    return created;
  }

  // --- Dry-Run Validated CSV Bulk Import ---
  async importStudentsCsv(
    actor: AuthenticatedUser,
    csvBuffer: Buffer,
    dryRun: boolean,
  ): Promise<CsvImportResult> {
    let rawRows: Record<string, string>[];
    try {
      rawRows = parse(csvBuffer.toString('utf8'), {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, string>[];
    } catch (err) {
      throw new BadRequestException(
        `Invalid CSV format: ${err instanceof Error ? err.message : 'parse error'}`,
      );
    }

    const db = this.prisma.forSchool(actor.schoolId);
    const currentYear = await db.academicYear.findFirst({
      where: { isCurrent: true },
    });
    if (!currentYear) {
      throw new BadRequestException(
        'No active Academic Year configured. Set a current Academic Year before importing.',
      );
    }

    const sections = await db.classSection.findMany({
      where: { academicYearId: currentYear.id },
      include: {
        _count: {
          select: { studentEnrollments: { where: { status: 'ENROLLED' } } },
        },
      },
    });
    const sectionByKey = new Map(
      sections.map((s) => [
        `${s.gradeName.toLowerCase()}::${s.sectionName.toLowerCase()}`,
        s,
      ]),
    );
    const sectionPendingCount = new Map<string, number>();

    const existingStudents = await db.student.findMany({
      select: { admissionNo: true },
    });
    const existingAdmNos = new Set(
      existingStudents.map((s) => s.admissionNo.toUpperCase()),
    );
    const seenInCsv = new Set<string>();

    const errors: CsvImportError[] = [];
    const validRows: Array<{
      admissionNo: string;
      fullName: string;
      classSectionId: string;
      guardianName: string;
      guardianPhone: string;
      guardianRelation: string;
      gender?: string;
      medicalFlags?: string;
    }> = [];

    rawRows.forEach((raw, idx) => {
      const rowNum = idx + 2; // 1-indexed + header row
      const parsed = CsvStudentRowSchema.safeParse(raw);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          errors.push({
            row: rowNum,
            field: issue.path.join('.') || 'row',
            message: issue.message,
          });
        }
        return;
      }

      const row = parsed.data;
      const admKey = row.admissionNo.toUpperCase();
      if (existingAdmNos.has(admKey)) {
        errors.push({
          row: rowNum,
          field: 'admissionNo',
          message: `Admission number "${row.admissionNo}" already exists`,
        });
        return;
      }
      if (seenInCsv.has(admKey)) {
        errors.push({
          row: rowNum,
          field: 'admissionNo',
          message: `Duplicate admission number "${row.admissionNo}" in CSV`,
        });
        return;
      }

      const secKey = `${row.gradeName.toLowerCase()}::${row.sectionName.toLowerCase()}`;
      const section = sectionByKey.get(secKey);
      if (!section) {
        errors.push({
          row: rowNum,
          field: 'gradeName/sectionName',
          message: `Class "${row.gradeName} - ${row.sectionName}" does not exist in ${currentYear.name}`,
        });
        return;
      }

      const pending = sectionPendingCount.get(section.id) ?? 0;
      if (section._count.studentEnrollments + pending + 1 > section.capacity) {
        errors.push({
          row: rowNum,
          field: 'sectionName',
          message: `Exceeds capacity (${section.capacity}) for ${section.gradeName} - ${section.sectionName}`,
        });
        return;
      }

      seenInCsv.add(admKey);
      sectionPendingCount.set(section.id, pending + 1);
      validRows.push({
        admissionNo: row.admissionNo,
        fullName: row.fullName,
        classSectionId: section.id,
        guardianName: row.guardianName,
        guardianPhone: row.guardianPhone,
        guardianRelation: row.guardianRelation,
        gender: row.gender,
        medicalFlags: row.medicalFlags,
      });
    });

    if (dryRun || errors.length > 0) {
      return {
        dryRun,
        totalRows: rawRows.length,
        validCount: validRows.length,
        errorCount: errors.length,
        importedCount: 0,
        errors,
      };
    }

    await this.prisma.$transaction(async (tx) => {
      const rollCounters = new Map<string, number>();

      for (const row of validRows) {
        let nextRoll = rollCounters.get(row.classSectionId);
        if (nextRoll === undefined) {
          const maxRoll = await tx.studentEnrollment.aggregate({
            where: {
              schoolId: actor.schoolId,
              classSectionId: row.classSectionId,
            },
            _max: { rollNumber: true },
          });
          nextRoll = (maxRoll._max.rollNumber ?? 0) + 1;
        } else {
          nextRoll += 1;
        }
        rollCounters.set(row.classSectionId, nextRoll);

        const student = await tx.student.create({
          data: {
            schoolId: actor.schoolId,
            admissionNo: row.admissionNo,
            fullName: row.fullName,
            gender: row.gender ?? null,
            medicalFlags: row.medicalFlags ?? null,
            status: 'ACTIVE',
          },
        });

        await tx.studentEnrollment.create({
          data: {
            schoolId: actor.schoolId,
            studentId: student.id,
            academicYearId: currentYear.id,
            classSectionId: row.classSectionId,
            rollNumber: nextRoll,
            status: 'ENROLLED',
          },
        });

        let parent = await tx.user.findFirst({
          where: { schoolId: actor.schoolId, phone: row.guardianPhone },
        });
        if (!parent) {
          parent = await tx.user.create({
            data: {
              schoolId: actor.schoolId,
              role: 'PARENT',
              fullName: row.guardianName,
              phone: row.guardianPhone,
            },
          });
        }

        await tx.guardianship.upsert({
          where: {
            schoolId_parentUserId_studentId: {
              schoolId: actor.schoolId,
              parentUserId: parent.id,
              studentId: student.id,
            },
          },
          update: {
            status: 'VERIFIED',
            verifiedById: actor.userId,
            verifiedAt: new Date(),
          },
          create: {
            schoolId: actor.schoolId,
            parentUserId: parent.id,
            studentId: student.id,
            relation: row.guardianRelation,
            status: 'VERIFIED',
            verifiedById: actor.userId,
            verifiedAt: new Date(),
          },
        });
      }
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SIS_CSV_IMPORT_COMMITTED',
      entityType: 'Student',
      after: { importedCount: validRows.length, academicYear: currentYear.name },
    });

    return {
      dryRun: false,
      totalRows: rawRows.length,
      validCount: validRows.length,
      errorCount: 0,
      importedCount: validRows.length,
      errors: [],
    };
  }

  // --- Private Signed-URL Student Documents ---
  async uploadDocument(
    actor: AuthenticatedUser,
    studentId: string,
    file: Express.Multer.File,
    meta: { title?: string; category?: string },
  ): Promise<StudentDocumentDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const student = await db.student.findFirst({ where: { id: studentId } });
    if (!student) {
      throw new NotFoundException('Student not found');
    }

    const storageKey = await this.storage.putObject({
      schoolId: actor.schoolId,
      originalName: file.originalname,
      buffer: file.buffer,
    });

    const created = await db.studentDocument.create({
      data: {
        schoolId: actor.schoolId,
        studentId: student.id,
        title: meta.title?.trim() || file.originalname,
        category: meta.category?.trim() || 'GENERAL',
        storageKey,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        uploadedById: actor.userId,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'STUDENT_DOCUMENT_UPLOADED',
      entityType: 'StudentDocument',
      entityId: created.id,
      after: {
        studentId: student.id,
        title: created.title,
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
      },
    });

    return {
      id: created.id,
      studentId: created.studentId,
      title: created.title,
      category: created.category,
      mimeType: created.mimeType,
      sizeBytes: created.sizeBytes,
      createdAt: created.createdAt.toISOString(),
      signedDownloadUrl: this.storage.createSignedDownloadUrl(created.id, 300),
    };
  }

  async listDocuments(
    schoolId: string,
    studentId: string,
  ): Promise<StudentDocumentDto[]> {
    const docs = await this.prisma
      .forSchool(schoolId)
      .studentDocument.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
      });

    return docs.map((doc) => ({
      id: doc.id,
      studentId: doc.studentId,
      title: doc.title,
      category: doc.category,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      createdAt: doc.createdAt.toISOString(),
      signedDownloadUrl: this.storage.createSignedDownloadUrl(doc.id, 300),
    }));
  }

  async downloadSignedDocument(documentId: string, exp: string, sig: string) {
    if (!this.storage.verifySignedDownload(documentId, exp, sig)) {
      throw new ForbiddenException('Signed document link is invalid or expired');
    }

    const doc = await this.prisma.studentDocument.findUnique({
      where: { id: documentId },
    });
    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    const buffer = await this.storage.readObject(doc.storageKey);
    return {
      buffer,
      mimeType: doc.mimeType,
      title: doc.title,
    };
  }
}
