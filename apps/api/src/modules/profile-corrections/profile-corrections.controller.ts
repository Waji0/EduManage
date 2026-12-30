import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateProfileCorrectionSchema,
  ReviewRequestSchema,
  type CreateProfileCorrectionInput,
  type ReviewRequestInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { ProfileCorrectionsService } from './profile-corrections.service.js';

@ApiTags('Parent Profile Correction Queue')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('profile-corrections')
export class ProfileCorrectionsController {
  constructor(
    private readonly profileCorrectionsService: ProfileCorrectionsService,
  ) {}

  @Post('students/:studentId')
  @UseGuards(ParentChildGuard)
  @Roles('PARENT')
  @ApiOperation({ summary: 'Submit a student profile correction request (Parent)' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Body(new ZodValidationPipe(CreateProfileCorrectionSchema))
    body: CreateProfileCorrectionInput,
  ) {
    return this.profileCorrectionsService.create(user, studentId, body);
  }

  @Get()
  @Roles('ADMIN', 'PARENT')
  @ApiOperation({ summary: 'List profile correction requests (Parent own / Admin school-wide queue)' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.profileCorrectionsService.list(user);
  }

  @Patch(':id/review')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Approve or reject a parent profile correction (Admin only)' })
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReviewRequestSchema)) body: ReviewRequestInput,
  ) {
    return this.profileCorrectionsService.review(user, id, body);
  }
}
