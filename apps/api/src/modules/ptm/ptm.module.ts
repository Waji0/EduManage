import { Module } from '@nestjs/common';
import { PtmController } from './ptm.controller.js';
import { PtmService } from './ptm.service.js';

@Module({
  controllers: [PtmController],
  providers: [PtmService],
  exports: [PtmService],
})
export class PtmModule {}
