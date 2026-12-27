import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  ConsoleNotificationAdapter,
  NOTIFICATION_ADAPTER,
} from './notification.adapter.js';
import { NotificationsController } from './notifications.controller.js';
import {
  NOTIFICATIONS_QUEUE,
  NotificationsProcessor,
} from './notifications.processor.js';
import { NotificationsService } from './notifications.service.js';

function parseRedisConnection(redisUrl: string) {
  const parsed = new URL(redisUrl);
  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
    ...(parsed.password ? { password: parsed.password } : {}),
  };
}

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redisUrl =
          configService.get<string>('REDIS_URL') ?? 'redis://localhost:6379';
        return {
          connection: parseRedisConnection(redisUrl),
        };
      },
    }),
    BullModule.registerQueue({
      name: NOTIFICATIONS_QUEUE,
    }),
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsProcessor,
    {
      provide: NOTIFICATION_ADAPTER,
      useClass: ConsoleNotificationAdapter,
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
