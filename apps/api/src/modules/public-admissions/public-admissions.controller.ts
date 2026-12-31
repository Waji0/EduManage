import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  PublicEnquirySchema,
  type PublicEnquiryInput,
} from '@edumanage/shared';
import { Public } from '../../common/decorators/public.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PublicAdmissionsService } from './public-admissions.service.js';

@ApiTags('Public Online Admissions')
@Controller('public')
export class PublicAdmissionsController {
  constructor(
    private readonly publicAdmissionsService: PublicAdmissionsService,
  ) {}

  @Get('schools/:code')
  @Public()
  @ApiOperation({ summary: 'Fetch public school info and open grades by school code' })
  getSchool(@Param('code') code: string) {
    return this.publicAdmissionsService.getPublicSchoolInfo(code);
  }

  @Post('enquiries')
  @Public()
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Submit a public online admission enquiry into the school CRM pipeline' })
  submitEnquiry(
    @Body(new ZodValidationPipe(PublicEnquirySchema)) body: PublicEnquiryInput,
  ) {
    return this.publicAdmissionsService.submitPublicEnquiry(body);
  }
}
