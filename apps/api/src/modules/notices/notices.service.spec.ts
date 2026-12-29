import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { StorageAdapter } from '../../common/storage/storage.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { NoticesService } from './notices.service.js';

const teacherActor: AuthenticatedUser = {
  userId: 'teacher-1',
  schoolId: 'school-1',
  role: 'TEACHER',
  email: 'teacher@edumanage.pk',
  phone: null,
  mfaVerified: false,
};

const adminActor: AuthenticatedUser = {
  userId: 'admin-1',
  schoolId: 'school-1',
  role: 'ADMIN',
  email: 'admin@edumanage.pk',
  phone: null,
  mfaVerified: true,
};

describe('NoticesService (Phase 7 Broadcast & RBAC)', () => {
  it('blocks Teacher from publishing an EMERGENCY broadcast (403 Forbidden)', async () => {
    const mockDb = {};
    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = {
      record: vi.fn(),
    } as unknown as AuditService;
    const notificationsService = {
      queueNoticeBroadcast: vi.fn(),
    } as unknown as NotificationsService;
    const storage = {
      putObject: vi.fn(),
      createSignedDownloadUrl: vi.fn(),
    } as unknown as StorageAdapter;

    const service = new NoticesService(
      prisma,
      auditService,
      notificationsService,
      storage,
    );

    await expect(
      service.create(teacherActor, {
        title: 'Unauthorized Emergency',
        body: 'Teachers cannot trigger school-wide emergency broadcasts.',
        priority: 'EMERGENCY',
        audience: 'ALL',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(notificationsService.queueNoticeBroadcast).not.toHaveBeenCalled();
  });

  it('allows Admin EMERGENCY broadcast and fans out via BullMQ notificationsService', async () => {
    const now = new Date('2026-12-29T05:00:00.000Z');
    const mockDb = {
      notice: {
        create: vi.fn().mockResolvedValue({
          id: 'notice-em-1',
          title: 'Heavy Rain School Closure',
          body: 'School is closed tomorrow due to severe weather.',
          priority: 'EMERGENCY',
          audience: 'ALL',
          classSection: null,
          author: { id: 'admin-1', fullName: 'Principal Admin', role: 'ADMIN' },
          acknowledgements: [],
          attachmentKey: null,
          attachmentName: null,
          attachmentMimeType: null,
          attachmentSizeBytes: null,
          publishedAt: now,
          expiresAt: null,
        }),
      },
      user: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'parent-1', phone: '+923001112233', email: null },
          { id: 'teacher-1', phone: null, email: 'teacher@edumanage.pk' },
        ]),
      },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;
    const notificationsService = {
      queueNoticeBroadcast: vi.fn().mockResolvedValue(4),
    } as unknown as NotificationsService;
    const storage = {
      putObject: vi.fn(),
      createSignedDownloadUrl: vi.fn(),
    } as unknown as StorageAdapter;

    const service = new NoticesService(
      prisma,
      auditService,
      notificationsService,
      storage,
    );

    const result = await service.create(adminActor, {
      title: 'Heavy Rain School Closure',
      body: 'School is closed tomorrow due to severe weather.',
      priority: 'EMERGENCY',
      audience: 'ALL',
    });

    expect(result.notice.priority).toBe('EMERGENCY');
    expect(result.queuedAlertsCount).toBe(4);
    expect(notificationsService.queueNoticeBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({
        schoolId: 'school-1',
        noticeId: 'notice-em-1',
        priority: 'EMERGENCY',
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EMERGENCY_BROADCAST_PUBLISHED',
      }),
    );
  });
});
