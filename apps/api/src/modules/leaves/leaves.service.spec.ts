import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { LeavesService } from './leaves.service.js';

const otherTeacher: AuthenticatedUser = {
  userId: 'teacher-2',
  schoolId: 'school-1',
  role: 'TEACHER',
  email: 'other@edumanage.pk',
  phone: null,
  mfaVerified: false,
};

describe('LeavesService (Phase 9 Homeroom Authorization)', () => {
  it('blocks a teacher who is not the student homeroom CLASS_TEACHER from approving leave (403)', async () => {
    const mockDb = {
      studentLeaveRequest: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'leave-1',
          status: 'PENDING',
          student: {
            admissionNo: 'ADM-001',
            fullName: 'Zainab Ali',
            enrollments: [{ classSectionId: 'sec-5a' }],
          },
          parent: { id: 'parent-1', fullName: 'Parent', phone: '+923001112233', email: null },
        }),
      },
      teacherAssignment: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;
    const notificationsService = {
      queueNoticeBroadcast: vi.fn(),
    } as unknown as NotificationsService;

    const service = new LeavesService(
      prisma,
      auditService,
      notificationsService,
    );

    await expect(
      service.review(otherTeacher, 'leave-1', { status: 'APPROVED' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
