import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BookPtmSlotInput,
  CreatePtmEventInput,
  PtmEventDto,
  PtmSlotDto,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((v) => Number.parseInt(v, 10));
  return (h ?? 0) * 60 + (m ?? 0);
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

@Injectable()
export class PtmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createEvent(
    actor: AuthenticatedUser,
    input: CreatePtmEventInput,
  ): Promise<PtmEventDto> {
    const db = this.prisma.forSchool(actor.schoolId);

    const startMin = toMinutes(input.startTime);
    const endMin = toMinutes(input.endTime);
    const intervals: Array<{ startTime: string; endTime: string }> = [];
    for (
      let t = startMin;
      t + input.slotDurationMin <= endMin;
      t += input.slotDurationMin
    ) {
      intervals.push({
        startTime: fromMinutes(t),
        endTime: fromMinutes(t + input.slotDurationMin),
      });
    }
    if (intervals.length === 0) {
      throw new BadRequestException(
        'Time range is shorter than slotDurationMin',
      );
    }

    let teacherIds = input.teacherUserIds;
    if (!teacherIds || teacherIds.length === 0) {
      const teachers = await db.user.findMany({
        where: { role: 'TEACHER', isActive: true },
        select: { id: true },
      });
      teacherIds = teachers.map((t) => t.id);
    }

    const event = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ptmEvent.create({
        data: {
          schoolId: actor.schoolId,
          academicYearId: input.academicYearId,
          title: input.title,
          date: new Date(`${input.date}T00:00:00.000Z`),
          startTime: input.startTime,
          endTime: input.endTime,
          slotDurationMin: input.slotDurationMin,
          isActive: true,
        },
      });

      if (teacherIds.length > 0) {
        await tx.ptmSlot.createMany({
          data: teacherIds.flatMap((teacherUserId) =>
            intervals.map((iv) => ({
              schoolId: actor.schoolId,
              ptmEventId: created.id,
              teacherUserId,
              startTime: iv.startTime,
              endTime: iv.endTime,
              status: 'OPEN' as const,
            })),
          ),
        });
      }

      return created;
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PTM_EVENT_CREATED',
      entityType: 'PtmEvent',
      entityId: event.id,
      after: {
        title: event.title,
        date: input.date,
        totalSlots: teacherIds.length * intervals.length,
      },
    });

    return {
      id: event.id,
      academicYearId: event.academicYearId,
      title: event.title,
      date: event.date.toISOString().slice(0, 10),
      startTime: event.startTime,
      endTime: event.endTime,
      slotDurationMin: event.slotDurationMin,
      isActive: event.isActive,
      totalSlots: teacherIds.length * intervals.length,
      bookedSlots: 0,
    };
  }

  async listEvents(schoolId: string): Promise<PtmEventDto[]> {
    const events = await this.prisma.forSchool(schoolId).ptmEvent.findMany({
      include: {
        slots: { select: { status: true } },
      },
      orderBy: { date: 'desc' },
      take: 50,
    });

    return events.map((e) => ({
      id: e.id,
      academicYearId: e.academicYearId,
      title: e.title,
      date: e.date.toISOString().slice(0, 10),
      startTime: e.startTime,
      endTime: e.endTime,
      slotDurationMin: e.slotDurationMin,
      isActive: e.isActive,
      totalSlots: e.slots.length,
      bookedSlots: e.slots.filter((s) => s.status === 'BOOKED').length,
    }));
  }

  async listSlots(
    actor: AuthenticatedUser,
    eventId: string,
  ): Promise<PtmSlotDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const where: { ptmEventId: string; teacherUserId?: string } = {
      ptmEventId: eventId,
    };
    if (actor.role === 'TEACHER') {
      where.teacherUserId = actor.userId;
    }

    const slots = await db.ptmSlot.findMany({
      where,
      include: {
        teacher: { select: { fullName: true } },
        student: { select: { fullName: true } },
        parent: { select: { fullName: true } },
      },
      orderBy: [{ startTime: 'asc' }],
    });

    return slots.map((s) => {
      const isOwnBooking =
        actor.role !== 'PARENT' || s.bookedByParentId === actor.userId;
      return {
        id: s.id,
        ptmEventId: s.ptmEventId,
        teacherUserId: s.teacherUserId,
        teacherName: s.teacher.fullName,
        startTime: s.startTime,
        endTime: s.endTime,
        status: s.status,
        studentId: isOwnBooking ? s.studentId : null,
        studentName: isOwnBooking ? (s.student?.fullName ?? null) : null,
        bookedByParentId: isOwnBooking ? s.bookedByParentId : null,
        parentName: isOwnBooking ? (s.parent?.fullName ?? null) : null,
        parentNote: isOwnBooking ? s.parentNote : null,
      };
    });
  }

  async bookSlot(
    actor: AuthenticatedUser,
    slotId: string,
    input: BookPtmSlotInput,
  ): Promise<{ id: string; status: 'BOOKED' }> {
    const db = this.prisma.forSchool(actor.schoolId);

    const guardLink = await db.guardianship.findFirst({
      where: {
        parentUserId: actor.userId,
        studentId: input.studentId,
        status: 'VERIFIED',
      },
    });
    if (!guardLink) {
      throw new NotFoundException('Student not found');
    }

    // Atomic conditional update prevents double-booking race conditions
    const claimed = await db.ptmSlot.updateMany({
      where: { id: slotId, status: 'OPEN' },
      data: {
        status: 'BOOKED',
        studentId: input.studentId,
        bookedByParentId: actor.userId,
        parentNote: input.parentNote ?? null,
        bookedAt: new Date(),
      },
    });

    if (claimed.count === 0) {
      throw new ConflictException(
        'This PTM slot is already booked or unavailable',
      );
    }

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PTM_SLOT_BOOKED',
      entityType: 'PtmSlot',
      entityId: slotId,
      after: { studentId: input.studentId },
    });

    return { id: slotId, status: 'BOOKED' };
  }

  async cancelSlot(
    actor: AuthenticatedUser,
    slotId: string,
  ): Promise<{ id: string; status: 'OPEN' }> {
    const db = this.prisma.forSchool(actor.schoolId);
    const slot = await db.ptmSlot.findFirst({ where: { id: slotId } });
    if (!slot) {
      throw new NotFoundException('PTM slot not found');
    }
    if (actor.role === 'PARENT' && slot.bookedByParentId !== actor.userId) {
      throw new ForbiddenException('You can only cancel your own PTM booking');
    }

    await db.ptmSlot.update({
      where: { id: slotId },
      data: {
        status: 'OPEN',
        studentId: null,
        bookedByParentId: null,
        parentNote: null,
        bookedAt: null,
      },
    });

    return { id: slotId, status: 'OPEN' };
  }
}
