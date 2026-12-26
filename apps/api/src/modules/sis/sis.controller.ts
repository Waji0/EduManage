import {
  BadRequestException,
  Body,
  Controller,
  FileTypeValidator,
  Get,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateAdmissionSchema,
  EnrollAdmissionSchema,
  EnrollStudentSchema,
  UpdateAdmissionStatusSchema,
  UpdateStudentProfileSchema,
  type CreateAdmissionInput,
  type EnrollAdmissionInput,
  type EnrollStudentInput,
  type UpdateAdmissionStatusInput,
  type UpdateStudentProfileInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { SisService } from './sis.service.js';

@ApiTags('SIS & Admissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('sis')
export class SisController {
  constructor(private readonly sisService: SisService) {}

  // --- Admissions ---
  @Get('admissions')
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiOperation({ summary: 'List admission applications' })
  listAdmissions(@CurrentUser() user: AuthenticatedUser) {
    return this.sisService.listAdmissions(user.schoolId);
  }

  @Post('admissions')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a new admission enquiry/application (Admin only)' })
  createAdmission(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateAdmissionSchema))
    body: CreateAdmissionInput,
  ) {
    return this.sisService.createAdmission(user, body);
  }

  @Patch('admissions/:id/status')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Advance admission application status (Admin only)' })
  updateAdmissionStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateAdmissionStatusSchema))
    body: UpdateAdmissionStatusInput,
  ) {
    return this.sisService.updateAdmissionStatus(user, id, body);
  }

  @Post('admissions/:id/enroll')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Enroll admission atomically into a class section (Admin only)' })
  enrollAdmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(EnrollAdmissionSchema))
    body: EnrollAdmissionInput,
  ) {
    return this.sisService.enrollAdmission(user, id, body);
  }

  // --- Role-Scoped Students & Enrollments ---
  @Get('students')
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT')
  @ApiOperation({ summary: 'List students scoped by role (Accountant sees billing fields only)' })
  listStudents(
    @CurrentUser() user: AuthenticatedUser,
    @Query('classSectionId') classSectionId?: string,
  ) {
    return this.sisService.listStudents(user, { classSectionId });
  }

  @Get('students/:studentId')
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'Get student profile scoped by role and anti-IDOR guard' })
  getStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
  ) {
    return this.sisService.getStudent(user, studentId);
  }

  @Patch('students/:studentId')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Update student profile, medical flags, emergency/pickup info (Admin only)' })
  updateStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Body(new ZodValidationPipe(UpdateStudentProfileSchema))
    body: UpdateStudentProfileInput,
  ) {
    return this.sisService.updateStudentProfile(user, studentId, body);
  }

  @Post('students/:studentId/enroll')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Enroll an existing student into an academic year section' })
  enrollStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Body(new ZodValidationPipe(EnrollStudentSchema)) body: EnrollStudentInput,
  ) {
    return this.sisService.enrollStudent(user, studentId, body);
  }

  // --- Dry-Run Validated CSV Bulk Import ---
  @Post('students/import')
  @Roles('ADMIN')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Dry-run validate or commit CSV bulk student import (Admin only)' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  importCsv(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile(
      new ParseFilePipe({
        validators: [new MaxFileSizeValidator({ maxSize: 2 * 1024 * 1024 })],
      }),
    )
    file: Express.Multer.File,
    @Query('dryRun') dryRunQuery?: string,
  ) {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      throw new BadRequestException('Uploaded file must be a .csv file');
    }
    const dryRun = dryRunQuery !== 'false';
    return this.sisService.importStudentsCsv(user, file.buffer, dryRun);
  }

  // --- Private Signed-URL Student Documents ---
  @Post('students/:studentId/documents')
  @Roles('ADMIN')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload private student document (PDF/PNG/JPEG, max 5MB)' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({
            fileType: /^(application\/pdf|image\/(png|jpeg|jpg))$/,
          }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Body('title') title?: string,
    @Body('category') category?: string,
  ) {
    return this.sisService.uploadDocument(user, studentId, file, {
      title,
      category,
    });
  }

  @Get('students/:studentId/documents')
  @Roles('ADMIN', 'PARENT')
  @UseGuards(ParentChildGuard)
  @ApiOperation({ summary: 'List student documents with short-lived signed download URLs' })
  listDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
  ) {
    return this.sisService.listDocuments(user.schoolId, studentId);
  }
}
