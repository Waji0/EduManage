import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  BookPtmSlotSchema,
  CreatePtmEventSchema,
  type BookPtmSlotInput,
  type CreatePtmEventInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PtmService } from './ptm.service.js';

@ApiTags('PTM Slot Booking')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ptm')
export class PtmController {
  constructor(private readonly ptmService: PtmService) {}

  @Post('events')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a PTM Event and auto-generate teacher time slots (Admin only)' })
  createEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreatePtmEventSchema))
    body: CreatePtmEventInput,
  ) {
    return this.ptmService.createEvent(user, body);
  }

  @Get('events')
  @Roles('ADMIN', 'TEACHER', 'PARENT')
  @ApiOperation({ summary: 'List PTM events' })
  listEvents(@CurrentUser() user: AuthenticatedUser) {
    return this.ptmService.listEvents(user.schoolId);
  }

  @Get('events/:id/slots')
  @Roles('ADMIN', 'TEACHER', 'PARENT')
  @ApiOperation({ summary: 'List slots for a PTM event (strips other parents’ PII)' })
  listSlots(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.ptmService.listSlots(user, id);
  }

  @Post('slots/:id/book')
  @Roles('PARENT')
  @ApiOperation({ summary: 'Atomically book an OPEN PTM slot for a verified child (Parent)' })
  bookSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(BookPtmSlotSchema)) body: BookPtmSlotInput,
  ) {
    return this.ptmService.bookSlot(user, id, body);
  }

  @Patch('slots/:id/cancel')
  @Roles('ADMIN', 'PARENT')
  @ApiOperation({ summary: 'Cancel a booked PTM slot and reopen it' })
  cancelSlot(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.ptmService.cancelSlot(user, id);
  }
}
