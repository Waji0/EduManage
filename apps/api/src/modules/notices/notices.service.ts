import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateNoticeInput, NoticeDto } from '@edumanage/shared';
import {
  STORAGE_ADAPTER,
  type StorageAdapter,
} from '../../common/storage/storage.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

const NOTICE_ATTACHMENT_ROUTE = '/api/notices/:id/attachment';

type NoticeWithRelations = Prisma.NoticeGetPayload<{
  include: {
    classSection: { select: { id: true; gradeName: true; sectionName: true } };
    author: { select: { id: true; fullName: true; role: true } };
    acknowledgements: { select: { userId: true } };
  };
}>;

@Injectable()
export class NoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    @Inject(STORAGE_ADAPTER)
    private readonly storage: StorageAdapter,
  ) {}

  private mapNotice(n: NoticeWithRelations, viewerUserId: string): NoticeDto {
    return {
      id: n.id,
      title: n.title,
      body: n.body,
      priority: n.priority,
      audience: n.audience,
      classSection: n.classSection,
      author: n.author,
      attachment:
        n.attachmentKey &&
        n.attachmentName &&
        n.attachmentMimeType &&
        n.attachmentSizeBytes !== null
          ? {
              name: n.attachmentName,
              mimeType: n.attachmentMimeType,
              sizeBytes: n.attachmentSizeBytes,
              signedDownloadUrl: this.storage.createSignedDownloadUrl(
                n.id,
                300,
                NOTICE_ATTACHMENT_ROUTE,
              ),
            }
          : null,
      publishedAt: n.publishedAt.toISOString(),
      expiresAt: n.expiresAt ? n.expiresAt.toISOString().slice(0, 10) : null,
      acknowledgedByMe: n.acknowledgements.some(
        (a) => a.userId === viewerUserId,
      ),
      acknowledgementCount: n.acknowledgements.length,
    };
  }

  async create(
    actor: AuthenticatedUser,
    input: CreateNoticeInput,
    attachment?: Express.Multer.File,
  ): Promise<{ notice: NoticeDto; queuedAlertsCount: number }> {
    if (input.priority === 'EMERGENCY' && actor.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only School Admin can publish EMERGENCY broadcasts',
      );
    }

    const db = this.prisma.forSchool(actor.schoolId);

    if (actor.role === 'TEACHER') {
      if (input.audience !== 'CLASS_SECTION' || !input.classSectionId) {
        throw new ForbiddenException(
          'Teachers can only publish class-level notices for assigned sections',
        );
      }
      const assigned = await db.teacherAssignment.findFirst({
        where: {
          teacherUserId: actor.userId,
          classSectionId: input.classSectionId,
        },
      });
      if (!assigned) {
        throw new ForbiddenException(
          'You are not assigned to this class section',
        );
      }
    }

    if (actor.role === 'ACCOUNTANT' && input.audience === 'TEACHERS') {
      throw new ForbiddenException(
        'Accountants can only publish fee/general notices to Parents or All',
      );
    }

    let attachmentKey: string | null = null;
    if (attachment) {
      attachmentKey = await this.storage.putObject({
        schoolId: actor.schoolId,
        originalName: attachment.originalname,
        buffer: attachment.buffer,
      });
    }

    const created = await db.notice.create({
      data: {
        schoolId: actor.schoolId,
        title: input.title,
        body: input.body,
        priority: input.priority,
        audience: input.audience,
        classSectionId:
          input.audience === 'CLASS_SECTION'
            ? (input.classSectionId ?? null)
            : null,
        authorUserId: actor.userId,
        attachmentKey,
        attachmentName: attachment?.originalname ?? null,
        attachmentMimeType: attachment?.mimetype ?? null,
        attachmentSizeBytes: attachment?.size ?? null,
        expiresAt: input.expiresAt
          ? new Date(`${input.expiresAt}T00:00:00.000Z`)
          : null,
      },
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        author: { select: { id: true, fullName: true, role: true } },
        acknowledgements: { select: { userId: true } },
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action:
        input.priority === 'EMERGENCY'
          ? 'EMERGENCY_BROADCAST_PUBLISHED'
          : 'NOTICE_PUBLISHED',
      entityType: 'Notice',
      entityId: created.id,
      after: {
        title: created.title,
        priority: created.priority,
        audience: created.audience,
      },
    });

    // Fan out BullMQ multi-channel notifications for HIGH & EMERGENCY notices
    let queuedAlertsCount = 0;
    if (input.priority === 'HIGH' || input.priority === 'EMERGENCY') {
      const recipients = await this.resolveAudienceUsers(
        actor.schoolId,
        input.audience,
        input.classSectionId ?? null,
      );
      queuedAlertsCount = await this.notificationsService.queueNoticeBroadcast({
        schoolId: actor.schoolId,
        noticeId: created.id,
        title: created.title,
        body: created.body,
        priority: created.priority,
        recipients,
      });
    }

    return {
      notice: this.mapNotice(created, actor.userId),
      queuedAlertsCount,
    };
  }

  private async resolveAudienceUsers(
    schoolId: string,
    audience: CreateNoticeInput['audience'],
    classSectionId: string | null,
  ): Promise<Array<{ id: string; phone: string | null; email: string | null }>> {
    const db = this.prisma.forSchool(schoolId);

    if (audience === 'CLASS_SECTION' && classSectionId) {
      const enrollments = await db.studentEnrollment.findMany({
        where: { classSectionId, status: 'ENROLLED' },
        select: { studentId: true },
      });
      const studentIds = enrollments.map((e) => e.studentId);
      const links = await db.guardianship.findMany({
        where: { studentId: { in: studentIds }, status: 'VERIFIED' },
        include: {
          parent: { select: { id: true, phone: true, email: true } },
        },
      });
      const unique = new Map(links.map((l) => [l.parent.id, l.parent]));
      return [...unique.values()];
    }

    const roleFilter =
      audience === 'PARENTS'
        ? 'PARENT'
        : audience === 'TEACHERS'
          ? 'TEACHER'
          : audience === 'ACCOUNTANTS'
            ? 'ACCOUNTANT'
            : undefined;

    return db.user.findMany({
      where: {
        isActive: true,
        ...(roleFilter ? { role: roleFilter } : {}),
      },
      select: { id: true, phone: true, email: true },
    });
  }

  async listForUser(actor: AuthenticatedUser): Promise<NoticeDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    let where: Prisma.NoticeWhereInput = {};

    if (actor.role === 'PARENT') {
      const links = await db.guardianship.findMany({
        where: { parentUserId: actor.userId, status: 'VERIFIED' },
        select: { studentId: true },
      });
      const enrollments = await db.studentEnrollment.findMany({
        where: {
          studentId: { in: links.map((l) => l.studentId) },
          status: 'ENROLLED',
        },
        select: { classSectionId: true },
      });
      const classIds = enrollments.map((e) => e.classSectionId);
      where = {
        OR: [
          { audience: 'ALL' },
          { audience: 'PARENTS' },
          { audience: 'CLASS_SECTION', classSectionId: { in: classIds } },
        ],
      };
    } else if (actor.role === 'TEACHER') {
      const assignments = await db.teacherAssignment.findMany({
        where: { teacherUserId: actor.userId },
        select: { classSectionId: true },
      });
      const classIds = assignments.map((a) => a.classSectionId);
      where = {
        OR: [
          { audience: 'ALL' },
          { audience: 'TEACHERS' },
          { audience: 'CLASS_SECTION', classSectionId: { in: classIds } },
        ],
      };
    } else if (actor.role === 'ACCOUNTANT') {
      where = {
        OR: [{ audience: 'ALL' }, { audience: 'ACCOUNTANTS' }],
      };
    }

    const notices = await db.notice.findMany({
      where,
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        author: { select: { id: true, fullName: true, role: true } },
        acknowledgements: { select: { userId: true } },
      },
      orderBy: [{ priority: 'desc' }, { publishedAt: 'desc' }],
      take: 40,
    });

    return notices.map((n) => this.mapNotice(n, actor.userId));
  }

  async acknowledge(actor: AuthenticatedUser, noticeId: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const notice = await db.notice.findFirst({ where: { id: noticeId } });
    if (!notice) throw new NotFoundException('Notice not found');

    await this.prisma.noticeAcknowledgement.upsert({
      where: {
        schoolId_noticeId_userId: {
          schoolId: actor.schoolId,
          noticeId: notice.id,
          userId: actor.userId,
        },
      },
      update: {},
      create: {
        schoolId: actor.schoolId,
        noticeId: notice.id,
        userId: actor.userId,
      },
    });

    return { acknowledged: true, noticeId: notice.id };
  }

  async delete(actor: AuthenticatedUser, noticeId: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.notice.findFirst({ where: { id: noticeId } });
    if (!existing) throw new NotFoundException('Notice not found');

    if (actor.role !== 'ADMIN' && existing.authorUserId !== actor.userId) {
      throw new ForbiddenException('You can only delete your own notices');
    }

    await this.prisma.notice.delete({ where: { id: existing.id } });
    if (existing.attachmentKey) {
      try {
        await this.storage.deleteObject(existing.attachmentKey);
      } catch {
        // Ignore missing file on disk
      }
    }

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'NOTICE_DELETED',
      entityType: 'Notice',
      entityId: existing.id,
      before: { title: existing.title },
    });

    return { deleted: true };
  }

  async downloadSignedAttachment(noticeId: string, exp: string, sig: string) {
    if (!this.storage.verifySignedDownload(noticeId, exp, sig)) {
      throw new ForbiddenException('Signed attachment link is invalid or expired');
    }

    const notice = await this.prisma.notice.findUnique({
      where: { id: noticeId },
    });
    if (!notice?.attachmentKey || !notice.attachmentMimeType) {
      throw new NotFoundException('Attachment not found');
    }

    const buffer = await this.storage.readObject(notice.attachmentKey);
    return {
      buffer,
      mimeType: notice.attachmentMimeType,
      name: notice.attachmentName ?? 'notice-attachment',
    };
  }
}
