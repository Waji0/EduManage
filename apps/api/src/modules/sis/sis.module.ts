import { Module } from '@nestjs/common';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { DocumentsController } from './documents.controller.js';
import { SisController } from './sis.controller.js';
import { SisService } from './sis.service.js';

@Module({
  controllers: [SisController, DocumentsController],
  providers: [SisService, ParentChildGuard],
  exports: [SisService],
})
export class SisModule {}
