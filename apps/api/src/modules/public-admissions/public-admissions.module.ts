import { Module } from '@nestjs/common';
import { PublicAdmissionsController } from './public-admissions.controller.js';
import { PublicAdmissionsService } from './public-admissions.service.js';

@Module({
  controllers: [PublicAdmissionsController],
  providers: [PublicAdmissionsService],
  exports: [PublicAdmissionsService],
})
export class PublicAdmissionsModule {}
