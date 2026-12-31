import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  LockThreadInput,
  MessageThreadDto,
  SendMessageInput,
  StartMessageThreadInput,
  ThreadMessageDto,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

type ThreadWithRelations = Prisma.MessageThreadGetPayload<{
  include: {
    student: { select: { admissionNo: true; fullName: true } };
    parent: { select: { id: true; fullName: true } };
    teacher: { select: { id: true; fullName: true } };
    _count: { select: { messages: true } };
  };
}>;

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private mapThread(t: ThreadWithRelations): MessageThreadDto {
    return {
      id: t.id,
      studentId: t.studentId,
      studentName: t.student.fullName,
      admissionNo: t.student.admissionNo,
      parentId: t.parent.id,
      parentName: t.parent.fullName,
      teacherId: t.teacher.id,
      teacherName: t.teacher.fullName,
      subject: t.subject,
      isLocked: t.isLocked,
      messageCount: t._count.messages,
      lastMessageAt: t.updatedAt.toISOString(),
    };
  }

  async startThread(
    actor: AuthenticatedUser,
    input: StartMessageThreadInput,
  ): Promise<MessageThreadDto> {
    const db = this.prisma.forSchool(actor.schoolId);

    const enrollment = await db.studentEnrollment.findFirst({
      where: { studentId: input.studentId, status: 'ENROLLED' },
      select: { classSectionId: true },
    });
    if (!enrollment) {
      throw new NotFoundException('Student does not have an active enrollment');
    }

    let parentUserId: string;
    let teacherUserId: string;

    if (actor.role === 'PARENT') {
      if (!input.teacherUserId) {
        throw new BadRequestException('teacherUserId is required for parents');
      }
      const guardLink = await db.guardianship.findFirst({
        where: {
          parentUserId: actor.userId,
          studentId: input.studentId,
          status: 'VERIFIED',
        },
      });
      if (!guardLink) {
        throw new NotFoundException('Student not found');
      }
      const assigned = await db.teacherAssignment.findFirst({
        where: {
          teacherUserId: input.teacherUserId,
          classSectionId: enrollment.classSectionId,
        },
      });
      if (!assigned) {
        throw new ForbiddenException(
          'You can only message teachers assigned to your child’s class section',
        );
      }
      parentUserId = actor.userId;
      teacherUserId = input.teacherUserId;
    } else if (actor.role === 'TEACHER') {
      if (!input.parentUserId) {
        throw new BadRequestException('parentUserId is required for teachers');
      }
      const assigned = await db.teacherAssignment.findFirst({
        where: {
          teacherUserId: actor.userId,
          classSectionId: enrollment.classSectionId,
        },
      });
      if (!assigned) {
        throw new ForbiddenException(
          'You are not assigned to this student’s class section',
        );
      }
      const guardLink = await db.guardianship.findFirst({
        where: {
          parentUserId: input.parentUserId,
          studentId: input.studentId,
          status: 'VERIFIED',
        },
      });
      if (!guardLink) {
        throw new BadRequestException(
          'Target parent is not a verified guardian of this student',
        );
      }
      parentUserId = input.parentUserId;
      teacherUserId = actor.userId;
    } else {
      throw new ForbiddenException(
        'Only Parents and Teachers can initiate messaging threads',
      );
    }

    const existing = await db.messageThread.findFirst({
      where: {
        studentId: input.studentId,
        parentUserId,
        teacherUserId,
      },
    });

    if (existing) {
      if (existing.isLocked) {
        throw new ForbiddenException(
          'This conversation has been locked by School Administration',
        );
      }
      await db.threadMessage.create({
        data: {
          schoolId: actor.schoolId,
          threadId: existing.id,
          senderUserId: actor.userId,
          body: input.initialMessage,
        },
      });
      const updated = await db.messageThread.update({
        where: { id: existing.id },
        data: { updatedAt: new Date() },
        include: {
          student: { select: { admissionNo: true, fullName: true } },
          parent: { select: { id: true, fullName: true } },
          teacher: { select: { id: true, fullName: true } },
          _count: { select: { messages: true } },
        },
      });
      return this.mapThread(updated);
    }

    const created = await db.messageThread.create({
      data: {
        schoolId: actor.schoolId,
        studentId: input.studentId,
        parentUserId,
        teacherUserId,
        subject: input.subject,
        messages: {
          create: {
            schoolId: actor.schoolId,
            senderUserId: actor.userId,
            body: input.initialMessage,
          },
        },
      },
      include: {
        student: { select: { admissionNo: true, fullName: true } },
        parent: { select: { id: true, fullName: true } },
        teacher: { select: { id: true, fullName: true } },
        _count: { select: { messages: true } },
      },
    });

    return this.mapThread(created);
  }

  async listThreads(actor: AuthenticatedUser): Promise<MessageThreadDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const where: Prisma.MessageThreadWhereInput =
      actor.role === 'PARENT'
        ? { parentUserId: actor.userId }
        : actor.role === 'TEACHER'
          ? { teacherUserId: actor.userId }
          : {};

    const threads = await db.messageThread.findMany({
      where,
      include: {
        student: { select: { admissionNo: true, fullName: true } },
        parent: { select: { id: true, fullName: true } },
        teacher: { select: { id: true, fullName: true } },
        _count: { select: { messages: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    return threads.map((t) => this.mapThread(t));
  }

  async listMessages(
    actor: AuthenticatedUser,
    threadId: string,
  ): Promise<ThreadMessageDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const thread = await db.messageThread.findFirst({
      where: { id: threadId },
    });
    if (!thread) {
      throw new NotFoundException('Message thread not found');
    }
    if (
      actor.role !== 'ADMIN' &&
      thread.parentUserId !== actor.userId &&
      thread.teacherUserId !== actor.userId
    ) {
      throw new NotFoundException('Message thread not found');
    }

    const msgs = await db.threadMessage.findMany({
      where: { threadId },
      include: {
        sender: { select: { fullName: true, role: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return msgs.map((m) => ({
      id: m.id,
      threadId: m.threadId,
      senderUserId: m.senderUserId,
      senderName: m.sender.fullName,
      senderRole: m.sender.role,
      body:
        m.isModeratedHidden && actor.role !== 'ADMIN'
          ? '[Removed by School Administration]'
          : m.body,
      isModeratedHidden: m.isModeratedHidden,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async sendMessage(
    actor: AuthenticatedUser,
    threadId: string,
    input: SendMessageInput,
  ): Promise<ThreadMessageDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const thread = await db.messageThread.findFirst({
      where: { id: threadId },
    });
    if (!thread) {
      throw new NotFoundException('Message thread not found');
    }
    if (
      thread.parentUserId !== actor.userId &&
      thread.teacherUserId !== actor.userId
    ) {
      throw new ForbiddenException('You are not a participant in this thread');
    }
    if (thread.isLocked) {
      throw new ForbiddenException(
        'This conversation has been locked by School Administration',
      );
    }

    const msg = await db.threadMessage.create({
      data: {
        schoolId: actor.schoolId,
        threadId,
        senderUserId: actor.userId,
        body: input.body,
      },
      include: {
        sender: { select: { fullName: true, role: true } },
      },
    });

    await db.messageThread.update({
      where: { id: threadId },
      data: { updatedAt: new Date() },
    });

    return {
      id: msg.id,
      threadId: msg.threadId,
      senderUserId: msg.senderUserId,
      senderName: msg.sender.fullName,
      senderRole: msg.sender.role,
      body: msg.body,
      isModeratedHidden: msg.isModeratedHidden,
      createdAt: msg.createdAt.toISOString(),
    };
  }

  async setThreadLock(
    actor: AuthenticatedUser,
    threadId: string,
    input: LockThreadInput,
  ): Promise<{ id: string; isLocked: boolean }> {
    const db = this.prisma.forSchool(actor.schoolId);
    const thread = await db.messageThread.findFirst({
      where: { id: threadId },
    });
    if (!thread) {
      throw new NotFoundException('Message thread not found');
    }

    const updated = await db.messageThread.update({
      where: { id: threadId },
      data: {
        isLocked: input.isLocked,
        lockedByUserId: input.isLocked ? actor.userId : null,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: input.isLocked
        ? 'MESSAGE_THREAD_LOCKED'
        : 'MESSAGE_THREAD_UNLOCKED',
      entityType: 'MessageThread',
      entityId: threadId,
      after: { isLocked: input.isLocked },
    });

    return { id: updated.id, isLocked: updated.isLocked };
  }

  async hideMessage(
    actor: AuthenticatedUser,
    messageId: string,
  ): Promise<{ id: string; isModeratedHidden: boolean }> {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.threadMessage.findFirst({
      where: { id: messageId },
    });
    if (!existing) {
      throw new NotFoundException('Message not found');
    }

    await db.threadMessage.update({
      where: { id: messageId },
      data: { isModeratedHidden: true, hiddenByUserId: actor.userId },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MESSAGE_MODERATED_HIDDEN',
      entityType: 'ThreadMessage',
      entityId: messageId,
      after: { threadId: existing.threadId },
    });

    return { id: messageId, isModeratedHidden: true };
  }
}
