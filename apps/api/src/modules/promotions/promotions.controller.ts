import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ExecutePromotionSchema,
  type ExecutePromotionInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PromotionsService } from './promotions.service.js';

@ApiTags('Academic Year Rollover & Promotions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotionsService: PromotionsService) {}

  @Get('candidates')
  @ApiOperation({ summary: 'List active enrolled students eligible for promotion in a section' })
  listCandidates(
    @CurrentUser() user: AuthenticatedUser,
    @Query('classSectionId') classSectionId?: string,
  ) {
    if (!classSectionId) {
      throw new BadRequestException('classSectionId query parameter is required');
    }
    return this.promotionsService.listCandidates(user.schoolId, classSectionId);
  }

  @Post('execute')
  @ApiOperation({ summary: 'Execute atomic student promotion/detention/graduation batch' })
  execute(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ExecutePromotionSchema))
    body: ExecutePromotionInput,
  ) {
    return this.promotionsService.executePromotion(user, body);
  }
}
