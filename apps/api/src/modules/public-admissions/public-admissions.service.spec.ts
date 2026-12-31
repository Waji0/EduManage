import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { PublicAdmissionsService } from './public-admissions.service.js';

describe('PublicAdmissionsService (Phase 10 Public CRM Enquiries)', () => {
  it('throws 404 when schoolCode does not exist', async () => {
    const prisma = {
      school: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new PublicAdmissionsService(prisma, auditService);
    await expect(
      service.submitPublicEnquiry({
        schoolCode: 'UNKNOWN-99',
        applicantName: 'Bilal Ahmed',
        guardianName: 'Tariq Ahmed',
        guardianPhone: '+923001234567',
        guardianRelation: 'FATHER',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('creates an ENQUIRY AdmissionApplication for a valid schoolCode', async () => {
    const mockDb = {
      admissionApplication: {
        create: vi.fn().mockResolvedValue({
          id: 'adm-pub-1',
          applicantName: 'Bilal Ahmed',
          guardianPhone: '+923001234567',
          status: 'ENQUIRY',
        }),
      },
    };
    const prisma = {
      school: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'school-1',
          name: 'EduManage Demo School',
          academicYears: [{ id: 'year-2026' }],
        }),
      },
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new PublicAdmissionsService(prisma, auditService);
    const res = await service.submitPublicEnquiry({
      schoolCode: 'edumanage-pk',
      applicantName: 'Bilal Ahmed',
      guardianName: 'Tariq Ahmed',
      guardianPhone: '+923001234567',
      guardianRelation: 'FATHER',
    });

    expect(res).toEqual({
      id: 'adm-pub-1',
      status: 'ENQUIRY',
      schoolName: 'EduManage Demo School',
    });
  });
});
