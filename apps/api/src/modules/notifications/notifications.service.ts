import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { NotificationChannel, NotificationLogDto } from '@edumanage/shared';
import type { Queue } from 'bullmq';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  NOTIFICATIONS_QUEUE,
  type NotificationJobData,
} from './notifications.processor.js';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<NotificationJobData>,
  ) {}

  /**
   * Queues async absence alerts for all VERIFIED guardians of an absent student.
   * Never blocks the teacher's attendance submission HTTP request.
   */
  async queueAbsenceAlert(params: {
    schoolId: string;
    studentId: string;
    studentName: string;
    className: string;
    date: string;
    attendanceRecordId: string;
  }): Promise<number> {
    const db = this.prisma.forSchool(params.schoolId);
    const verifiedLinks = await db.guardianship.findMany({
      where: {
        studentId: params.studentId,
        status: 'VERIFIED',
      },
      include: {
        parent: {
          select: { id: true, fullName: true, phone: true, email: true },
        },
      },
    });

    let queuedCount = 0;
    const subject = `Absence Alert: ${params.studentName} (${params.date})`;
    const body = `${params.studentName} (${params.className}) was marked ABSENT on ${params.date}. If this is unexpected, please contact the school office.`;

    for (const link of verifiedLinks) {
      const targets: Array<{ channel: NotificationChannel; destination: string }> =
        [{ channel: 'IN_APP', destination: link.parent.id }];

      if (link.parent.phone) {
        targets.push({ channel: 'SMS', destination: link.parent.phone });
      }
      if (link.parent.email) {
        targets.push({ channel: 'EMAIL', destination: link.parent.email });
      }

      for (const target of targets) {
        const log = await db.notificationDeliveryLog.create({
          data: {
            schoolId: params.schoolId,
            recipientUserId: link.parent.id,
            studentId: params.studentId,
            attendanceRecordId: params.attendanceRecordId,
            channel: target.channel,
            destination: target.destination,
            template: 'ABSENCE_ALERT',
            payload: {
              studentName: params.studentName,
              className: params.className,
              date: params.date,
              subject,
              body,
            } as Prisma.InputJsonValue,
            status: 'QUEUED',
          },
        });

        await this.queue.add(
          'send-notification',
          {
            deliveryLogId: log.id,
            schoolId: params.schoolId,
            channel: target.channel,
            destination: target.destination,
            subject,
            body,
          },
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: 500,
            removeOnFail: 1000,
          },
        );
        queuedCount += 1;
      }
    }

    return queuedCount;
  }

  /**
   * Queues async overdue fee reminders for all VERIFIED guardians of a student.
   */
  async queueFeeReminder(params: {
    schoolId: string;
    studentId: string;
    studentName: string;
    invoiceNumber: string;
    dueDate: string;
    balanceFormatted: string;
  }): Promise<number> {
    const db = this.prisma.forSchool(params.schoolId);
    const verifiedLinks = await db.guardianship.findMany({
      where: { studentId: params.studentId, status: 'VERIFIED' },
      include: {
        parent: { select: { id: true, phone: true, email: true } },
      },
    });

    let queuedCount = 0;
    const subject = `Fee Reminder: ${params.invoiceNumber} (${params.studentName})`;
    const body = `Friendly reminder: Invoice ${params.invoiceNumber} for ${params.studentName} has an outstanding balance of ${params.balanceFormatted} (due ${params.dueDate}). Please pay online via the EduManage Parent Portal.`;

    for (const link of verifiedLinks) {
      const targets: Array<{ channel: NotificationChannel; destination: string }> =
        [{ channel: 'IN_APP', destination: link.parent.id }];
      if (link.parent.phone) {
        targets.push({ channel: 'SMS', destination: link.parent.phone });
      }
      if (link.parent.email) {
        targets.push({ channel: 'EMAIL', destination: link.parent.email });
      }

      for (const target of targets) {
        const log = await db.notificationDeliveryLog.create({
          data: {
            schoolId: params.schoolId,
            recipientUserId: link.parent.id,
            studentId: params.studentId,
            channel: target.channel,
            destination: target.destination,
            template: 'FEE_REMINDER',
            payload: {
              studentName: params.studentName,
              invoiceNumber: params.invoiceNumber,
              dueDate: params.dueDate,
              subject,
              body,
            } as Prisma.InputJsonValue,
            status: 'QUEUED',
          },
        });

        await this.queue.add(
          'send-notification',
          {
            deliveryLogId: log.id,
            schoolId: params.schoolId,
            channel: target.channel,
            destination: target.destination,
            subject,
            body,
          },
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: 500,
            removeOnFail: 1000,
          },
        );
        queuedCount += 1;
      }
    }

    return queuedCount;
  }

  /**
   * Queues async multi-channel broadcast alerts for HIGH or EMERGENCY school notices.
   */
  async queueNoticeBroadcast(params: {
    schoolId: string;
    noticeId: string;
    title: string;
    body: string;
    priority: 'NORMAL' | 'HIGH' | 'EMERGENCY';
    recipients: Array<{ id: string; phone: string | null; email: string | null }>;
  }): Promise<number> {
    const db = this.prisma.forSchool(params.schoolId);
    const subject =
      params.priority === 'EMERGENCY'
        ? `[EMERGENCY] ${params.title}`
        : params.title;

    let queuedCount = 0;
    for (const user of params.recipients) {
      const targets: Array<{ channel: NotificationChannel; destination: string }> =
        [{ channel: 'IN_APP', destination: user.id }];
      if (user.phone) {
        targets.push({ channel: 'SMS', destination: user.phone });
      }
      if (user.email) {
        targets.push({ channel: 'EMAIL', destination: user.email });
      }

      for (const target of targets) {
        const log = await db.notificationDeliveryLog.create({
          data: {
            schoolId: params.schoolId,
            recipientUserId: user.id,
            channel: target.channel,
            destination: target.destination,
            template:
              params.priority === 'EMERGENCY'
                ? 'EMERGENCY_BROADCAST'
                : 'SCHOOL_NOTICE',
            payload: {
              noticeId: params.noticeId,
              priority: params.priority,
              subject,
              body: params.body,
            } as Prisma.InputJsonValue,
            status: 'QUEUED',
          },
        });

        await this.queue.add(
          'send-notification',
          {
            deliveryLogId: log.id,
            schoolId: params.schoolId,
            channel: target.channel,
            destination: target.destination,
            subject,
            body: params.body,
          },
          {
            priority: params.priority === 'EMERGENCY' ? 1 : 5,
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: 500,
            removeOnFail: 1000,
          },
        );
        queuedCount += 1;
      }
    }
    return queuedCount;
  }

  async listLogs(
    actor: AuthenticatedUser,
    options: { studentId?: string; limit?: number },
  ): Promise<NotificationLogDto[]> {
    const take = Math.min(Math.max(options.limit ?? 50, 1), 200);
    const db = this.prisma.forSchool(actor.schoolId);

    const rows = await db.notificationDeliveryLog.findMany({
      where: {
        ...(actor.role === 'PARENT' ? { recipientUserId: actor.userId } : {}),
        ...(options.studentId ? { studentId: options.studentId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    return rows.map((r) => ({
      id: r.id,
      channel: r.channel,
      destination: r.destination,
      template: r.template,
      status: r.status,
      attempts: r.attempts,
      lastError: r.lastError,
      sentAt: r.sentAt ? r.sentAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      payload: (r.payload as Record<string, unknown>) ?? {},
    }));
  }
}
