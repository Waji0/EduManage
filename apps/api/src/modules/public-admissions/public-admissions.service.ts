import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  PublicEnquiryInput,
  PublicSchoolInfoDto,
} from '@edumanage/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class PublicAdmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getPublicSchoolInfo(code: string): Promise<PublicSchoolInfoDto> {
    const school = await this.prisma.school.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: {
        academicYears: {
          where: { isCurrent: true },
          take: 1,
          include: {
            classSections: {
              select: { id: true, gradeName: true, sectionName: true },
              orderBy: [{ gradeName: 'asc' }, { sectionName: 'asc' }],
            },
          },
        },
      },
    });

    if (!school) {
      throw new NotFoundException(`School with code "${code}" not found`);
    }

    const activeYear = school.academicYears[0] ?? null;
    return {
      code: school.code,
      name: school.name,
      motto: school.motto,
      address: school.address,
      phone: school.phone,
      activeAcademicYear: activeYear?.name ?? null,
      classSections: activeYear?.classSections ?? [],
    };
  }

  async submitPublicEnquiry(
    input: PublicEnquiryInput,
  ): Promise<{ id: string; status: 'ENQUIRY'; schoolName: string }> {
    const school = await this.prisma.school.findUnique({
      where: { code: input.schoolCode.trim().toUpperCase() },
      include: {
        academicYears: { where: { isCurrent: true }, take: 1 },
      },
    });

    if (!school) {
      throw new NotFoundException(
        `School with code "${input.schoolCode}" not found`,
      );
    }

    const activeYear = school.academicYears[0];
    if (!activeYear) {
      throw new BadRequestException(
        'This school is not currently accepting online enquiries',
      );
    }

    const db = this.prisma.forSchool(school.id);
    const created = await db.admissionApplication.create({
      data: {
        schoolId: school.id,
        academicYearId: activeYear.id,
        targetClassSectionId: input.targetClassSectionId ?? null,
        applicantName: input.applicantName,
        dateOfBirth: input.dateOfBirth
          ? new Date(`${input.dateOfBirth}T00:00:00.000Z`)
          : null,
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
      schoolId: school.id,
      action: 'PUBLIC_ENQUIRY_SUBMITTED',
      entityType: 'AdmissionApplication',
      entityId: created.id,
      after: {
        applicantName: created.applicantName,
        guardianPhone: created.guardianPhone,
      },
    });

    return {
      id: created.id,
      status: 'ENQUIRY',
      schoolName: school.name,
    };
  }
}
