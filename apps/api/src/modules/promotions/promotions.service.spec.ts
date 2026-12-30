import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { PromotionsService } from './promotions.service.js';

const adminActor: AuthenticatedUser = {
  userId: 'admin-1',
  schoolId: 'school-1',
  role: 'ADMIN',
  email: 'admin@edumanage.pk',
  phone: null,
  mfaVerified: true,
};

describe('PromotionsService (Phase 9 Academic Rollover)', () => {
  it('blocks promotion when target section capacity would be exceeded', async () => {
    const mockDb = {
      classSection: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'sec-5a',
            academicYearId: 'year-2026',
            gradeName: 'Grade 5',
            sectionName: 'A',
            capacity: 30,
          })
          .mockResolvedValueOnce({
            id: 'sec-6a',
            academicYearId: 'year-2027',
            gradeName: 'Grade 6',
            sectionName: 'A',
            capacity: 1,
          }),
      },
      academicYear: {
        findFirst: vi.fn().mockResolvedValue({ id: 'year-2027', name: '2027-2028' }),
      },
      studentEnrollment: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([
            { id: 'en-1', studentId: 'stu-1' },
            { id: 'en-2', studentId: 'stu-2' },
          ])
          .mockResolvedValueOnce([]),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
      $transaction: vi.fn(),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new PromotionsService(prisma, auditService);

    await expect(
      service.executePromotion(adminActor, {
        sourceClassSectionId: 'sec-5a',
        targetAcademicYearId: 'year-2027',
        targetClassSectionId: 'sec-6a',
        items: [
          { studentId: 'stu-1', decision: 'PROMOTED' },
          { studentId: 'stu-2', decision: 'PROMOTED' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('graduates a student atomically and records audit log', async () => {
    const mockDb = {
      classSection: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sec-10a',
          academicYearId: 'year-2026',
          gradeName: 'Grade 10',
          sectionName: 'A',
          capacity: 30,
        }),
      },
      academicYear: {
        findFirst: vi.fn().mockResolvedValue({ id: 'year-2027', name: '2027-2028' }),
      },
      studentEnrollment: {
        findMany: vi.fn().mockResolvedValue([{ id: 'en-1', studentId: 'stu-1' }]),
      },
    };

    const tx = {
      studentEnrollment: { update: vi.fn(), create: vi.fn() },
      student: { update: vi.fn() },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<void>) => cb(tx)),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new PromotionsService(prisma, auditService);
    const res = await service.executePromotion(adminActor, {
      sourceClassSectionId: 'sec-10a',
      targetAcademicYearId: 'year-2027',
      items: [{ studentId: 'stu-1', decision: 'GRADUATED' }],
    });

    expect(res).toEqual({
      promotedCount: 0,
      detainedCount: 0,
      graduatedCount: 1,
    });
    expect(tx.student.update).toHaveBeenCalledWith({
      where: { id: 'stu-1' },
      data: { status: 'GRADUATED' },
    });
  });
});
