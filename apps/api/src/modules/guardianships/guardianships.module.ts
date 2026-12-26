import { Module } from '@nestjs/common';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { GuardianshipsController } from './guardianships.controller.js';
import { GuardianshipsService } from './guardianships.service.js';

@Module({
  controllers: [GuardianshipsController],
  providers: [GuardianshipsService, ParentChildGuard],
  exports: [GuardianshipsService, ParentChildGuard],
})
export class GuardianshipsModule {}
