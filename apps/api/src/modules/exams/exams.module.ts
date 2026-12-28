import { Module } from '@nestjs/common';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { ExamsController } from './exams.controller.js';
import { ExamsService } from './exams.service.js';

@Module({
  controllers: [ExamsController],
  providers: [ExamsService, ParentChildGuard],
  exports: [ExamsService],
})
export class ExamsModule {}
