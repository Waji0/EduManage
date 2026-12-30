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
  CreateLeaveRequestSchema,
  ReviewRequestSchema,
  type CreateLeaveRequestInput,
  type ReviewRequestInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { LeavesService } from './leaves.service.js';

@ApiTags('Student Leave Applications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('leaves')
export class LeavesController {
  constructor(private readonly leavesService: LeavesService) {}

  @Post('students/:studentId')
  @UseGuards(ParentChildGuard)
  @Roles('PARENT')
  @ApiOperation({ summary: 'Submit a leave application for a verified child (Parent)' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Body(new ZodValidationPipe(CreateLeaveRequestSchema))
    body: CreateLeaveRequestInput,
  ) {
    return this.leavesService.create(user, studentId, body);
  }

  @Get()
  @Roles('ADMIN', 'TEACHER', 'PARENT')
  @ApiOperation({ summary: 'List leave requests scoped to role (Parent children / Teacher homeroom / Admin all)' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.leavesService.list(user);
  }

  @Patch(':id/review')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Approve or reject a leave request (assigned Class Teacher or Admin)' })
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReviewRequestSchema)) body: ReviewRequestInput,
  ) {
    return this.leavesService.review(user, id, body);
  }
}
