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
import { CreateNoticeSchema, type CreateNoticeInput } from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { NoticesService } from './notices.service.js';

const ALLOWED_MIME = /^(application\/pdf|image\/(png|jpeg|jpg))$/;

@ApiTags('Notices & Emergency Broadcast')
@Controller('notices')
export class NoticesController {
  constructor(private readonly noticesService: NoticesService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Publish a scoped notice or Admin Emergency Broadcast' })
  @UseInterceptors(
    FileInterceptor('attachment', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateNoticeSchema)) body: CreateNoticeInput,
    @UploadedFile() attachment?: Express.Multer.File,
  ) {
    if (attachment && !ALLOWED_MIME.test(attachment.mimetype)) {
      throw new BadRequestException(
        'Attachment must be PDF, PNG, or JPEG (max 5MB)',
      );
    }
    return this.noticesService.create(user, body, attachment);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List notices scoped to the logged-in user role & classes' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.noticesService.listForUser(user);
  }

  @Post(':id/acknowledge')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Acknowledge reading a notice or emergency alert' })
  acknowledge(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.noticesService.acknowledge(user, id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'TEACHER', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a notice (Admin or author)' })
  delete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.noticesService.delete(user, id);
  }

  @Get(':id/attachment')
  @Public()
  @ApiOperation({ summary: 'Stream private notice attachment via expiring HMAC signed URL' })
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
      await this.noticesService.downloadSignedAttachment(id, exp, sig);
    const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}
