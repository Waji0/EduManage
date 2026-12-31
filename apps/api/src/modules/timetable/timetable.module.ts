import { Module } from '@nestjs/common';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { TimetableController } from './timetable.controller.js';
import { TimetableService } from './timetable.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [TimetableController],
  providers: [TimetableService, ParentChildGuard],
  exports: [TimetableService],
})
export class TimetableModule {}
