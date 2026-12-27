import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { NotificationChannel } from '@edumanage/shared';
import type { Job } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  NOTIFICATION_ADAPTER,
  type NotificationAdapter,
} from './notification.adapter.js';

export const NOTIFICATIONS_QUEUE = 'notifications';

export interface NotificationJobData {
  deliveryLogId: string;
  schoolId: string;
  channel: NotificationChannel;
  destination: string;
  subject: string;
  body: string;
}

@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_ADAPTER)
    private readonly adapter: NotificationAdapter,
  ) {
    super();
  }

  async process(job: Job<NotificationJobData>): Promise<void> {
    const { deliveryLogId, channel, destination, subject, body } = job.data;
    const attemptNumber = job.attemptsMade + 1;
    const maxAttempts = job.opts.attempts ?? 1;

    try {
      await this.adapter.send({
        channel,
        destination,
        subject,
        body,
      });

      await this.prisma.notificationDeliveryLog.update({
        where: { id: deliveryLogId },
        data: {
          status: 'SENT',
          attempts: attemptNumber,
          lastError: null,
          sentAt: new Date(),
        },
      });
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Unknown delivery error';
      const isFinalAttempt = attemptNumber >= maxAttempts;

      await this.prisma.notificationDeliveryLog.update({
        where: { id: deliveryLogId },
        data: {
          status: isFinalAttempt ? 'FAILED' : 'QUEUED',
          attempts: attemptNumber,
          lastError: errorMessage,
        },
      });

      this.logger.warn(
        `Notification job ${job.id} failed (attempt ${attemptNumber}/${maxAttempts}): ${errorMessage}`,
      );
      throw err;
    }
  }
}
