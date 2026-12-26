import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import argon2 from 'argon2';
import type {
  CreateAcademicYearInput,
  CreateCalendarEventInput,
  CreateClassSectionInput,
  CreateStaffInput,
  CreateSubjectInput,
  CreateTeacherAssignmentInput,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class SchoolSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // --- Academic Years ---
  async listAcademicYears(schoolId: string) {
    const years = await this.prisma.forSchool(schoolId).academicYear.findMany({
      orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
    });
    return years.map((y) => ({
      id: y.id,
      name: y.name,
      startDate: y.startDate.toISOString().slice(0, 10),
      endDate: y.endDate.toISOString().slice(0, 10),
      isCurrent: y.isCurrent,
    }));
  }

  async createAcademicYear(
    actor: AuthenticatedUser,
    input: CreateAcademicYearInput,
  ) {
    if (input.endDate <= input.startDate) {
      throw new BadRequestException('endDate must be after startDate');
    }

    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.academicYear.findFirst({
      where: { name: input.name },
    });
    if (existing) {
      throw new ConflictException(`Academic year "${input.name}" already exists`);
    }

    if (input.isCurrent) {
      await db.academicYear.updateMany({
        where: { isCurrent: true },
        data: { isCurrent: false },
      });
    }

    const created = await db.academicYear.create({
      data: {
        schoolId: actor.schoolId,
        name: input.name,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        isCurrent: input.isCurrent ?? false,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ACADEMIC_YEAR_CREATED',
      entityType: 'AcademicYear',
      entityId: created.id,
      after: { name: created.name, isCurrent: created.isCurrent },
    });

    return {
      id: created.id,
      name: created.name,
      startDate: created.startDate.toISOString().slice(0, 10),
      endDate: created.endDate.toISOString().slice(0, 10),
      isCurrent: created.isCurrent,
    };
  }

  async setCurrentAcademicYear(actor: AuthenticatedUser, yearId: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const target = await db.academicYear.findFirst({ where: { id: yearId } });
    if (!target) {
      throw new NotFoundException('Academic year not found');
    }

    await db.academicYear.updateMany({
      where: { isCurrent: true },
      data: { isCurrent: false },
    });

    const updated = await this.prisma.academicYear.update({
      where: { id: target.id },
      data: { isCurrent: true },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ACADEMIC_YEAR_SET_CURRENT',
      entityType: 'AcademicYear',
      entityId: updated.id,
      after: { name: updated.name },
    });

    return {
      id: updated.id,
      name: updated.name,
      startDate: updated.startDate.toISOString().slice(0, 10),
      endDate: updated.endDate.toISOString().slice(0, 10),
      isCurrent: updated.isCurrent,
    };
  }

  // --- Calendar & Holiday Engine ---
  async listCalendarEvents(schoolId: string, academicYearId?: string) {
    const events = await this.prisma
      .forSchool(schoolId)
      .schoolCalendarEvent.findMany({
        where: academicYearId ? { academicYearId } : {},
        orderBy: { date: 'asc' },
      });
    return events.map((e) => ({
      id: e.id,
      academicYearId: e.academicYearId,
      date: e.date.toISOString().slice(0, 10),
      title: e.title,
      type: e.type,
      isNonWorkingDay: e.isNonWorkingDay,
    }));
  }

  async createCalendarEvent(
    actor: AuthenticatedUser,
    input: CreateCalendarEventInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const year = await db.academicYear.findFirst({
      where: { id: input.academicYearId },
    });
    if (!year) {
      throw new NotFoundException('Academic year not found');
    }

    const eventDate = new Date(input.date);
    const duplicate = await db.schoolCalendarEvent.findFirst({
      where: { academicYearId: input.academicYearId, date: eventDate },
    });
    if (duplicate) {
      throw new ConflictException(
        `A calendar event already exists on ${input.date}`,
      );
    }

    const created = await db.schoolCalendarEvent.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        date: eventDate,
        title: input.title,
        type: input.type,
        isNonWorkingDay: input.isNonWorkingDay ?? input.type === 'HOLIDAY',
      },
    });

    return {
      id: created.id,
      academicYearId: created.academicYearId,
      date: created.date.toISOString().slice(0, 10),
      title: created.title,
      type: created.type,
      isNonWorkingDay: created.isNonWorkingDay,
    };
  }

  async deleteCalendarEvent(actor: AuthenticatedUser, id: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.schoolCalendarEvent.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Calendar event not found');
    }
    await this.prisma.schoolCalendarEvent.delete({ where: { id: existing.id } });
    return { deleted: true };
  }

  // --- Classes & Sections ---
  async listClasses(schoolId: string, academicYearId?: string) {
    const classes = await this.prisma.forSchool(schoolId).classSection.findMany({
      where: academicYearId ? { academicYearId } : {},
      include: {
        _count: {
          select: {
            studentEnrollments: { where: { status: 'ENROLLED' } },
          },
        },
      },
      orderBy: [{ gradeName: 'asc' }, { sectionName: 'asc' }],
    });

    return classes.map((c) => ({
      id: c.id,
      academicYearId: c.academicYearId,
      gradeName: c.gradeName,
      sectionName: c.sectionName,
      capacity: c.capacity,
      roomNumber: c.roomNumber,
      enrolledCount: c._count.studentEnrollments,
    }));
  }

  async createClassSection(
    actor: AuthenticatedUser,
    input: CreateClassSectionInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const year = await db.academicYear.findFirst({
      where: { id: input.academicYearId },
    });
    if (!year) {
      throw new NotFoundException('Academic year not found');
    }

    const dup = await db.classSection.findFirst({
      where: {
        academicYearId: input.academicYearId,
        gradeName: input.gradeName,
        sectionName: input.sectionName,
      },
    });
    if (dup) {
      throw new ConflictException(
        `${input.gradeName} - ${input.sectionName} already exists for this academic year`,
      );
    }

    const created = await db.classSection.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        gradeName: input.gradeName,
        sectionName: input.sectionName,
        capacity: input.capacity,
        roomNumber: input.roomNumber ?? null,
      },
    });

    return {
      id: created.id,
      academicYearId: created.academicYearId,
      gradeName: created.gradeName,
      sectionName: created.sectionName,
      capacity: created.capacity,
      roomNumber: created.roomNumber,
      enrolledCount: 0,
    };
  }

  // --- Subjects ---
  async listSubjects(schoolId: string) {
    return this.prisma.forSchool(schoolId).subject.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        isElective: true,
        isCoScholastic: true,
      },
    });
  }

  async createSubject(actor: AuthenticatedUser, input: CreateSubjectInput) {
    const db = this.prisma.forSchool(actor.schoolId);
    const dup = await db.subject.findFirst({ where: { code: input.code } });
    if (dup) {
      throw new ConflictException(`Subject code "${input.code}" already exists`);
    }

    return db.subject.create({
      data: {
        schoolId: actor.schoolId,
        code: input.code,
        name: input.name,
        isElective: input.isElective ?? false,
        isCoScholastic: input.isCoScholastic ?? false,
      },
      select: {
        id: true,
        code: true,
        name: true,
        isElective: true,
        isCoScholastic: true,
      },
    });
  }

  // --- Staff Directory ---
  async listStaff(schoolId: string) {
    return this.prisma.forSchool(schoolId).staffProfile.findMany({
      include: {
        user: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
      orderBy: { employeeCode: 'asc' },
    });
  }

  async createStaff(actor: AuthenticatedUser, input: CreateStaffInput) {
    const db = this.prisma.forSchool(actor.schoolId);
    const emailLower = input.email.toLowerCase();

    const [emailDup, codeDup] = await Promise.all([
      db.user.findFirst({ where: { email: emailLower } }),
      db.staffProfile.findFirst({ where: { employeeCode: input.employeeCode } }),
    ]);

    if (emailDup) {
      throw new ConflictException('A user with this email already exists');
    }
    if (codeDup) {
      throw new ConflictException('Employee code already exists in this school');
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });

    const profile = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          schoolId: actor.schoolId,
          role: input.role,
          fullName: input.fullName,
          email: emailLower,
          phone: input.phone ?? null,
          passwordHash,
        },
      });

      return tx.staffProfile.create({
        data: {
          schoolId: actor.schoolId,
          userId: user.id,
          employeeCode: input.employeeCode,
          designation: input.designation,
          qualification: input.qualification ?? null,
          phone: input.phone ?? null,
        },
        include: {
          user: {
            select: { id: true, fullName: true, email: true, role: true },
          },
        },
      });
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'STAFF_CREATED',
      entityType: 'StaffProfile',
      entityId: profile.id,
      after: {
        employeeCode: profile.employeeCode,
        role: input.role,
        email: emailLower,
      },
    });

    return profile;
  }

  // --- Teacher Assignments (Class Teacher vs Subject Teacher) ---
  async listTeacherAssignments(
    actor: AuthenticatedUser,
    academicYearId?: string,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    return db.teacherAssignment.findMany({
      where: {
        ...(academicYearId ? { academicYearId } : {}),
        ...(actor.role === 'TEACHER' ? { teacherUserId: actor.userId } : {}),
      },
      include: {
        teacher: { select: { id: true, fullName: true, email: true } },
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTeacherAssignment(
    actor: AuthenticatedUser,
    input: CreateTeacherAssignmentInput,
  ) {
    if (input.assignmentRole === 'SUBJECT_TEACHER' && !input.subjectId) {
      throw new BadRequestException(
        'subjectId is required for SUBJECT_TEACHER assignments',
      );
    }

    const db = this.prisma.forSchool(actor.schoolId);
    const [teacher, section] = await Promise.all([
      db.user.findFirst({ where: { id: input.teacherUserId, role: 'TEACHER' } }),
      db.classSection.findFirst({
        where: {
          id: input.classSectionId,
          academicYearId: input.academicYearId,
        },
      }),
    ]);

    if (!teacher) {
      throw new NotFoundException('Teacher user not found');
    }
    if (!section) {
      throw new NotFoundException('Class section not found for academic year');
    }

    if (input.assignmentRole === 'CLASS_TEACHER') {
      const existingHomeroom = await db.teacherAssignment.findFirst({
        where: {
          academicYearId: input.academicYearId,
          classSectionId: input.classSectionId,
          assignmentRole: 'CLASS_TEACHER',
        },
      });
      if (existingHomeroom) {
        throw new ConflictException(
          'This class section already has an assigned Class Teacher',
        );
      }
    }

    if (input.subjectId) {
      const subj = await db.subject.findFirst({
        where: { id: input.subjectId },
      });
      if (!subj) {
        throw new NotFoundException('Subject not found');
      }
    }

    const created = await db.teacherAssignment.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        teacherUserId: input.teacherUserId,
        classSectionId: input.classSectionId,
        assignmentRole: input.assignmentRole,
        subjectId:
          input.assignmentRole === 'SUBJECT_TEACHER'
            ? (input.subjectId ?? null)
            : null,
      },
      include: {
        teacher: { select: { id: true, fullName: true, email: true } },
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TEACHER_ASSIGNMENT_CREATED',
      entityType: 'TeacherAssignment',
      entityId: created.id,
      after: {
        teacherUserId: input.teacherUserId,
        classSectionId: input.classSectionId,
        assignmentRole: input.assignmentRole,
        subjectId: created.subjectId,
      },
    });

    return created;
  }

  async deleteTeacherAssignment(actor: AuthenticatedUser, id: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.teacherAssignment.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Teacher assignment not found');
    }

    await this.prisma.teacherAssignment.delete({ where: { id: existing.id } });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TEACHER_ASSIGNMENT_DELETED',
      entityType: 'TeacherAssignment',
      entityId: existing.id,
      before: {
        teacherUserId: existing.teacherUserId,
        classSectionId: existing.classSectionId,
        assignmentRole: existing.assignmentRole,
      },
    });

    return { deleted: true };
  }
}
