import { Module } from '@nestjs/common';
import { SchoolSetupController } from './school-setup.controller.js';
import { SchoolSetupService } from './school-setup.service.js';

@Module({
  controllers: [SchoolSetupController],
  providers: [SchoolSetupService],
  exports: [SchoolSetupService],
})
export class SchoolSetupModule {}
