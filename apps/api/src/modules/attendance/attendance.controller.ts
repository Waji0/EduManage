import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AttendanceModeSchema,
  DEFAULT_TIMEZONE,
  MarkAttendanceSchema,
  type MarkAttendanceInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { AttendanceService, getTodayInTimezone } from './attendance.service.js';

@ApiTags('Attendance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('sheet')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Get pre-filled attendance sheet for a class section and date' })
  getSheet(
    @CurrentUser() user: AuthenticatedUser,
    @Query('classSectionId') classSectionId?: string,
    @Query('date') date?: string,
    @Query('mode') mode?: string,
    @Query('periodLabel') periodLabel?: string,
  ) {
    if (!classSectionId) {
      throw new BadRequestException('classSectionId query parameter is required');
    }
    const targetDate = date ?? getTodayInTimezone(DEFAULT_TIMEZONE);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      throw new BadRequestException('date must be in YYYY-MM-DD format');
    }
    const parsedMode = mode
      ? AttendanceModeSchema.safeParse(mode).data
      : 'DAILY';

    return this.attendanceService.getSheet(user, {
      classSectionId,
      date: targetDate,
      mode: parsedMode ?? 'DAILY',
      periodLabel,
    });
  }

  @Post('mark')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Submit or update class attendance and queue async absence alerts' })
  markAttendance(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(MarkAttendanceSchema))
    body: MarkAttendanceInput,
  ) {
    return this.attendanceService.markAttendance(user, body);
  }

  @Get('reports/monthly')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Monthly attendance percentage & configurable defaulter (<75%) report' })
  getMonthlyReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query('classSectionId') classSectionId?: string,
    @Query('month') month?: string,
    @Query('threshold') threshold?: string,
  ) {
    if (!classSectionId) {
      throw new BadRequestException('classSectionId query parameter is required');
    }
    const targetMonth =
      month ?? getTodayInTimezone(DEFAULT_TIMEZONE).slice(0, 7);
    const parsedThreshold = threshold ? Number.parseFloat(threshold) : 75;

    return this.attendanceService.getMonthlyReport(user, {
      classSectionId,
      month: targetMonth,
      threshold: Number.isNaN(parsedThreshold) ? 75 : parsedThreshold,
    });
  }

  @Get('students/:studentId')
  @Roles('ADMIN', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'Get student attendance summary & history (enforces anti-IDOR)' })
  getStudentHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
  ) {
    return this.attendanceService.getStudentHistory(user.schoolId, studentId);
  }
}
