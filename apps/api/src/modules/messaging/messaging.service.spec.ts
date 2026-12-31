import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { MessagingService } from './messaging.service.js';

const parentActor: AuthenticatedUser = {
  userId: 'parent-1',
  schoolId: 'school-1',
  role: 'PARENT',
  email: null,
  phone: '+923001112233',
  mfaVerified: false,
};

describe('MessagingService (Phase 10 Relationship & Moderation)', () => {
  it('blocks Parent from messaging a teacher not assigned to their child’s section (403)', async () => {
    const mockDb = {
      studentEnrollment: {
        findFirst: vi.fn().mockResolvedValue({ classSectionId: 'sec-5a' }),
      },
      guardianship: {
        findFirst: vi.fn().mockResolvedValue({ id: 'g-1', status: 'VERIFIED' }),
      },
      teacherAssignment: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new MessagingService(prisma, auditService);
    await expect(
      service.startThread(parentActor, {
        studentId: 'stu-1',
        teacherUserId: 'teacher-unassigned',
        subject: 'Question',
        initialMessage: 'Hello',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks sending a message into an Admin-locked thread (403)', async () => {
    const mockDb = {
      messageThread: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'thread-1',
          parentUserId: 'parent-1',
          teacherUserId: 'teacher-1',
          isLocked: true,
        }),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;

    const service = new MessagingService(prisma, auditService);
    await expect(
      service.sendMessage(parentActor, 'thread-1', { body: 'Still typing' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
