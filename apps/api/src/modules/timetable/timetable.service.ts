import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateSubstitutionInput,
  CreateTimetableSlotInput,
  DayOfWeek,
  TimetableClashDetail,
  TimetableSlotDto,
  TimetableSubstitutionDto,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const DAY_ORDER: Record<DayOfWeek, number> = {
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

type SlotWithRelations = Prisma.TimetableSlotGetPayload<{
  include: {
    classSection: { select: { id: true; gradeName: true; sectionName: true } };
    subject: { select: { id: true; code: true; name: true } };
    teacher: { select: { id: true; fullName: true; email: true } };
  };
}>;

@Injectable()
export class TimetableService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService?: NotificationsService,
  ) {}

  private mapSlot(slot: SlotWithRelations): TimetableSlotDto {
    return {
      id: slot.id,
      academicYearId: slot.academicYearId,
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      roomNumber: slot.roomNumber,
      classSection: slot.classSection,
      subject: slot.subject,
      teacher: slot.teacher,
    };
  }

  private sortSlots(slots: TimetableSlotDto[]): TimetableSlotDto[] {
    return [...slots].sort((a, b) => {
      const dayDiff = DAY_ORDER[a.dayOfWeek] - DAY_ORDER[b.dayOfWeek];
      if (dayDiff !== 0) return dayDiff;
      return a.startTime.localeCompare(b.startTime);
    });
  }

  /**
   * Creates a timetable slot after enforcing 3-way server-side clash detection:
   * 1. CLASS_OVERLAP (same classSectionId)
   * 2. TEACHER_CLASH (same teacherUserId)
   * 3. ROOM_CLASH (same roomNumber, case-insensitive)
   */
  async createSlot(
    actor: AuthenticatedUser,
    input: CreateTimetableSlotInput,
  ): Promise<TimetableSlotDto> {
    if (input.startTime >= input.endTime) {
      throw new BadRequestException('endTime must be strictly after startTime');
    }

    const db = this.prisma.forSchool(actor.schoolId);
    const [section, subject, teacher] = await Promise.all([
      db.classSection.findFirst({
        where: {
          id: input.classSectionId,
          academicYearId: input.academicYearId,
        },
      }),
      db.subject.findFirst({ where: { id: input.subjectId } }),
      db.user.findFirst({
        where: { id: input.teacherUserId, role: 'TEACHER', isActive: true },
      }),
    ]);

    if (!section) {
      throw new NotFoundException('Class section not found for academic year');
    }
    if (!subject) {
      throw new NotFoundException('Subject not found');
    }
    if (!teacher) {
      throw new NotFoundException('Active teacher not found');
    }

    // Fetch all overlapping slots on the same academicYear + dayOfWeek
    const sameDaySlots = await db.timetableSlot.findMany({
      where: {
        academicYearId: input.academicYearId,
        dayOfWeek: input.dayOfWeek,
        startTime: { lt: input.endTime },
        endTime: { gt: input.startTime },
      },
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true, email: true } },
      },
    });

    const normalizedRoom = input.roomNumber?.trim().toLowerCase() || null;
    const conflicts: TimetableClashDetail[] = [];

    for (const existing of sameDaySlots) {
      const timeRange = `${existing.startTime}–${existing.endTime}`;
      const existingClass = `${existing.classSection.gradeName} - ${existing.classSection.sectionName}`;

      if (existing.classSectionId === input.classSectionId) {
        conflicts.push({
          type: 'CLASS_OVERLAP',
          conflictingSlotId: existing.id,
          detail: `${existingClass} already has ${existing.subject.name} scheduled from ${timeRange}`,
        });
      }

      if (existing.teacherUserId === input.teacherUserId) {
        conflicts.push({
          type: 'TEACHER_CLASH',
          conflictingSlotId: existing.id,
          detail: `${existing.teacher.fullName} is already teaching ${existingClass} (${existing.subject.name}) from ${timeRange}`,
        });
      }

      const existingRoom = existing.roomNumber?.trim().toLowerCase() || null;
      if (normalizedRoom && existingRoom && normalizedRoom === existingRoom) {
        conflicts.push({
          type: 'ROOM_CLASH',
          conflictingSlotId: existing.id,
          detail: `Room "${existing.roomNumber}" is already booked by ${existingClass} from ${timeRange}`,
        });
      }
    }

    if (conflicts.length > 0) {
      throw new ConflictException({
        message: conflicts.map((c) => c.detail).join('; '),
        conflicts,
      });
    }

    const created = await db.timetableSlot.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        classSectionId: input.classSectionId,
        subjectId: input.subjectId,
        teacherUserId: input.teacherUserId,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime,
        endTime: input.endTime,
        roomNumber: input.roomNumber?.trim() || null,
      },
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true, email: true } },
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TIMETABLE_SLOT_CREATED',
      entityType: 'TimetableSlot',
      entityId: created.id,
      after: {
        classSectionId: created.classSectionId,
        teacherUserId: created.teacherUserId,
        dayOfWeek: created.dayOfWeek,
        startTime: created.startTime,
        endTime: created.endTime,
        roomNumber: created.roomNumber,
      },
    });

    return this.mapSlot(created);
  }

  async deleteSlot(actor: AuthenticatedUser, id: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.timetableSlot.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Timetable slot not found');
    }

    await this.prisma.timetableSlot.delete({ where: { id: existing.id } });
    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TIMETABLE_SLOT_DELETED',
      entityType: 'TimetableSlot',
      entityId: existing.id,
      before: {
        classSectionId: existing.classSectionId,
        dayOfWeek: existing.dayOfWeek,
        startTime: existing.startTime,
        endTime: existing.endTime,
      },
    });

    return { deleted: true };
  }

  async listSlots(
    schoolId: string,
    filters: { classSectionId?: string; teacherUserId?: string },
  ): Promise<TimetableSlotDto[]> {
    const slots = await this.prisma.forSchool(schoolId).timetableSlot.findMany({
      where: {
        ...(filters.classSectionId
          ? { classSectionId: filters.classSectionId }
          : {}),
        ...(filters.teacherUserId
          ? { teacherUserId: filters.teacherUserId }
          : {}),
      },
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true, email: true } },
      },
    });

    return this.sortSlots(slots.map((s) => this.mapSlot(s)));
  }

  async getStudentTimetable(
    schoolId: string,
    studentId: string,
  ): Promise<TimetableSlotDto[]> {
    const db = this.prisma.forSchool(schoolId);
    const enrollment = await db.studentEnrollment.findFirst({
      where: { studentId, status: 'ENROLLED' },
      orderBy: { createdAt: 'desc' },
    });
    if (!enrollment) {
      return [];
    }
    return this.listSlots(schoolId, {
      classSectionId: enrollment.classSectionId,
    });
  }

  // --- Phase 10: Timetable Teacher Substitutions (FR-TT-02) ---
  async createSubstitution(
    actor: AuthenticatedUser,
    input: CreateSubstitutionInput,
  ): Promise<TimetableSubstitutionDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const slot = await db.timetableSlot.findFirst({
      where: { id: input.timetableSlotId },
      include: {
        classSection: { select: { gradeName: true, sectionName: true } },
        subject: { select: { name: true } },
        teacher: { select: { id: true, fullName: true } },
      },
    });
    if (!slot) {
      throw new NotFoundException('Timetable slot not found');
    }

    const subTeacher = await db.user.findFirst({
      where: {
        id: input.substituteTeacherId,
        role: 'TEACHER',
        isActive: true,
      },
      select: { id: true, fullName: true, phone: true, email: true },
    });
    if (!subTeacher) {
      throw new NotFoundException('Substitute teacher not found');
    }
    if (subTeacher.id === slot.teacherUserId) {
      throw new BadRequestException(
        'Substitute teacher must differ from the regular teacher',
      );
    }

    // 1. Check if substitute teacher already has a regular class overlapping this weekday & time
    const regularClashes = await db.timetableSlot.findMany({
      where: {
        academicYearId: slot.academicYearId,
        teacherUserId: subTeacher.id,
        dayOfWeek: slot.dayOfWeek,
        startTime: { lt: slot.endTime },
        endTime: { gt: slot.startTime },
      },
    });
    if (regularClashes.length > 0) {
      throw new ConflictException(
        `Substitute teacher ${subTeacher.fullName} already has a regular class during ${slot.startTime}–${slot.endTime}`,
      );
    }

    // 2. Check if substitute teacher already has another substitution overlapping on that exact date
    const targetDate = new Date(`${input.date}T00:00:00.000Z`);
    const existingSubs = await db.timetableSubstitution.findMany({
      where: {
        date: targetDate,
        substituteTeacherId: subTeacher.id,
      },
      include: {
        timetableSlot: { select: { startTime: true, endTime: true } },
      },
    });
    const subOverlap = existingSubs.some(
      (s) =>
        s.timetableSlot.startTime < slot.endTime &&
        s.timetableSlot.endTime > slot.startTime,
    );
    if (subOverlap) {
      throw new ConflictException(
        `Substitute teacher ${subTeacher.fullName} is already covering another class on ${input.date} during ${slot.startTime}–${slot.endTime}`,
      );
    }

    const created = await db.timetableSubstitution.create({
      data: {
        schoolId: actor.schoolId,
        timetableSlotId: slot.id,
        date: targetDate,
        substituteTeacherId: subTeacher.id,
        reason: input.reason ?? null,
        assignedByUserId: actor.userId,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TIMETABLE_SUBSTITUTION_ASSIGNED',
      entityType: 'TimetableSubstitution',
      entityId: created.id,
      after: {
        date: input.date,
        slotId: slot.id,
        substituteTeacherId: subTeacher.id,
      },
    });

    if (this.notificationsService) {
      await this.notificationsService.queueNoticeBroadcast({
        schoolId: actor.schoolId,
        noticeId: created.id,
        title: `Substitution Assigned (${input.date})`,
        body: `You are assigned to cover ${slot.classSection.gradeName}-${slot.classSection.sectionName} (${slot.subject.name}) from ${slot.startTime} to ${slot.endTime}.`,
        priority: 'HIGH',
        recipients: [
          {
            id: subTeacher.id,
            phone: subTeacher.phone,
            email: subTeacher.email,
          },
        ],
      });
    }

    return {
      id: created.id,
      timetableSlotId: slot.id,
      date: input.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      className: `${slot.classSection.gradeName} - ${slot.classSection.sectionName}`,
      subjectName: slot.subject.name,
      originalTeacherName: slot.teacher.fullName,
      substituteTeacherId: subTeacher.id,
      substituteTeacherName: subTeacher.fullName,
      reason: created.reason,
    };
  }

  async listSubstitutions(
    actor: AuthenticatedUser,
    date?: string,
  ): Promise<TimetableSubstitutionDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const where: Prisma.TimetableSubstitutionWhereInput = {
      ...(date ? { date: new Date(`${date}T00:00:00.000Z`) } : {}),
      ...(actor.role === 'TEACHER'
        ? {
            OR: [
              { substituteTeacherId: actor.userId },
              { timetableSlot: { teacherUserId: actor.userId } },
            ],
          }
        : {}),
    };

    const subs = await db.timetableSubstitution.findMany({
      where,
      include: {
        substituteTeacher: { select: { id: true, fullName: true } },
        timetableSlot: {
          include: {
            classSection: { select: { gradeName: true, sectionName: true } },
            subject: { select: { name: true } },
            teacher: { select: { fullName: true } },
          },
        },
      },
      orderBy: [{ date: 'desc' }],
      take: 100,
    });

    return subs.map((s) => ({
      id: s.id,
      timetableSlotId: s.timetableSlotId,
      date: s.date.toISOString().slice(0, 10),
      startTime: s.timetableSlot.startTime,
      endTime: s.timetableSlot.endTime,
      className: `${s.timetableSlot.classSection.gradeName} - ${s.timetableSlot.classSection.sectionName}`,
      subjectName: s.timetableSlot.subject.name,
      originalTeacherName: s.timetableSlot.teacher.fullName,
      substituteTeacherId: s.substituteTeacher.id,
      substituteTeacherName: s.substituteTeacher.fullName,
      reason: s.reason,
    }));
  }

  async deleteSubstitution(
    actor: AuthenticatedUser,
    id: string,
  ): Promise<{ deleted: true }> {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.timetableSubstitution.findFirst({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Substitution not found');
    }
    await db.timetableSubstitution.delete({ where: { id } });
    return { deleted: true };
  }
}
