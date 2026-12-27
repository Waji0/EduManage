import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateTimetableSlotInput,
  DayOfWeek,
  TimetableClashDetail,
  TimetableSlotDto,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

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
}
