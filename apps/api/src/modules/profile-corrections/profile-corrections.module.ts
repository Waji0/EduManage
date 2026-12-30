import { Module } from '@nestjs/common';
import { ProfileCorrectionsController } from './profile-corrections.controller.js';
import { ProfileCorrectionsService } from './profile-corrections.service.js';

@Module({
  controllers: [ProfileCorrectionsController],
  providers: [ProfileCorrectionsService],
  exports: [ProfileCorrectionsService],
})
export class ProfileCorrectionsModule {}
