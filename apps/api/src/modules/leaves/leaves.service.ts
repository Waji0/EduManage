import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateLeaveRequestInput,
  ReviewRequestInput,
  StudentLeaveDto,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

type LeaveWithRelations = Prisma.StudentLeaveRequestGetPayload<{
  include: {
    student: {
      select: {
        admissionNo: true;
        fullName: true;
        enrollments: {
          where: { status: 'ENROLLED' };
          take: 1;
          include: {
            classSection: { select: { gradeName: true; sectionName: true } };
          };
        };
      };
    };
    parent: { select: { fullName: true; phone: true; email: true } };
    reviewedBy: { select: { fullName: true } };
  };
}>;

@Injectable()
export class LeavesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private mapLeave(l: LeaveWithRelations): StudentLeaveDto {
    const enroll = l.student.enrollments[0];
    return {
      id: l.id,
      studentId: l.studentId,
      studentName: l.student.fullName,
      admissionNo: l.student.admissionNo,
      className: enroll
        ? `${enroll.classSection.gradeName} - ${enroll.classSection.sectionName}`
        : null,
      parentName: l.parent.fullName,
      fromDate: l.fromDate.toISOString().slice(0, 10),
      toDate: l.toDate.toISOString().slice(0, 10),
      reason: l.reason,
      status: l.status,
      reviewedByName: l.reviewedBy?.fullName ?? null,
      reviewNote: l.reviewNote,
      reviewedAt: l.reviewedAt ? l.reviewedAt.toISOString() : null,
      createdAt: l.createdAt.toISOString(),
    };
  }

  async create(
    actor: AuthenticatedUser,
    studentId: string,
    input: CreateLeaveRequestInput,
  ): Promise<StudentLeaveDto> {
    const db = this.prisma.forSchool(actor.schoolId);

    const created = await db.studentLeaveRequest.create({
      data: {
        schoolId: actor.schoolId,
        studentId,
        parentUserId: actor.userId,
        fromDate: new Date(`${input.fromDate}T00:00:00.000Z`),
        toDate: new Date(`${input.toDate}T00:00:00.000Z`),
        reason: input.reason,
        status: 'PENDING',
      },
      include: {
        student: {
          select: {
            admissionNo: true,
            fullName: true,
            enrollments: {
              where: { status: 'ENROLLED' },
              take: 1,
              include: {
                classSection: { select: { gradeName: true, sectionName: true } },
              },
            },
          },
        },
        parent: { select: { fullName: true, phone: true, email: true } },
        reviewedBy: { select: { fullName: true } },
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'LEAVE_REQUEST_SUBMITTED',
      entityType: 'StudentLeaveRequest',
      entityId: created.id,
      after: {
        studentId,
        fromDate: input.fromDate,
        toDate: input.toDate,
      },
    });

    return this.mapLeave(created);
  }

  async list(actor: AuthenticatedUser): Promise<StudentLeaveDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const where: Prisma.StudentLeaveRequestWhereInput = {};

    if (actor.role === 'PARENT') {
      const links = await db.guardianship.findMany({
        where: { parentUserId: actor.userId, status: 'VERIFIED' },
        select: { studentId: true },
      });
      where.studentId = { in: links.map((l) => l.studentId) };
    } else if (actor.role === 'TEACHER') {
      const homerooms = await db.teacherAssignment.findMany({
        where: {
          teacherUserId: actor.userId,
          assignmentRole: 'CLASS_TEACHER',
        },
        select: { classSectionId: true },
      });
      const sectionIds = homerooms.map((h) => h.classSectionId);
      const enrollments = await db.studentEnrollment.findMany({
        where: { classSectionId: { in: sectionIds }, status: 'ENROLLED' },
        select: { studentId: true },
      });
      where.studentId = { in: enrollments.map((e) => e.studentId) };
    }

    const leaves = await db.studentLeaveRequest.findMany({
      where,
      include: {
        student: {
          select: {
            admissionNo: true,
            fullName: true,
            enrollments: {
              where: { status: 'ENROLLED' },
              take: 1,
              include: {
                classSection: { select: { gradeName: true, sectionName: true } },
              },
            },
          },
        },
        parent: { select: { fullName: true, phone: true, email: true } },
        reviewedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return leaves.map((l) => this.mapLeave(l));
  }

  async review(
    actor: AuthenticatedUser,
    leaveId: string,
    input: ReviewRequestInput,
  ): Promise<StudentLeaveDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.studentLeaveRequest.findFirst({
      where: { id: leaveId },
      include: {
        student: {
          select: {
            admissionNo: true,
            fullName: true,
            enrollments: {
              where: { status: 'ENROLLED' },
              take: 1,
              select: { classSectionId: true },
            },
          },
        },
        parent: { select: { id: true, fullName: true, phone: true, email: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException('Leave request not found');
    }
    if (existing.status !== 'PENDING') {
      throw new BadRequestException(
        `Leave request is already ${existing.status}`,
      );
    }

    if (actor.role === 'TEACHER') {
      const enroll = existing.student.enrollments[0];
      if (!enroll) {
        throw new ForbiddenException(
          'Student has no active homeroom enrollment',
        );
      }
      const isHomeroom = await db.teacherAssignment.findFirst({
        where: {
          teacherUserId: actor.userId,
          classSectionId: enroll.classSectionId,
          assignmentRole: 'CLASS_TEACHER',
        },
      });
      if (!isHomeroom) {
        throw new ForbiddenException(
          'Only the assigned Class Teacher or Admin can approve leave for this student',
        );
      }
    }

    const updated = await db.studentLeaveRequest.update({
      where: { id: leaveId },
      data: {
        status: input.status,
        reviewedByUserId: actor.userId,
        reviewNote: input.reviewNote ?? null,
        reviewedAt: new Date(),
      },
      include: {
        student: {
          select: {
            admissionNo: true,
            fullName: true,
            enrollments: {
              where: { status: 'ENROLLED' },
              take: 1,
              include: {
                classSection: { select: { gradeName: true, sectionName: true } },
              },
            },
          },
        },
        parent: { select: { fullName: true, phone: true, email: true } },
        reviewedBy: { select: { fullName: true } },
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action:
        input.status === 'APPROVED'
          ? 'LEAVE_REQUEST_APPROVED'
          : 'LEAVE_REQUEST_REJECTED',
      entityType: 'StudentLeaveRequest',
      entityId: leaveId,
      after: { status: input.status, reviewNote: input.reviewNote ?? null },
    });

    await this.notificationsService.queueNoticeBroadcast({
      schoolId: actor.schoolId,
      noticeId: leaveId,
      title: `Leave ${input.status}: ${existing.student.fullName}`,
      body: `Your leave request (${existing.fromDate.toISOString().slice(0, 10)} to ${existing.toDate.toISOString().slice(0, 10)}) was ${input.status}.${input.reviewNote ? ` Note: ${input.reviewNote}` : ''}`,
      priority: 'HIGH',
      recipients: [
        {
          id: existing.parent.id,
          phone: existing.parent.phone,
          email: existing.parent.email,
        },
      ],
    });

    return this.mapLeave(updated);
  }
}
