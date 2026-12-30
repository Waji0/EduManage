import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateProfileCorrectionInput,
  ProfileCorrectionDto,
  ReviewRequestInput,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

type CorrectionWithRelations = Prisma.ProfileCorrectionRequestGetPayload<{
  include: {
    student: { select: { admissionNo: true; fullName: true } };
    parent: { select: { fullName: true } };
    reviewedBy: { select: { fullName: true } };
  };
}>;

@Injectable()
export class ProfileCorrectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private mapDto(c: CorrectionWithRelations): ProfileCorrectionDto {
    return {
      id: c.id,
      studentId: c.studentId,
      studentName: c.student.fullName,
      admissionNo: c.student.admissionNo,
      parentName: c.parent.fullName,
      requestedChanges: c.requestedChanges as Record<string, string | null>,
      reason: c.reason,
      status: c.status,
      reviewedByName: c.reviewedBy?.fullName ?? null,
      reviewNote: c.reviewNote,
      reviewedAt: c.reviewedAt ? c.reviewedAt.toISOString() : null,
      createdAt: c.createdAt.toISOString(),
    };
  }

  async create(
    actor: AuthenticatedUser,
    studentId: string,
    input: CreateProfileCorrectionInput,
  ): Promise<ProfileCorrectionDto> {
    const requestedChanges: Record<string, string | null> = {};
    if (input.fullName !== undefined) {
      requestedChanges['fullName'] = input.fullName;
    }
    if (input.medicalFlags !== undefined) {
      requestedChanges['medicalFlags'] = input.medicalFlags;
    }
    if (input.authorizedPickups !== undefined) {
      requestedChanges['authorizedPickups'] = input.authorizedPickups;
    }

    const created = await this.prisma
      .forSchool(actor.schoolId)
      .profileCorrectionRequest.create({
        data: {
          schoolId: actor.schoolId,
          studentId,
          parentUserId: actor.userId,
          requestedChanges,
          reason: input.reason,
          status: 'PENDING',
        },
        include: {
          student: { select: { admissionNo: true, fullName: true } },
          parent: { select: { fullName: true } },
          reviewedBy: { select: { fullName: true } },
        },
      });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PROFILE_CORRECTION_SUBMITTED',
      entityType: 'ProfileCorrectionRequest',
      entityId: created.id,
      after: { studentId, requestedChanges },
    });

    return this.mapDto(created);
  }

  async list(actor: AuthenticatedUser): Promise<ProfileCorrectionDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const where: Prisma.ProfileCorrectionRequestWhereInput =
      actor.role === 'PARENT' ? { parentUserId: actor.userId } : {};

    const rows = await db.profileCorrectionRequest.findMany({
      where,
      include: {
        student: { select: { admissionNo: true, fullName: true } },
        parent: { select: { fullName: true } },
        reviewedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return rows.map((r) => this.mapDto(r));
  }

  async review(
    actor: AuthenticatedUser,
    correctionId: string,
    input: ReviewRequestInput,
  ): Promise<ProfileCorrectionDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.profileCorrectionRequest.findFirst({
      where: { id: correctionId },
      include: {
        student: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Profile correction request not found');
    }
    if (existing.status !== 'PENDING') {
      throw new BadRequestException(
        `Profile correction is already ${existing.status}`,
      );
    }

    const changes = existing.requestedChanges as Record<string, string | null>;
    const beforeSnapshot = {
      fullName: existing.student.fullName,
      medicalFlags: existing.student.medicalFlags,
      authorizedPickups: existing.student.authorizedPickups,
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.status === 'APPROVED') {
        const updateData: Prisma.StudentUpdateInput = {};
        if (typeof changes['fullName'] === 'string' && changes['fullName']) {
          updateData.fullName = changes['fullName'];
        }
        if ('medicalFlags' in changes) {
          updateData.medicalFlags = changes['medicalFlags'] ?? null;
        }
        if ('authorizedPickups' in changes) {
          const val = changes['authorizedPickups'];
          updateData.authorizedPickups =
            val === null || val === undefined ? Prisma.JsonNull : val;
        }

        await tx.student.update({
          where: { id: existing.studentId },
          data: updateData,
        });
      }

      return tx.profileCorrectionRequest.update({
        where: { id: correctionId },
        data: {
          status: input.status,
          reviewedByUserId: actor.userId,
          reviewNote: input.reviewNote ?? null,
          reviewedAt: new Date(),
        },
        include: {
          student: { select: { admissionNo: true, fullName: true } },
          parent: { select: { fullName: true } },
          reviewedBy: { select: { fullName: true } },
        },
      });
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action:
        input.status === 'APPROVED'
          ? 'PROFILE_CORRECTION_APPROVED'
          : 'PROFILE_CORRECTION_REJECTED',
      entityType: 'Student',
      entityId: existing.studentId,
      before: beforeSnapshot,
      after: input.status === 'APPROVED' ? changes : { status: 'REJECTED' },
    });

    return this.mapDto(updated);
  }
}
