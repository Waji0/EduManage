import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_TIMEZONE,
  type CreateHomeworkInput,
  type HomeworkEntryDto,
} from '@edumanage/shared';
import {
  STORAGE_ADAPTER,
  type StorageAdapter,
} from '../../common/storage/storage.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { getTodayInTimezone } from '../attendance/attendance.service.js';
import { AuditService } from '../audit/audit.service.js';

type HomeworkWithRelations = Prisma.HomeworkEntryGetPayload<{
  include: {
    classSection: { select: { id: true; gradeName: true; sectionName: true } };
    subject: { select: { id: true; code: true; name: true } };
    teacher: { select: { id: true; fullName: true } };
  };
}>;

const HOMEWORK_ATTACHMENT_ROUTE = '/api/homework/:id/attachment';

@Injectable()
export class HomeworkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(STORAGE_ADAPTER)
    private readonly storage: StorageAdapter,
  ) {}

  private mapEntry(entry: HomeworkWithRelations): HomeworkEntryDto {
    return {
      id: entry.id,
      academicYearId: entry.academicYearId,
      assignedDate: entry.assignedDate.toISOString().slice(0, 10),
      dueDate: entry.dueDate.toISOString().slice(0, 10),
      title: entry.title,
      instructions: entry.instructions,
      classSection: entry.classSection,
      subject: entry.subject,
      teacher: entry.teacher,
      attachment:
        entry.attachmentKey &&
        entry.attachmentName &&
        entry.attachmentMimeType &&
        entry.attachmentSizeBytes !== null
          ? {
              name: entry.attachmentName,
              mimeType: entry.attachmentMimeType,
              sizeBytes: entry.attachmentSizeBytes,
              signedDownloadUrl: this.storage.createSignedDownloadUrl(
                entry.id,
                300,
                HOMEWORK_ATTACHMENT_ROUTE,
              ),
            }
          : null,
      createdAt: entry.createdAt.toISOString(),
    };
  }

  async create(
    actor: AuthenticatedUser,
    input: CreateHomeworkInput,
    attachment?: Express.Multer.File,
  ): Promise<HomeworkEntryDto> {
    const db = this.prisma.forSchool(actor.schoolId);

    if (actor.role === 'TEACHER') {
      const assignment = await db.teacherAssignment.findFirst({
        where: {
          teacherUserId: actor.userId,
          classSectionId: input.classSectionId,
        },
      });
      if (!assignment) {
        throw new ForbiddenException(
          'You are not assigned to post homework for this class section',
        );
      }
    }

    const [section, subject] = await Promise.all([
      db.classSection.findFirst({ where: { id: input.classSectionId } }),
      db.subject.findFirst({ where: { id: input.subjectId } }),
    ]);

    if (!section) {
      throw new NotFoundException('Class section not found');
    }
    if (!subject) {
      throw new NotFoundException('Subject not found');
    }

    const assignedDateStr =
      input.assignedDate ?? getTodayInTimezone(DEFAULT_TIMEZONE);
    if (input.dueDate < assignedDateStr) {
      throw new BadRequestException('dueDate must be on or after assignedDate');
    }

    let attachmentKey: string | null = null;
    if (attachment) {
      attachmentKey = await this.storage.putObject({
        schoolId: actor.schoolId,
        originalName: attachment.originalname,
        buffer: attachment.buffer,
      });
    }

    const created = await db.homeworkEntry.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: section.academicYearId,
        classSectionId: section.id,
        subjectId: subject.id,
        teacherUserId: actor.userId,
        assignedDate: new Date(`${assignedDateStr}T00:00:00.000Z`),
        dueDate: new Date(`${input.dueDate}T00:00:00.000Z`),
        title: input.title,
        instructions: input.instructions,
        attachmentKey,
        attachmentName: attachment?.originalname ?? null,
        attachmentMimeType: attachment?.mimetype ?? null,
        attachmentSizeBytes: attachment?.size ?? null,
      },
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true } },
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'HOMEWORK_POSTED',
      entityType: 'HomeworkEntry',
      entityId: created.id,
      after: {
        classSectionId: section.id,
        subjectId: subject.id,
        title: created.title,
        dueDate: input.dueDate,
        hasAttachment: attachmentKey !== null,
      },
    });

    return this.mapEntry(created);
  }

  async list(
    actor: AuthenticatedUser,
    filters: { classSectionId?: string; subjectId?: string },
  ): Promise<HomeworkEntryDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    let classSectionFilter: Prisma.HomeworkEntryWhereInput['classSectionId'] =
      filters.classSectionId;

    if (actor.role === 'TEACHER') {
      const assignments = await db.teacherAssignment.findMany({
        where: { teacherUserId: actor.userId },
        select: { classSectionId: true },
      });
      const allowedIds = assignments.map((a) => a.classSectionId);
      const target = filters.classSectionId
        ? allowedIds.filter((id) => id === filters.classSectionId)
        : allowedIds;
      classSectionFilter = { in: target };
    }

    const entries = await db.homeworkEntry.findMany({
      where: {
        ...(classSectionFilter !== undefined
          ? { classSectionId: classSectionFilter }
          : {}),
        ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
      },
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true } },
      },
      orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });

    return entries.map((e) => this.mapEntry(e));
  }

  async listForStudent(
    schoolId: string,
    studentId: string,
    subjectId?: string,
  ): Promise<HomeworkEntryDto[]> {
    const db = this.prisma.forSchool(schoolId);
    const enrollment = await db.studentEnrollment.findFirst({
      where: { studentId, status: 'ENROLLED' },
      orderBy: { createdAt: 'desc' },
    });
    if (!enrollment) {
      return [];
    }

    const entries = await db.homeworkEntry.findMany({
      where: {
        classSectionId: enrollment.classSectionId,
        ...(subjectId ? { subjectId } : {}),
      },
      include: {
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: { select: { id: true, code: true, name: true } },
        teacher: { select: { id: true, fullName: true } },
      },
      orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
      take: 30,
    });

    return entries.map((e) => this.mapEntry(e));
  }

  async delete(actor: AuthenticatedUser, id: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.homeworkEntry.findFirst({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Homework entry not found');
    }

    if (actor.role === 'TEACHER' && existing.teacherUserId !== actor.userId) {
      throw new ForbiddenException(
        'Teachers can only delete their own homework entries',
      );
    }

    await this.prisma.homeworkEntry.delete({ where: { id: existing.id } });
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
      action: 'HOMEWORK_DELETED',
      entityType: 'HomeworkEntry',
      entityId: existing.id,
      before: { title: existing.title },
    });

    return { deleted: true };
  }

  async downloadSignedAttachment(homeworkId: string, exp: string, sig: string) {
    if (!this.storage.verifySignedDownload(homeworkId, exp, sig)) {
      throw new ForbiddenException('Signed attachment link is invalid or expired');
    }

    const entry = await this.prisma.homeworkEntry.findUnique({
      where: { id: homeworkId },
    });
    if (!entry?.attachmentKey || !entry.attachmentMimeType) {
      throw new NotFoundException('Attachment not found');
    }

    const buffer = await this.storage.readObject(entry.attachmentKey);
    return {
      buffer,
      mimeType: entry.attachmentMimeType,
      name: entry.attachmentName ?? 'homework-attachment',
    };
  }
}
