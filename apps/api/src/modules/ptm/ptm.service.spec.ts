import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { PtmService } from './ptm.service.js';

const parentActor: AuthenticatedUser = {
  userId: 'parent-1',
  schoolId: 'school-1',
  role: 'PARENT',
  email: null,
  phone: '+923001112233',
  mfaVerified: false,
};

describe('PtmService (Phase 10 Atomic PTM Slot Booking)', () => {
  it('returns 409 Conflict when two parents race to book the same slot', async () => {
    const mockDb = {
      guardianship: {
        findFirst: vi.fn().mockResolvedValue({ id: 'g-1', status: 'VERIFIED' }),
      },
      ptmSlot: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new PtmService(prisma, auditService);
    await expect(
      service.bookSlot(parentActor, 'slot-1', { studentId: 'stu-1' }),
    ).rejects.toThrow(ConflictException);
  });
});
