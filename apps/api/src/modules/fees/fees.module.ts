import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { FeesController } from './fees.controller.js';
import { FeesService } from './fees.service.js';
import {
  PAYMENT_GATEWAY_ADAPTER,
  StripeOrMockPaymentAdapter,
} from './payment-gateway.adapter.js';

@Module({
  imports: [NotificationsModule],
  controllers: [FeesController],
  providers: [
    FeesService,
    {
      provide: PAYMENT_GATEWAY_ADAPTER,
      useClass: StripeOrMockPaymentAdapter,
    },
  ],
  exports: [FeesService],
})
export class FeesModule {}
