import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CreateGuardianshipSchema,
  GuardianshipStatusSchema,
  RecoverParentPhoneSchema,
  type CreateGuardianshipInput,
  type RecoverParentPhoneInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { GuardianshipsService } from './guardianships.service.js';

@ApiTags('Guardianships & Student Scope')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class GuardianshipsController {
  constructor(private readonly guardianshipsService: GuardianshipsService) {}

  @Get('guardianships')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'List guardianships for current school (Admin only)' })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: string,
  ) {
    const parsedStatus = status
      ? GuardianshipStatusSchema.safeParse(status).data
      : undefined;
    return this.guardianshipsService.list(user.schoolId, parsedStatus);
  }

  @Post('guardianships')
  @Roles('ADMIN', 'PARENT')
  @ApiOperation({ summary: 'Create a guardianship link (Admin=VERIFIED, Parent=PENDING)' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateGuardianshipSchema))
    body: CreateGuardianshipInput,
    @Req() req: Request,
  ) {
    return this.guardianshipsService.create(user, body, req.ip ?? null);
  }

  @Patch('guardianships/:id/verify')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Verify a pending guardianship link (Admin only)' })
  async verify(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.guardianshipsService.verify(user, id, req.ip ?? null);
  }

  @Patch('guardianships/:id/revoke')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Revoke a guardianship link (Admin only)' })
  async revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.guardianshipsService.revoke(user, id, req.ip ?? null);
  }

  @Patch('guardianships/parents/:parentUserId/phone')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Admin-assisted parent phone recovery with audit trail' })
  async recoverPhone(
    @CurrentUser() user: AuthenticatedUser,
    @Param('parentUserId') parentUserId: string,
    @Body(new ZodValidationPipe(RecoverParentPhoneSchema))
    body: RecoverParentPhoneInput,
    @Req() req: Request,
  ) {
    return this.guardianshipsService.recoverParentPhone(
      user,
      parentUserId,
      body,
      req.ip ?? null,
    );
  }

  @Get('students/:studentId/summary')
  @Roles('ADMIN', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'Get student summary (enforces anti-IDOR ParentChildGuard)' })
  async getStudentSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
  ) {
    return this.guardianshipsService.getStudentSummary(user.schoolId, studentId);
  }
}
