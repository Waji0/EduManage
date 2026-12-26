import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateAcademicYearSchema,
  CreateCalendarEventSchema,
  CreateClassSectionSchema,
  CreateStaffSchema,
  CreateSubjectSchema,
  CreateTeacherAssignmentSchema,
  type CreateAcademicYearInput,
  type CreateCalendarEventInput,
  type CreateClassSectionInput,
  type CreateStaffInput,
  type CreateSubjectInput,
  type CreateTeacherAssignmentInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { SchoolSetupService } from './school-setup.service.js';

@ApiTags('School Setup & Calendar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('school-setup')
export class SchoolSetupController {
  constructor(private readonly service: SchoolSetupService) {}

  @Get('academic-years')
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT')
  @ApiOperation({ summary: 'List academic years for the current school' })
  listAcademicYears(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listAcademicYears(user.schoolId);
  }

  @Post('academic-years')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create an academic year (Admin only)' })
  createAcademicYear(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateAcademicYearSchema))
    body: CreateAcademicYearInput,
  ) {
    return this.service.createAcademicYear(user, body);
  }

  @Patch('academic-years/:id/set-current')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Mark an academic year as current (Admin only)' })
  setCurrentAcademicYear(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.service.setCurrentAcademicYear(user, id);
  }

  @Get('calendar')
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT')
  @ApiOperation({ summary: 'List school holidays and calendar events' })
  listCalendar(
    @CurrentUser() user: AuthenticatedUser,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.service.listCalendarEvents(user.schoolId, academicYearId);
  }

  @Post('calendar')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a holiday or calendar event (Admin only)' })
  createCalendarEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateCalendarEventSchema))
    body: CreateCalendarEventInput,
  ) {
    return this.service.createCalendarEvent(user, body);
  }

  @Delete('calendar/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Delete a calendar event (Admin only)' })
  deleteCalendarEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.service.deleteCalendarEvent(user, id);
  }

  @Get('classes')
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT')
  @ApiOperation({ summary: 'List class sections with capacity and enrollment count' })
  listClasses(
    @CurrentUser() user: AuthenticatedUser,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.service.listClasses(user.schoolId, academicYearId);
  }

  @Post('classes')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a class section with capacity limit (Admin only)' })
  createClassSection(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateClassSectionSchema))
    body: CreateClassSectionInput,
  ) {
    return this.service.createClassSection(user, body);
  }

  @Get('subjects')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'List subjects (core, elective, co-scholastic)' })
  listSubjects(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listSubjects(user.schoolId);
  }

  @Post('subjects')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a subject (Admin only)' })
  createSubject(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateSubjectSchema)) body: CreateSubjectInput,
  ) {
    return this.service.createSubject(user, body);
  }

  @Get('staff')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'List staff directory (Admin only)' })
  listStaff(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listStaff(user.schoolId);
  }

  @Post('staff')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a staff user + StaffProfile (Admin only)' })
  createStaff(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateStaffSchema)) body: CreateStaffInput,
  ) {
    return this.service.createStaff(user, body);
  }

  @Get('teacher-assignments')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'List Class Teacher and Subject Teacher assignments' })
  listTeacherAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.service.listTeacherAssignments(user, academicYearId);
  }

  @Post('teacher-assignments')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Assign a Class Teacher or Subject Teacher (Admin only)' })
  createTeacherAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateTeacherAssignmentSchema))
    body: CreateTeacherAssignmentInput,
  ) {
    return this.service.createTeacherAssignment(user, body);
  }

  @Delete('teacher-assignments/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Remove a teacher assignment (Admin only)' })
  deleteTeacherAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.service.deleteTeacherAssignment(user, id);
  }
}
