import { type ExecutionContext, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../modules/audit/audit.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { ParentChildGuard } from './parent-child.guard.js';

function createMockContext(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('ParentChildGuard (Anti-IDOR)', () => {
  it('allows a verified parent to access their own child', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'link-1' });
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        guardianship: { findFirst },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;

    const guard = new ParentChildGuard(prismaMock, auditMock);
    const ctx = createMockContext({
      user: {
        userId: 'parent-1',
        schoolId: 'school-1',
        role: 'PARENT',
        mfaVerified: true,
      },
      params: { studentId: 'student-1' },
      method: 'GET',
      url: '/api/students/student-1/summary',
      headers: {},
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(auditMock.record).not.toHaveBeenCalled();
  });

  it('returns 404 (not 403) and writes AUTH_IDOR_BLOCKED audit log on cross-parent access', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        guardianship: { findFirst },
      }),
    } as unknown as PrismaService;
    const auditMock = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    const guard = new ParentChildGuard(prismaMock, auditMock);
    const ctx = createMockContext({
      user: {
        userId: 'parent-1',
        schoolId: 'school-1',
        role: 'PARENT',
        mfaVerified: true,
      },
      params: { studentId: 'student-2' },
      method: 'GET',
      url: '/api/students/student-2/summary',
      ip: '127.0.0.1',
      headers: { 'user-agent': 'vitest' },
    });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(auditMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        schoolId: 'school-1',
        actorUserId: 'parent-1',
        actorRole: 'PARENT',
        action: 'AUTH_IDOR_BLOCKED',
        entityType: 'Student',
        entityId: 'student-2',
      }),
    );
  });

  it('allows ADMIN without requiring a guardianship record', async () => {
    const prismaMock = { forSchool: vi.fn() } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;

    const guard = new ParentChildGuard(prismaMock, auditMock);
    const ctx = createMockContext({
      user: {
        userId: 'admin-1',
        schoolId: 'school-1',
        role: 'ADMIN',
        mfaVerified: true,
      },
      params: { studentId: 'student-2' },
      headers: {},
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(prismaMock.forSchool).not.toHaveBeenCalled();
  });
});
