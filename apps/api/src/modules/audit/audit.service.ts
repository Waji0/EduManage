import { Injectable } from '@nestjs/common';
import type { Role } from '@edumanage/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface RecordAuditInput {
  schoolId: string;
  actorUserId?: string | null;
  actorRole?: Role | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Append-only audit record writer. Never exposes update or delete operations.
   */
  async record(input: RecordAuditInput): Promise<void> {
    await this.prisma.forSchool(input.schoolId).auditLog.create({
      data: {
        schoolId: input.schoolId,
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        before: (input.before ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (input.after ?? undefined) as Prisma.InputJsonValue | undefined,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  }

  async listForSchool(
    schoolId: string,
    options: { action?: string; entityType?: string; limit?: number },
  ) {
    const take = Math.min(Math.max(options.limit ?? 50, 1), 200);
    return this.prisma.forSchool(schoolId).auditLog.findMany({
      where: {
        ...(options.action ? { action: options.action } : {}),
        ...(options.entityType ? { entityType: options.entityType } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }
}
