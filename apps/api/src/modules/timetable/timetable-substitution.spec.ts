import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { TimetableService } from './timetable.service.js';

const adminActor: AuthenticatedUser = {
  userId: 'admin-1',
  schoolId: 'school-1',
  role: 'ADMIN',
  email: 'admin@edumanage.pk',
  phone: null,
  mfaVerified: true,
};

describe('TimetableService Substitutions (Phase 10 Clash Detection)', () => {
  it('rejects assigning a substitute teacher who already has a regular class at that time (409)', async () => {
    const mockDb = {
      timetableSlot: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'slot-1',
          academicYearId: 'year-1',
          dayOfWeek: 'MONDAY',
          startTime: '09:00',
          endTime: '09:45',
          teacherUserId: 'teacher-1',
          classSection: { gradeName: 'Grade 5', sectionName: 'A' },
          subject: { name: 'Math' },
          teacher: { id: 'teacher-1', fullName: 'Ms. Ayesha' },
        }),
        findMany: vi.fn().mockResolvedValue([{ id: 'clash-slot-99' }]),
      },
      user: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'teacher-2',
          fullName: 'Mr. Kamran',
          phone: null,
          email: 'kamran@edumanage.pk',
        }),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new TimetableService(prisma, auditService);
    await expect(
      service.createSubstitution(adminActor, {
        timetableSlotId: 'slot-1',
        date: '2026-12-28',
        substituteTeacherId: 'teacher-2',
        reason: 'Medical leave',
      }),
    ).rejects.toThrow(ConflictException);
  });
});
