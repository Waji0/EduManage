import { Module } from '@nestjs/common';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceService } from './attendance.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [AttendanceController],
  providers: [AttendanceService, ParentChildGuard],
  exports: [AttendanceService],
})
export class AttendanceModule {}
