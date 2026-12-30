import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { ProfileCorrectionsService } from './profile-corrections.service.js';

const adminActor: AuthenticatedUser = {
  userId: 'admin-1',
  schoolId: 'school-1',
  role: 'ADMIN',
  email: 'admin@edumanage.pk',
  phone: null,
  mfaVerified: true,
};

describe('ProfileCorrectionsService (Phase 9 Admin Approval Queue)', () => {
  it('atomically updates Student fields and records before/after audit diff on approval', async () => {
    const mockDb = {
      profileCorrectionRequest: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'corr-1',
          studentId: 'stu-1',
          status: 'PENDING',
          requestedChanges: { medicalFlags: 'Asthma inhaler required' },
          reason: 'Updated doctor note',
          student: {
            fullName: 'Zainab Ali',
            medicalFlags: null,
            authorizedPickups: null,
          },
        }),
      },
    };

    const tx = {
      student: { update: vi.fn() },
      profileCorrectionRequest: {
        update: vi.fn().mockResolvedValue({
          id: 'corr-1',
          studentId: 'stu-1',
          requestedChanges: { medicalFlags: 'Asthma inhaler required' },
          reason: 'Updated doctor note',
          status: 'APPROVED',
          reviewNote: 'Verified',
          reviewedAt: new Date('2026-12-29T00:00:00.000Z'),
          createdAt: new Date('2026-12-28T00:00:00.000Z'),
          student: { admissionNo: 'ADM-001', fullName: 'Zainab Ali' },
          parent: { fullName: 'Ali Khan' },
          reviewedBy: { fullName: 'Principal Admin' },
        }),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new ProfileCorrectionsService(prisma, auditService);
    const res = await service.review(adminActor, 'corr-1', {
      status: 'APPROVED',
      reviewNote: 'Verified',
    });

    expect(res.status).toBe('APPROVED');
    expect(tx.student.update).toHaveBeenCalledWith({
      where: { id: 'stu-1' },
      data: { medicalFlags: 'Asthma inhaler required' },
    });
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PROFILE_CORRECTION_APPROVED',
        before: expect.objectContaining({ medicalFlags: null }),
        after: expect.objectContaining({
          medicalFlags: 'Asthma inhaler required',
        }),
      }),
    );
  });
});
