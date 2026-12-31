import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateSubstitutionSchema,
  CreateTimetableSlotSchema,
  type CreateSubstitutionInput,
  type CreateTimetableSlotInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { TimetableService } from './timetable.service.js';

@ApiTags('Timetable')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('timetable')
export class TimetableController {
  constructor(private readonly timetableService: TimetableService) {}

  @Post('slots')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a timetable slot with 3-way server-side clash detection (Admin only)' })
  createSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateTimetableSlotSchema))
    body: CreateTimetableSlotInput,
  ) {
    return this.timetableService.createSlot(user, body);
  }

  @Delete('slots/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Delete a timetable slot (Admin only)' })
  deleteSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.timetableService.deleteSlot(user, id);
  }

  @Get('slots')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'List timetable slots by classSectionId or teacherUserId' })
  listSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Query('classSectionId') classSectionId?: string,
    @Query('teacherUserId') teacherUserId?: string,
  ) {
    return this.timetableService.listSlots(user.schoolId, {
      classSectionId,
      teacherUserId,
    });
  }

  @Get('my-schedule')
  @Roles('TEACHER')
  @ApiOperation({ summary: 'Get logged-in Teacher weekly schedule' })
  getMySchedule(@CurrentUser() user: AuthenticatedUser) {
    return this.timetableService.listSlots(user.schoolId, {
      teacherUserId: user.userId,
    });
  }

  @Get('students/:studentId')
  @Roles('ADMIN', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'Get student weekly timetable (enforces anti-IDOR ParentChildGuard)' })
  getStudentTimetable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
  ) {
    return this.timetableService.getStudentTimetable(user.schoolId, studentId);
  }

  @Post('substitutions')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Assign a clash-checked substitute teacher for a timetable slot (Admin only)' })
  createSubstitution(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateSubstitutionSchema))
    body: CreateSubstitutionInput,
  ) {
    return this.timetableService.createSubstitution(user, body);
  }

  @Get('substitutions')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'List timetable substitutions (optionally filtered by date)' })
  listSubstitutions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('date') date?: string,
  ) {
    return this.timetableService.listSubstitutions(user, date);
  }

  @Delete('substitutions/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Delete a timetable substitution (Admin only)' })
  deleteSubstitution(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.timetableService.deleteSubstitution(user, id);
  }
}
