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
  LockThreadSchema,
  SendMessageSchema,
  StartMessageThreadSchema,
  type LockThreadInput,
  type SendMessageInput,
  type StartMessageThreadInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { MessagingService } from './messaging.service.js';

@ApiTags('Parent-Teacher Moderated Messaging')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('messaging')
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Post('threads')
  @Roles('PARENT', 'TEACHER')
  @ApiOperation({ summary: 'Start or post to a relationship-verified Parent-Teacher thread' })
  startThread(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(StartMessageThreadSchema))
    body: StartMessageThreadInput,
  ) {
    return this.messagingService.startThread(user, body);
  }

  @Get('threads')
  @Roles('ADMIN', 'TEACHER', 'PARENT')
  @ApiOperation({ summary: 'List message threads (Parents/Teachers own; Admin school-wide)' })
  listThreads(@CurrentUser() user: AuthenticatedUser) {
    return this.messagingService.listThreads(user);
  }

  @Get('threads/:id/messages')
  @Roles('ADMIN', 'TEACHER', 'PARENT')
  @ApiOperation({ summary: 'Read messages inside a thread' })
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.messagingService.listMessages(user, id);
  }

  @Post('threads/:id/messages')
  @Roles('PARENT', 'TEACHER')
  @ApiOperation({ summary: 'Send a reply inside an unlocked thread' })
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SendMessageSchema)) body: SendMessageInput,
  ) {
    return this.messagingService.sendMessage(user, id, body);
  }

  @Patch('threads/:id/lock')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Lock or unlock a message thread (Admin moderation)' })
  setLock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(LockThreadSchema)) body: LockThreadInput,
  ) {
    return this.messagingService.setThreadLock(user, id, body);
  }

  @Patch('messages/:id/hide')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Hide an inappropriate message (Admin moderation)' })
  hideMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.messagingService.hideMessage(user, id);
  }
}
