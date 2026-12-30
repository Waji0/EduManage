import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  IssueCertificateSchema,
  type IssueCertificateInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { CertificatesService } from './certificates.service.js';

@ApiTags('Official Certificates & Student ID Cards')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Issue a numbered Bonafide, Transfer Certificate (TC), or Student ID Card' })
  issue(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(IssueCertificateSchema))
    body: IssueCertificateInput,
  ) {
    return this.certificatesService.issue(user, body);
  }

  @Get()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'List issued certificates for the school' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.certificatesService.list(user.schoolId);
  }

  @Get(':id/pdf')
  @Roles('ADMIN', 'PARENT')
  @ApiOperation({ summary: 'Download printable A4 Certificate or QR Student ID Card PDF' })
  async downloadPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const buffer = await this.certificatesService.renderPdf(user, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="EduManage-Certificate-${id.slice(0, 8)}.pdf"`,
    );
    res.send(buffer);
  }
}
