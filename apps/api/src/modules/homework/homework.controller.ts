import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CreateHomeworkSchema,
  type CreateHomeworkInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { ParentChildGuard } from '../../common/guards/parent-child.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { HomeworkService } from './homework.service.js';

const ALLOWED_ATTACHMENT_MIME = /^(application\/pdf|image\/(png|jpeg|jpg))$/;

@ApiTags('Daily Homework / Diary')
@Controller('homework')
export class HomeworkController {
  constructor(private readonly homeworkService: HomeworkService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'TEACHER')
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Post a daily homework / diary entry (optional PDF/PNG/JPEG attachment max 5MB)' })
  @UseInterceptors(
    FileInterceptor('attachment', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateHomeworkSchema)) body: CreateHomeworkInput,
    @UploadedFile() attachment?: Express.Multer.File,
  ) {
    if (attachment && !ALLOWED_ATTACHMENT_MIME.test(attachment.mimetype)) {
      throw new BadRequestException(
        'Attachment must be a PDF, PNG, or JPEG file (max 5MB)',
      );
    }
    return this.homeworkService.create(user, body, attachment);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'TEACHER')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List homework entries (Teachers scoped to assigned classes)' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('classSectionId') classSectionId?: string,
    @Query('subjectId') subjectId?: string,
  ) {
    return this.homeworkService.list(user, { classSectionId, subjectId });
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'TEACHER')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a homework entry (Admin or posting Teacher)' })
  delete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.homeworkService.delete(user, id);
  }

  @Get('students/:studentId')
  @UseGuards(JwtAuthGuard, RolesGuard, ParentChildGuard)
  @Roles('ADMIN', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List daily homework for a student (enforces anti-IDOR ParentChildGuard)' })
  listForStudent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Query('subjectId') subjectId?: string,
  ) {
    return this.homeworkService.listForStudent(
      user.schoolId,
      studentId,
      subjectId,
    );
  }

  @Get(':id/attachment')
  @Public()
  @ApiOperation({ summary: 'Stream private homework attachment via expiring HMAC signed URL' })
  async downloadAttachment(
    @Param('id') id: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Res() res: Response,
  ) {
    if (!exp || !sig) {
      throw new BadRequestException('Missing exp or sig query parameters');
    }

    const { buffer, mimeType, name } =
      await this.homeworkService.downloadSignedAttachment(id, exp, sig);
    const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}
