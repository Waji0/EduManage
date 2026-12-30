import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ExecutePromotionInput,
  PromotionCandidateDto,
  PromotionResultDto,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listCandidates(
    schoolId: string,
    classSectionId: string,
  ): Promise<PromotionCandidateDto[]> {
    const db = this.prisma.forSchool(schoolId);
    const enrollments = await db.studentEnrollment.findMany({
      where: { classSectionId, status: 'ENROLLED' },
      include: {
        student: { select: { id: true, admissionNo: true, fullName: true } },
      },
      orderBy: { rollNumber: 'asc' },
    });

    return enrollments.map((e) => ({
      enrollmentId: e.id,
      studentId: e.student.id,
      admissionNo: e.student.admissionNo,
      fullName: e.student.fullName,
      rollNumber: e.rollNumber,
      status: e.status,
    }));
  }

  async executePromotion(
    actor: AuthenticatedUser,
    input: ExecutePromotionInput,
  ): Promise<PromotionResultDto> {
    const db = this.prisma.forSchool(actor.schoolId);

    const [sourceSection, targetYear] = await Promise.all([
      db.classSection.findFirst({
        where: { id: input.sourceClassSectionId },
      }),
      db.academicYear.findFirst({
        where: { id: input.targetAcademicYearId },
      }),
    ]);

    if (!sourceSection) {
      throw new NotFoundException('Source class section not found');
    }
    if (!targetYear) {
      throw new NotFoundException('Target academic year not found');
    }
    if (sourceSection.academicYearId === targetYear.id) {
      throw new BadRequestException(
        'Target academic year must differ from the source class academic year',
      );
    }

    const studentIds = input.items.map((i) => i.studentId);
    const activeEnrollments = await db.studentEnrollment.findMany({
      where: {
        classSectionId: input.sourceClassSectionId,
        studentId: { in: studentIds },
        status: 'ENROLLED',
      },
    });
    const enrollmentByStudent = new Map(
      activeEnrollments.map((e) => [e.studentId, e]),
    );

    // Pre-validate target sections & capacity for non-graduating students
    const countByTargetSection = new Map<string, number>();
    for (const item of input.items) {
      if (!enrollmentByStudent.has(item.studentId)) {
        throw new BadRequestException(
          `Student ${item.studentId} is not actively enrolled in source section`,
        );
      }
      if (item.decision !== 'GRADUATED') {
        const targetSecId =
          item.targetClassSectionId ?? input.targetClassSectionId;
        if (!targetSecId) {
          throw new BadRequestException(
            'targetClassSectionId is required for PROMOTED and DETAINED students',
          );
        }
        countByTargetSection.set(
          targetSecId,
          (countByTargetSection.get(targetSecId) ?? 0) + 1,
        );
      }
    }

    const rollStartBySection = new Map<string, number>();
    for (const [secId, incomingCount] of countByTargetSection.entries()) {
      const sec = await db.classSection.findFirst({
        where: { id: secId, academicYearId: targetYear.id },
      });
      if (!sec) {
        throw new NotFoundException(
          `Target class section ${secId} not found in target academic year`,
        );
      }
      const existing = await db.studentEnrollment.findMany({
        where: { classSectionId: secId, status: 'ENROLLED' },
        select: { rollNumber: true },
      });
      if (existing.length + incomingCount > sec.capacity) {
        throw new BadRequestException(
          `Section ${sec.gradeName}-${sec.sectionName} capacity (${sec.capacity}) would be exceeded`,
        );
      }
      const maxRoll = existing.reduce(
        (max, r) => (r.rollNumber > max ? r.rollNumber : max),
        0,
      );
      rollStartBySection.set(secId, maxRoll);
    }

    let promotedCount = 0;
    let detainedCount = 0;
    let graduatedCount = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const item of input.items) {
        const oldEnrollment = enrollmentByStudent.get(item.studentId)!;

        if (item.decision === 'GRADUATED') {
          await tx.studentEnrollment.update({
            where: { id: oldEnrollment.id },
            data: { status: 'PROMOTED', leftAt: new Date() },
          });
          await tx.student.update({
            where: { id: item.studentId },
            data: { status: 'GRADUATED' },
          });
          graduatedCount += 1;
          continue;
        }

        const targetSecId = (item.targetClassSectionId ??
          input.targetClassSectionId)!;
        const nextRoll = (rollStartBySection.get(targetSecId) ?? 0) + 1;
        rollStartBySection.set(targetSecId, nextRoll);

        await tx.studentEnrollment.update({
          where: { id: oldEnrollment.id },
          data: {
            status: item.decision === 'PROMOTED' ? 'PROMOTED' : 'DETAINED',
            leftAt: new Date(),
          },
        });

        await tx.studentEnrollment.create({
          data: {
            schoolId: actor.schoolId,
            studentId: item.studentId,
            academicYearId: targetYear.id,
            classSectionId: targetSecId,
            rollNumber: nextRoll,
            status: 'ENROLLED',
          },
        });

        if (item.decision === 'PROMOTED') promotedCount += 1;
        else detainedCount += 1;
      }
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'STUDENTS_PROMOTED',
      entityType: 'ClassSection',
      entityId: input.sourceClassSectionId,
      after: {
        targetAcademicYearId: input.targetAcademicYearId,
        promotedCount,
        detainedCount,
        graduatedCount,
      },
    });

    return { promotedCount, detainedCount, graduatedCount };
  }
}
