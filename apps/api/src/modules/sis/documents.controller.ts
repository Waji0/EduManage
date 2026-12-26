import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { SisService } from './sis.service.js';

@ApiTags('Private Signed Documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly sisService: SisService) {}

  @Get(':id/download')
  @ApiOperation({ summary: 'Stream a private student document via expiring HMAC signed URL' })
  async download(
    @Param('id') id: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Res() res: Response,
  ) {
    if (!exp || !sig) {
      throw new BadRequestException('Missing exp or sig query parameters');
    }

    const { buffer, mimeType, title } =
      await this.sisService.downloadSignedDocument(id, exp, sig);

    const safeName = title.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}
