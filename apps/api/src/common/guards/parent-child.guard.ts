import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../modules/audit/audit.service.js';
import type { AuthenticatedUser } from '../types/authenticated-user.type.js';

/**
 * Relationship-scoped anti-IDOR guard for Parent requests referencing `:studentId`.
 * Always responds 404 (never 403) on unverified or cross-parent access to avoid
 * leaking student ID existence, and writes an immutable AUTH_IDOR_BLOCKED audit entry.
 */
@Injectable()
export class ParentChildGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user) {
      throw new NotFoundException('Student not found');
    }

    // Non-parent roles (e.g. ADMIN) are authorized by RolesGuard + schoolId scoping
    if (user.role !== 'PARENT') {
      return true;
    }

    const rawParam = request.params['studentId'];
    const studentId = Array.isArray(rawParam) ? rawParam[0] : rawParam;
    if (!studentId) {
      throw new NotFoundException('Student not found');
    }

    const verifiedLink = await this.prisma
      .forSchool(user.schoolId)
      .guardianship.findFirst({
        where: {
          parentUserId: user.userId,
          studentId,
          status: 'VERIFIED',
        },
        select: { id: true },
      });

    if (!verifiedLink) {
      await this.auditService.record({
        schoolId: user.schoolId,
        actorUserId: user.userId,
        actorRole: user.role,
        action: 'AUTH_IDOR_BLOCKED',
        entityType: 'Student',
        entityId: studentId,
        after: {
          reason: 'Parent attempted to access unverified or unlinked student',
          method: request.method,
          path: request.originalUrl ?? request.url,
        },
        ipAddress: request.ip ?? null,
        userAgent: request.headers['user-agent'] ?? null,
      });
      throw new NotFoundException('Student not found');
    }

    return true;
  }
}
