import { Injectable, Logger } from '@nestjs/common';
import type { NotificationChannel } from '@edumanage/shared';

export const NOTIFICATION_ADAPTER = Symbol('NOTIFICATION_ADAPTER');

export interface SendNotificationPayload {
  channel: NotificationChannel;
  destination: string;
  subject: string;
  body: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationAdapter {
  send(payload: SendNotificationPayload): Promise<void>;
}

/**
 * Local development adapter that logs every outgoing notification cleanly.
 * Swap via NOTIFICATION_ADAPTER DI token for Resend / WhatsApp Cloud / SMS in production.
 */
@Injectable()
export class ConsoleNotificationAdapter implements NotificationAdapter {
  private readonly logger = new Logger(ConsoleNotificationAdapter.name);

  async send(payload: SendNotificationPayload): Promise<void> {
    this.logger.log(
      `[DEV NOTIFICATION][${payload.channel}] To=${payload.destination} Subject="${payload.subject}" Body="${payload.body}"`,
    );
    await Promise.resolve();
  }
}
