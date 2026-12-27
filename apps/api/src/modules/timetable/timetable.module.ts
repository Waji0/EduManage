import { Module } from '@nestjs/common';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { TimetableController } from './timetable.controller.js';
import { TimetableService } from './timetable.service.js';

@Module({
  controllers: [TimetableController],
  providers: [TimetableService, ParentChildGuard],
  exports: [TimetableService],
})
export class TimetableModule {}
