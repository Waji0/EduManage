import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateGuardianshipInput,
  GuardianshipStatus,
  RecoverParentPhoneInput,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class GuardianshipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list(schoolId: string, status?: GuardianshipStatus) {
    return this.prisma.forSchool(schoolId).guardianship.findMany({
      where: status ? { status } : {},
      include: {
        parent: { select: { id: true, fullName: true, phone: true } },
        student: {
          select: { id: true, admissionNo: true, fullName: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(
    actor: AuthenticatedUser,
    input: CreateGuardianshipInput,
    ipAddress: string | null,
  ) {
    const parentUserId =
      actor.role === 'PARENT' ? actor.userId : input.parentUserId;
    if (!parentUserId) {
      throw new BadRequestException('parentUserId is required for Admin requests');
    }

    const db = this.prisma.forSchool(actor.schoolId);
    const [parent, student] = await Promise.all([
      db.user.findFirst({ where: { id: parentUserId, role: 'PARENT' } }),
      db.student.findFirst({ where: { id: input.studentId } }),
    ]);

    if (!parent || !student) {
      throw new NotFoundException('Parent or student not found in this school');
    }

    const existing = await db.guardianship.findFirst({
      where: { parentUserId, studentId: input.studentId },
    });
    if (existing) {
      throw new ConflictException('Guardianship link already exists');
    }

    const isAdmin = actor.role === 'ADMIN';
    const created = await db.guardianship.create({
      data: {
        schoolId: actor.schoolId,
        parentUserId,
        studentId: input.studentId,
        relation: input.relation,
        status: isAdmin ? 'VERIFIED' : 'PENDING',
        verifiedById: isAdmin ? actor.userId : null,
        verifiedAt: isAdmin ? new Date() : null,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: isAdmin ? 'GUARDIANSHIP_CREATED_VERIFIED' : 'GUARDIANSHIP_REQUESTED',
      entityType: 'Guardianship',
      entityId: created.id,
      after: {
        parentUserId,
        studentId: input.studentId,
        status: created.status,
      },
      ipAddress,
    });

    return created;
  }

  async verify(
    actor: AuthenticatedUser,
    guardianshipId: string,
    ipAddress: string | null,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.guardianship.findFirst({
      where: { id: guardianshipId },
    });
    if (!existing) {
      throw new NotFoundException('Guardianship not found');
    }

    const updated = await this.prisma.guardianship.update({
      where: { id: existing.id },
      data: {
        status: 'VERIFIED',
        verifiedById: actor.userId,
        verifiedAt: new Date(),
        revokedById: null,
        revokedAt: null,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'GUARDIANSHIP_VERIFIED',
      entityType: 'Guardianship',
      entityId: existing.id,
      before: { status: existing.status },
      after: { status: updated.status },
      ipAddress,
    });

    return updated;
  }

  async revoke(
    actor: AuthenticatedUser,
    guardianshipId: string,
    ipAddress: string | null,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.guardianship.findFirst({
      where: { id: guardianshipId },
    });
    if (!existing) {
      throw new NotFoundException('Guardianship not found');
    }

    const updated = await this.prisma.guardianship.update({
      where: { id: existing.id },
      data: {
        status: 'REVOKED',
        revokedById: actor.userId,
        revokedAt: new Date(),
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'GUARDIANSHIP_REVOKED',
      entityType: 'Guardianship',
      entityId: existing.id,
      before: { status: existing.status },
      after: { status: updated.status },
      ipAddress,
    });

    return updated;
  }

  /**
   * Admin-assisted parent phone recovery for OTP-only parent accounts.
   * Updates phone, revokes active refresh sessions, and writes immutable audit diff.
   */
  async recoverParentPhone(
    actor: AuthenticatedUser,
    parentUserId: string,
    input: RecoverParentPhoneInput,
    ipAddress: string | null,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const parent = await db.user.findFirst({
      where: { id: parentUserId, role: 'PARENT' },
    });
    if (!parent) {
      throw new NotFoundException('Parent user not found');
    }

    const phoneConflict = await db.user.findFirst({
      where: { phone: input.newPhone, id: { not: parent.id } },
    });
    if (phoneConflict) {
      throw new ConflictException(
        'Another user in this school already uses that phone number',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id: parent.id },
      data: { phone: input.newPhone },
      select: { id: true, fullName: true, phone: true, role: true },
    });

    // Revoke all active refresh sessions so old device cannot stay logged in
    await this.prisma.refreshSession.updateMany({
      where: { userId: parent.id, schoolId: actor.schoolId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PARENT_PHONE_RECOVERED',
      entityType: 'User',
      entityId: parent.id,
      before: { phone: parent.phone },
      after: { phone: input.newPhone, reason: input.reason },
      ipAddress,
    });

    return updated;
  }

  async getStudentSummary(schoolId: string, studentId: string) {
    const student = await this.prisma.forSchool(schoolId).student.findFirst({
      where: { id: studentId },
      select: {
        id: true,
        admissionNo: true,
        fullName: true,
        status: true,
        createdAt: true,
      },
    });
    if (!student) {
      throw new NotFoundException('Student not found');
    }
    return student;
  }
}
