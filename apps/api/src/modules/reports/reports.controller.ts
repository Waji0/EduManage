import {
  Body,
  Controller,
  Get,
  Patch,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  DEFAULT_TIMEZONE,
  UpdateSchoolSettingsSchema,
  type UpdateSchoolSettingsInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { getTodayInTimezone } from '../attendance/attendance.service.js';
import { ReportsService } from './reports.service.js';

@ApiTags('Dashboards, Exports & School Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('reports/dashboard')
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT')
  @ApiOperation({ summary: 'Get role-specific live KPI dashboard metrics' })
  getDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.reportsService.getDashboard(user);
  }

  @Get('reports/export/fees.xlsx')
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiOperation({ summary: 'Export fee collection report as Excel (.xlsx)' })
  async exportFeesExcel(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const buffer = await this.reportsService.exportFeesExcel(user.schoolId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="EduManage-Fees-Report.xlsx"',
    );
    res.send(buffer);
  }

  @Get('reports/export/fees.pdf')
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiOperation({ summary: 'Export fee collection summary as printable A4 PDF' })
  async exportFeesPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const buffer = await this.reportsService.exportFeesPdf(user.schoolId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'inline; filename="EduManage-Fees-Report.pdf"',
    );
    res.send(buffer);
  }

  @Get('reports/export/attendance.xlsx')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Export monthly attendance register as Excel (.xlsx)' })
  async exportAttendanceExcel(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
    @Query('month') month?: string,
  ) {
    const targetMonth =
      month ?? getTodayInTimezone(DEFAULT_TIMEZONE).slice(0, 7);
    const buffer = await this.reportsService.exportAttendanceExcel(
      user,
      targetMonth,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="EduManage-Attendance-${targetMonth}.xlsx"`,
    );
    res.send(buffer);
  }

  @Get('reports/export/students.xlsx')
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiOperation({ summary: 'Export students roster as Excel (.xlsx, strips medical flags for Accountant)' })
  async exportStudentsExcel(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const buffer = await this.reportsService.exportStudentsExcel(user);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="EduManage-Students.xlsx"',
    );
    res.send(buffer);
  }

  @Get('school-settings')
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT')
  @ApiOperation({ summary: 'Get school branding & configuration settings' })
  getSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.reportsService.getSchoolSettings(user.schoolId);
  }

  @Patch('school-settings')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Update school branding, contact info & defaulter threshold (Admin only)' })
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(UpdateSchoolSettingsSchema))
    body: UpdateSchoolSettingsInput,
  ) {
    return this.reportsService.updateSchoolSettings(user, body);
  }
}
