import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CreateExamPaperSchema,
  CreateExamTermSchema,
  CreateGradingSchemeSchema,
  UpsertMarksSchema,
  type CreateExamPaperInput,
  type CreateExamTermInput,
  type CreateGradingSchemeInput,
  type UpsertMarksInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { ExamsService } from './exams.service.js';

@ApiTags('Examinations, Gradebook & Report Cards')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('exams')
export class ExamsController {
  constructor(private readonly examsService: ExamsService) {}

  @Get('grading-schemes')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'List grading schemes for the current school' })
  listGradingSchemes(@CurrentUser() user: AuthenticatedUser) {
    return this.examsService.listGradingSchemes(user.schoolId);
  }

  @Post('grading-schemes')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a configurable grading scheme (Admin only)' })
  createGradingScheme(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateGradingSchemeSchema))
    body: CreateGradingSchemeInput,
  ) {
    return this.examsService.createGradingScheme(user, body);
  }

  @Get('terms')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'List exam terms' })
  listTerms(@CurrentUser() user: AuthenticatedUser) {
    return this.examsService.listExamTerms(user.schoolId);
  }

  @Post('terms')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create an exam term (Admin only)' })
  createTerm(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateExamTermSchema))
    body: CreateExamTermInput,
  ) {
    return this.examsService.createExamTerm(user, body);
  }

  @Post('terms/:termId/papers')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Add a class/subject exam paper to an exam term (Admin only)' })
  createPaper(
    @CurrentUser() user: AuthenticatedUser,
    @Param('termId') termId: string,
    @Body(new ZodValidationPipe(CreateExamPaperSchema))
    body: CreateExamPaperInput,
  ) {
    return this.examsService.createExamPaper(user, termId, body);
  }

  @Get('papers')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'List exam papers (Teachers see only assigned class/subject papers)' })
  listPapers(
    @CurrentUser() user: AuthenticatedUser,
    @Query('termId') termId?: string,
  ) {
    return this.examsService.listPapers(user, termId);
  }

  @Get('papers/:paperId/marks')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Get pre-populated marks entry sheet for an exam paper' })
  getMarkSheet(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paperId') paperId: string,
  ) {
    return this.examsService.getMarkSheet(user, paperId);
  }

  @Post('papers/:paperId/marks')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Save marks (validates maxMarks, AB/EX, assigned teacher & lock state)' })
  upsertMarks(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paperId') paperId: string,
    @Body(new ZodValidationPipe(UpsertMarksSchema)) body: UpsertMarksInput,
  ) {
    return this.examsService.upsertMarks(user, paperId, body);
  }

  @Patch('papers/:paperId/submit')
  @Roles('ADMIN', 'TEACHER')
  @ApiOperation({ summary: 'Submit paper for Admin approval (locks teacher edits)' })
  submitPaper(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paperId') paperId: string,
  ) {
    return this.examsService.transitionPaperStatus(user, paperId, 'SUBMITTED');
  }

  @Patch('papers/:paperId/approve')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Approve submitted exam paper (Admin only)' })
  approvePaper(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paperId') paperId: string,
  ) {
    return this.examsService.transitionPaperStatus(user, paperId, 'APPROVED');
  }

  @Patch('papers/:paperId/reopen')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Reopen paper back to DRAFT for teacher correction (Admin only)' })
  reopenPaper(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paperId') paperId: string,
  ) {
    return this.examsService.transitionPaperStatus(user, paperId, 'DRAFT');
  }

  @Patch('terms/:termId/publish')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Publish exam term results to verified parents (Admin only)' })
  publishTerm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('termId') termId: string,
  ) {
    return this.examsService.publishExamTerm(user, termId);
  }

  @Get('students/:studentId/report-cards')
  @Roles('ADMIN', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'List report cards for a student (Parents see PUBLISHED only, anti-IDOR)' })
  listStudentReportCards(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
  ) {
    return this.examsService.listStudentReportCards(user, studentId);
  }

  @Get('terms/:termId/students/:studentId/report-card')
  @Roles('ADMIN', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'Get structured JSON report card for a student & exam term' })
  getReportCard(
    @CurrentUser() user: AuthenticatedUser,
    @Param('termId') termId: string,
    @Param('studentId') studentId: string,
  ) {
    return this.examsService.buildStudentReportCard(user, termId, studentId);
  }

  @Get('terms/:termId/students/:studentId/report-card.pdf')
  @Roles('ADMIN', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'Render and download A4 PDF report card via Playwright' })
  async downloadReportCardPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('termId') termId: string,
    @Param('studentId') studentId: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.examsService.renderReportCardPdf(
      user,
      termId,
      studentId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}
