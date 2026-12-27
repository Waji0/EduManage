import { Module } from '@nestjs/common';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { HomeworkController } from './homework.controller.js';
import { HomeworkService } from './homework.service.js';

@Module({
  controllers: [HomeworkController],
  providers: [HomeworkService, ParentChildGuard],
  exports: [HomeworkService],
})
export class HomeworkModule {}
