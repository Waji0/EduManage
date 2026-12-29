import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  CreateCheckoutSchema,
  CreateConcessionSchema,
  CreateFeeHeadSchema,
  CreateFeeStructureSchema,
  GenerateInvoicesSchema,
  IssueCreditNoteSchema,
  RecordOfflinePaymentSchema,
  ReversePaymentSchema,
  type CreateCheckoutInput,
  type CreateConcessionInput,
  type CreateFeeHeadInput,
  type CreateFeeStructureInput,
  type GenerateInvoicesInput,
  type IssueCreditNoteInput,
  type RecordOfflinePaymentInput,
  type ReversePaymentInput,
} from '@edumanage/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { FeesService } from './fees.service.js';

@ApiTags('Fees, Financial Ledger & Stripe Payments')
@Controller('fees')
export class FeesController {
  constructor(private readonly feesService: FeesService) {}

  @Get('heads')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List itemized fee heads' })
  listHeads(@CurrentUser() user: AuthenticatedUser) {
    return this.feesService.listFeeHeads(user.schoolId);
  }

  @Post('heads')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a fee head' })
  createHead(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateFeeHeadSchema)) body: CreateFeeHeadInput,
  ) {
    return this.feesService.createFeeHead(user, body);
  }

  @Get('structures')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List fee structures with approval status' })
  listStructures(@CurrentUser() user: AuthenticatedUser) {
    return this.feesService.listFeeStructures(user.schoolId);
  }

  @Post('structures')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create fee structure (Accountant creates DRAFT; Admin creates APPROVED)' })
  createStructure(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateFeeStructureSchema))
    body: CreateFeeStructureInput,
  ) {
    return this.feesService.createFeeStructure(user, body);
  }

  @Patch('structures/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve a drafted fee structure (Admin only)' })
  approveStructure(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.feesService.approveFeeStructure(user, id);
  }

  @Get('concessions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List student concessions & scholarships' })
  listConcessions(@CurrentUser() user: AuthenticatedUser) {
    return this.feesService.listConcessions(user.schoolId);
  }

  @Post('concessions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Draft a student concession (Admin approves)' })
  createConcession(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateConcessionSchema))
    body: CreateConcessionInput,
  ) {
    return this.feesService.createConcession(user, body);
  }

  @Patch('concessions/:id/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve a drafted concession (Admin only)' })
  approveConcession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.feesService.approveConcession(user, id);
  }

  @Post('invoices/generate')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Generate batch invoices for a class section from an APPROVED structure' })
  generateInvoices(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(GenerateInvoicesSchema))
    body: GenerateInvoicesInput,
  ) {
    return this.feesService.generateInvoices(user, body);
  }

  @Get('invoices')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List fee invoices (Parents strictly scoped to verified children)' })
  listInvoices(
    @CurrentUser() user: AuthenticatedUser,
    @Query('studentId') studentId?: string,
  ) {
    return this.feesService.listInvoices(user, { studentId });
  }

  @Post('invoices/:id/credit-note')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Issue an immutable credit note against an unpaid/partial invoice' })
  issueCreditNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(IssueCreditNoteSchema))
    body: IssueCreditNoteInput,
  ) {
    return this.feesService.issueCreditNote(user, id, body);
  }

  @Post('checkout')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create combined multi-child Stripe/Mock checkout session (anti-IDOR)' })
  createCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateCheckoutSchema)) body: CreateCheckoutInput,
  ) {
    return this.feesService.createCheckout(user, body);
  }

  @Post('webhooks/stripe')
  @SkipThrottle()
  @Public()
  @ApiOperation({ summary: 'Stripe webhook endpoint with rawBody signature verification & idempotency' })
  handleStripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    if (!req.rawBody || !signature) {
      throw new BadRequestException('Missing rawBody or stripe-signature header');
    }
    return this.feesService.handleStripeWebhook(req.rawBody, signature);
  }

  @Post('webhooks/mock-complete')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Dev-only mock payment completion when STRIPE_SECRET_KEY is not configured' })
  completeMockPayment(@Body('sessionId') sessionId?: string) {
    if (process.env.STRIPE_SECRET_KEY) {
      throw new BadRequestException(
        'Mock completion is disabled when real STRIPE_SECRET_KEY is configured',
      );
    }
    if (!sessionId) {
      throw new BadRequestException('sessionId is required');
    }
    return this.feesService.reconcileGatewaySession(sessionId, `mock_evt_${sessionId}`);
  }

  @Post('payments/offline')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record offline Cash/Cheque/Bank payment with sequential receipt number' })
  recordOfflinePayment(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(RecordOfflinePaymentSchema))
    body: RecordOfflinePaymentInput,
  ) {
    return this.feesService.recordOfflinePayment(user, body);
  }

  @Post('payments/:id/reverse')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reverse a payment (e.g. bounced cheque) via immutable ledger entry' })
  reversePayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReversePaymentSchema)) body: ReversePaymentInput,
  ) {
    return this.feesService.reversePayment(user, id, body);
  }

  @Get('payments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List payments & receipts (Parents see own children only)' })
  listPayments(@CurrentUser() user: AuthenticatedUser) {
    return this.feesService.listPayments(user);
  }

  @Get('payments/:id/receipt.pdf')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT', 'PARENT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Render and download official A4 PDF fee receipt via Playwright' })
  async downloadReceiptPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.feesService.renderReceiptPdf(
      user,
      id,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Get('reports/dues-aging')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get dues aging report (Current, 1-30d, 31-60d, 60+d)' })
  getDuesAging(@CurrentUser() user: AuthenticatedUser) {
    return this.feesService.getDuesAging(user.schoolId);
  }

  @Post('reminders/send')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ACCOUNTANT')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Queue BullMQ automated reminders for all overdue fee invoices' })
  sendReminders(@CurrentUser() user: AuthenticatedUser) {
    return this.feesService.sendOverdueReminders(user);
  }
}
