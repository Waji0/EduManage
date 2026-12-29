import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  formatPkrFromPaisa,
  type CheckoutSessionDto,
  type CreateCheckoutInput,
  type CreateConcessionInput,
  type CreateFeeHeadInput,
  type CreateFeeStructureInput,
  type DuesAgingReportDto,
  type FeeHeadDto,
  type FeeInvoiceDto,
  type FeePaymentDto,
  type FeeStructureDto,
  type GenerateInvoicesInput,
  type InvoiceLineItem,
  type IssueCreditNoteInput,
  type RecordOfflinePaymentInput,
  type ReversePaymentInput,
  type StudentConcessionDto,
} from '@edumanage/shared';
import {
  PDF_RENDERER,
  type PdfRendererAdapter,
} from '../../common/pdf/pdf-renderer.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { getTodayInTimezone } from '../attendance/attendance.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { buildFeeReceiptHtml } from './fee-receipt.template.js';
import {
  PAYMENT_GATEWAY_ADAPTER,
  type PaymentGatewayAdapter,
} from './payment-gateway.adapter.js';

@Injectable()
export class FeesService {
  private readonly webOrigin: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
    @Inject(PAYMENT_GATEWAY_ADAPTER)
    private readonly gateway: PaymentGatewayAdapter,
    @Inject(PDF_RENDERER)
    private readonly pdfRenderer: PdfRendererAdapter,
  ) {
    this.webOrigin =
      this.configService.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000';
  }

  // --- Fee Heads ---
  async listFeeHeads(schoolId: string): Promise<FeeHeadDto[]> {
    return this.prisma.forSchool(schoolId).feeHead.findMany({
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true, isRecurring: true },
    });
  }

  async createFeeHead(
    actor: AuthenticatedUser,
    input: CreateFeeHeadInput,
  ): Promise<FeeHeadDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const dup = await db.feeHead.findFirst({ where: { code: input.code } });
    if (dup) {
      throw new ConflictException(`Fee head "${input.code}" already exists`);
    }
    return db.feeHead.create({
      data: {
        schoolId: actor.schoolId,
        code: input.code,
        name: input.name,
        isRecurring: input.isRecurring ?? true,
      },
      select: { id: true, code: true, name: true, isRecurring: true },
    });
  }

  // --- Fee Structures (Accountant drafts -> Admin approves) ---
  async listFeeStructures(schoolId: string): Promise<FeeStructureDto[]> {
    const list = await this.prisma.forSchool(schoolId).feeStructure.findMany({
      include: {
        items: {
          include: { feeHead: { select: { code: true, name: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return list.map((s) => ({
      id: s.id,
      academicYearId: s.academicYearId,
      gradeName: s.gradeName,
      name: s.name,
      frequency: s.frequency,
      lateFinePerDayPaisa: s.lateFinePerDayPaisa,
      siblingDiscountPercent: s.siblingDiscountPercent,
      approvalStatus: s.approvalStatus,
      totalAmountPaisa: s.items.reduce((acc, i) => acc + i.amountPaisa, 0),
      items: s.items.map((i) => ({
        feeHeadId: i.feeHeadId,
        headCode: i.feeHead.code,
        headName: i.feeHead.name,
        amountPaisa: i.amountPaisa,
      })),
    }));
  }

  async createFeeStructure(
    actor: AuthenticatedUser,
    input: CreateFeeStructureInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const year = await db.academicYear.findFirst({
      where: { id: input.academicYearId },
    });
    if (!year) throw new NotFoundException('Academic year not found');

    const created = await this.prisma.$transaction(async (tx) => {
      const structure = await tx.feeStructure.create({
        data: {
          schoolId: actor.schoolId,
          academicYearId: input.academicYearId,
          gradeName: input.gradeName,
          name: input.name,
          frequency: input.frequency,
          lateFinePerDayPaisa: input.lateFinePerDayPaisa,
          siblingDiscountPercent: input.siblingDiscountPercent,
          approvalStatus: actor.role === 'ADMIN' ? 'APPROVED' : 'DRAFT',
          draftedById: actor.userId,
          approvedById: actor.role === 'ADMIN' ? actor.userId : null,
          approvedAt: actor.role === 'ADMIN' ? new Date() : null,
        },
      });

      for (const item of input.items) {
        await tx.feeStructureItem.create({
          data: {
            schoolId: actor.schoolId,
            feeStructureId: structure.id,
            feeHeadId: item.feeHeadId,
            amountPaisa: item.amountPaisa,
          },
        });
      }

      return structure;
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'FEE_STRUCTURE_CREATED',
      entityType: 'FeeStructure',
      entityId: created.id,
      after: { name: created.name, approvalStatus: created.approvalStatus },
    });

    return created;
  }

  async approveFeeStructure(actor: AuthenticatedUser, id: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.feeStructure.findFirst({ where: { id } });
    if (!existing) throw new NotFoundException('Fee structure not found');

    const updated = await this.prisma.feeStructure.update({
      where: { id: existing.id },
      data: {
        approvalStatus: 'APPROVED',
        approvedById: actor.userId,
        approvedAt: new Date(),
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'FEE_STRUCTURE_APPROVED',
      entityType: 'FeeStructure',
      entityId: existing.id,
      before: { approvalStatus: existing.approvalStatus },
      after: { approvalStatus: 'APPROVED' },
    });

    return updated;
  }

  // --- Concessions (Accountant drafts -> Admin approves) ---
  async listConcessions(schoolId: string): Promise<StudentConcessionDto[]> {
    const list = await this.prisma
      .forSchool(schoolId)
      .studentConcession.findMany({
        include: {
          student: { select: { fullName: true, admissionNo: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

    return list.map((c) => ({
      id: c.id,
      academicYearId: c.academicYearId,
      studentId: c.studentId,
      studentName: c.student.fullName,
      admissionNo: c.student.admissionNo,
      title: c.title,
      discountPercent: c.discountPercent,
      flatAmountPaisa: c.flatAmountPaisa,
      approvalStatus: c.approvalStatus,
      reason: c.reason,
    }));
  }

  async createConcession(
    actor: AuthenticatedUser,
    input: CreateConcessionInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const student = await db.student.findFirst({
      where: { id: input.studentId },
    });
    if (!student) throw new NotFoundException('Student not found');

    const created = await db.studentConcession.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        studentId: input.studentId,
        title: input.title,
        discountPercent: input.discountPercent ?? null,
        flatAmountPaisa: input.flatAmountPaisa ?? null,
        approvalStatus: actor.role === 'ADMIN' ? 'APPROVED' : 'DRAFT',
        draftedById: actor.userId,
        approvedById: actor.role === 'ADMIN' ? actor.userId : null,
        approvedAt: actor.role === 'ADMIN' ? new Date() : null,
        reason: input.reason,
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'CONCESSION_CREATED',
      entityType: 'StudentConcession',
      entityId: created.id,
      after: {
        studentId: input.studentId,
        title: input.title,
        approvalStatus: created.approvalStatus,
      },
    });

    return created;
  }

  async approveConcession(actor: AuthenticatedUser, id: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const existing = await db.studentConcession.findFirst({ where: { id } });
    if (!existing) throw new NotFoundException('Concession not found');

    const updated = await this.prisma.studentConcession.update({
      where: { id: existing.id },
      data: {
        approvalStatus: 'APPROVED',
        approvedById: actor.userId,
        approvedAt: new Date(),
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'CONCESSION_APPROVED',
      entityType: 'StudentConcession',
      entityId: existing.id,
      before: { approvalStatus: existing.approvalStatus },
      after: { approvalStatus: 'APPROVED' },
    });

    return updated;
  }

  // --- Batch Invoice Generation ---
  async generateInvoices(
    actor: AuthenticatedUser,
    input: GenerateInvoicesInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const [structure, section] = await Promise.all([
      db.feeStructure.findFirst({
        where: { id: input.feeStructureId },
        include: {
          items: { include: { feeHead: { select: { code: true, name: true } } } },
        },
      }),
      db.classSection.findFirst({ where: { id: input.classSectionId } }),
    ]);

    if (!structure) throw new NotFoundException('Fee structure not found');
    if (structure.approvalStatus !== 'APPROVED') {
      throw new BadRequestException(
        'Only APPROVED fee structures can generate invoices (Admin approval required)',
      );
    }
    if (!section) throw new NotFoundException('Class section not found');

    const enrollments = await db.studentEnrollment.findMany({
      where: { classSectionId: section.id, status: 'ENROLLED' },
      include: { student: { select: { id: true, fullName: true } } },
    });

    const lineItems: InvoiceLineItem[] = structure.items.map((i) => ({
      headCode: i.feeHead.code,
      headName: i.feeHead.name,
      amountPaisa: i.amountPaisa,
    }));
    const subtotalPaisa = lineItems.reduce((s, i) => s + i.amountPaisa, 0);
    const yearPrefix = input.dueDate.slice(0, 4);

    let createdCount = 0;
    await this.prisma.$transaction(async (tx) => {
      let invSeq = await tx.feeInvoice.count({
        where: { schoolId: actor.schoolId },
      });

      for (const enr of enrollments) {
        const alreadyExists = await tx.feeInvoice.findFirst({
          where: {
            schoolId: actor.schoolId,
            studentId: enr.studentId,
            billingPeriod: input.billingPeriod,
            status: { not: 'VOID' },
          },
        });
        if (alreadyExists) continue;

        const concessions = await tx.studentConcession.findMany({
          where: {
            schoolId: actor.schoolId,
            studentId: enr.studentId,
            academicYearId: structure.academicYearId,
            approvalStatus: 'APPROVED',
          },
        });

        let discountPaisa = 0;
        for (const c of concessions) {
          if (c.discountPercent) {
            discountPaisa += Math.round(
              (subtotalPaisa * c.discountPercent) / 100,
            );
          }
          if (c.flatAmountPaisa) {
            discountPaisa += c.flatAmountPaisa;
          }
        }
        discountPaisa = Math.min(discountPaisa, subtotalPaisa);
        const totalPaisa = subtotalPaisa - discountPaisa;

        invSeq += 1;
        const invoiceNumber = `INV-${yearPrefix}-${String(invSeq).padStart(4, '0')}`;

        const inv = await tx.feeInvoice.create({
          data: {
            schoolId: actor.schoolId,
            academicYearId: structure.academicYearId,
            studentId: enr.studentId,
            invoiceNumber,
            billingPeriod: input.billingPeriod,
            dueDate: new Date(`${input.dueDate}T00:00:00.000Z`),
            subtotalPaisa,
            discountPaisa,
            lateFinePaisa: 0,
            totalPaisa,
            paidPaisa: 0,
            status: totalPaisa === 0 ? 'PAID' : 'UNPAID',
            lineItems: lineItems as unknown as Prisma.InputJsonValue,
          },
        });

        await tx.financialLedgerEntry.create({
          data: {
            schoolId: actor.schoolId,
            studentId: enr.studentId,
            invoiceId: inv.id,
            entryType: 'INVOICE_CHARGE',
            amountPaisa: subtotalPaisa,
            description: `Invoice ${invoiceNumber} (${input.billingPeriod})`,
            actorUserId: actor.userId,
          },
        });

        if (discountPaisa > 0) {
          await tx.financialLedgerEntry.create({
            data: {
              schoolId: actor.schoolId,
              studentId: enr.studentId,
              invoiceId: inv.id,
              entryType: 'CONCESSION_CREDIT',
              amountPaisa: -discountPaisa,
              description: `Approved concession applied to ${invoiceNumber}`,
              actorUserId: actor.userId,
            },
          });
        }

        createdCount += 1;
      }
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'FEE_INVOICES_GENERATED',
      entityType: 'FeeInvoice',
      after: {
        classSectionId: section.id,
        billingPeriod: input.billingPeriod,
        createdCount,
      },
    });

    return { createdCount };
  }

  async listInvoices(
    actor: AuthenticatedUser,
    filters: { studentId?: string },
  ): Promise<FeeInvoiceDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    let studentFilter: Prisma.FeeInvoiceWhereInput['studentId'] =
      filters.studentId;

    if (actor.role === 'PARENT') {
      const links = await db.guardianship.findMany({
        where: { parentUserId: actor.userId, status: 'VERIFIED' },
        select: { studentId: true },
      });
      const verifiedIds = links.map((l) => l.studentId);
      const target = filters.studentId
        ? verifiedIds.filter((id) => id === filters.studentId)
        : verifiedIds;
      studentFilter = { in: target };
    }

    const invoices = await db.feeInvoice.findMany({
      where: studentFilter !== undefined ? { studentId: studentFilter } : {},
      include: {
        student: { select: { fullName: true, admissionNo: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    });

    return invoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      billingPeriod: inv.billingPeriod,
      dueDate: inv.dueDate.toISOString().slice(0, 10),
      studentId: inv.studentId,
      studentName: inv.student.fullName,
      admissionNo: inv.student.admissionNo,
      subtotalPaisa: inv.subtotalPaisa,
      discountPaisa: inv.discountPaisa,
      lateFinePaisa: inv.lateFinePaisa,
      totalPaisa: inv.totalPaisa,
      paidPaisa: inv.paidPaisa,
      balancePaisa: Math.max(0, inv.totalPaisa - inv.paidPaisa),
      status: inv.status,
      lineItems: (inv.lineItems as unknown as InvoiceLineItem[]) ?? [],
    }));
  }

  async issueCreditNote(
    actor: AuthenticatedUser,
    invoiceId: string,
    input: IssueCreditNoteInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const inv = await db.feeInvoice.findFirst({ where: { id: invoiceId } });
    if (!inv) throw new NotFoundException('Invoice not found');

    const balance = Math.max(0, inv.totalPaisa - inv.paidPaisa);
    if (input.amountPaisa > balance) {
      throw new BadRequestException(
        'Credit note amount cannot exceed remaining invoice balance',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextTotal = inv.totalPaisa - input.amountPaisa;
      const nextStatus =
        inv.paidPaisa >= nextTotal
          ? 'PAID'
          : inv.paidPaisa > 0
            ? 'PARTIAL'
            : 'UNPAID';

      await tx.financialLedgerEntry.create({
        data: {
          schoolId: actor.schoolId,
          studentId: inv.studentId,
          invoiceId: inv.id,
          entryType: 'CREDIT_NOTE',
          amountPaisa: -input.amountPaisa,
          description: `Credit Note on ${inv.invoiceNumber}: ${input.reason}`,
          actorUserId: actor.userId,
        },
      });

      return tx.feeInvoice.update({
        where: { id: inv.id },
        data: {
          discountPaisa: inv.discountPaisa + input.amountPaisa,
          totalPaisa: nextTotal,
          status: nextStatus,
        },
      });
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'FEE_CREDIT_NOTE_ISSUED',
      entityType: 'FeeInvoice',
      entityId: inv.id,
      after: { amountPaisa: input.amountPaisa, reason: input.reason },
    });

    return updated;
  }

  // --- Combined Multi-Child Online Checkout (Stripe / Dev Mock) ---
  async createCheckout(
    actor: AuthenticatedUser,
    input: CreateCheckoutInput,
  ): Promise<CheckoutSessionDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const invoices = await db.feeInvoice.findMany({
      where: {
        id: { in: input.invoiceIds },
        status: { in: ['UNPAID', 'PARTIAL'] },
      },
      include: { student: { select: { fullName: true } } },
    });

    if (invoices.length !== input.invoiceIds.length) {
      throw new NotFoundException(
        'One or more invoices were not found or are already paid',
      );
    }

    // Strict Anti-IDOR check for Parent: every invoice MUST belong to a VERIFIED child
    if (actor.role === 'PARENT') {
      const links = await db.guardianship.findMany({
        where: { parentUserId: actor.userId, status: 'VERIFIED' },
        select: { studentId: true },
      });
      const verifiedSet = new Set(links.map((l) => l.studentId));
      const unauthorized = invoices.find((i) => !verifiedSet.has(i.studentId));
      if (unauthorized) {
        await this.auditService.record({
          schoolId: actor.schoolId,
          actorUserId: actor.userId,
          actorRole: 'PARENT',
          action: 'AUTH_IDOR_BLOCKED',
          entityType: 'FeeInvoice',
          entityId: unauthorized.id,
          after: {
            reason: 'Parent attempted checkout on unlinked child invoice',
          },
        });
        throw new NotFoundException('Invoice not found');
      }
    }

    const allocations = invoices.map((inv) => ({
      invoiceId: inv.id,
      amountPaisa: Math.max(0, inv.totalPaisa - inv.paidPaisa),
    }));
    const totalPaisa = allocations.reduce((sum, a) => sum + a.amountPaisa, 0);
    if (totalPaisa <= 0) {
      throw new BadRequestException('Selected invoices have zero balance');
    }

    const description = `EduManage Fee Payment (${invoices.map((i) => i.invoiceNumber).join(', ')})`;
    const session = await this.gateway.createCheckoutSession({
      amountPaisa: totalPaisa,
      currency: DEFAULT_CURRENCY,
      description,
      successUrl: `${this.webOrigin}/parent?payment=success`,
      cancelUrl: `${this.webOrigin}/parent?payment=cancelled`,
      metadata: {
        schoolId: actor.schoolId,
        invoiceIds: input.invoiceIds.join(','),
      },
    });

    const payment = await this.prisma.$transaction(async (tx) => {
      const p = await tx.feePayment.create({
        data: {
          schoolId: actor.schoolId,
          gatewayProvider: session.provider,
          gatewaySessionId: session.sessionId,
          idempotencyKey: session.sessionId,
          method: 'ONLINE_STRIPE',
          status: 'PENDING',
          amountPaisa: totalPaisa,
          paidByUserId: actor.userId,
        },
      });

      for (const alloc of allocations) {
        await tx.feePaymentAllocation.create({
          data: {
            schoolId: actor.schoolId,
            paymentId: p.id,
            invoiceId: alloc.invoiceId,
            amountPaisa: alloc.amountPaisa,
          },
        });
      }

      return p;
    });

    return {
      paymentId: payment.id,
      sessionId: session.sessionId,
      provider: session.provider,
      checkoutUrl: session.checkoutUrl,
      amountPaisa: totalPaisa,
      isMock: session.isMock,
    };
  }

  /**
   * Idempotent payment reconciliation called by Stripe webhook or dev mock helper.
   * Replaying the same sessionId/eventId is guaranteed to be a safe no-op.
   */
  async reconcileGatewaySession(
    sessionId: string,
    eventId?: string,
  ): Promise<{ received: boolean; duplicate: boolean; receiptNumber: string | null }> {
    const existing = await this.prisma.feePayment.findUnique({
      where: { gatewaySessionId: sessionId },
      include: {
        allocations: { include: { invoice: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException('Payment session not found');
    }

    if (existing.status === 'SUCCEEDED') {
      return {
        received: true,
        duplicate: true,
        receiptNumber: existing.receiptNumber,
      };
    }

    const now = new Date();
    const yearPrefix = now.toISOString().slice(0, 4);

    const receiptNumber = await this.prisma.$transaction(async (tx) => {
      const paidCount = await tx.feePayment.count({
        where: {
          schoolId: existing.schoolId,
          receiptNumber: { not: null },
        },
      });
      const nextReceipt = `RCP-${yearPrefix}-${String(paidCount + 1).padStart(4, '0')}`;

      await tx.feePayment.update({
        where: { id: existing.id },
        data: {
          status: 'SUCCEEDED',
          receiptNumber: nextReceipt,
          paidAt: now,
          referenceNo: eventId ?? sessionId,
        },
      });

      for (const alloc of existing.allocations) {
        const nextPaid = alloc.invoice.paidPaisa + alloc.amountPaisa;
        const nextStatus =
          nextPaid >= alloc.invoice.totalPaisa ? 'PAID' : 'PARTIAL';

        await tx.feeInvoice.update({
          where: { id: alloc.invoiceId },
          data: { paidPaisa: nextPaid, status: nextStatus },
        });

        await tx.financialLedgerEntry.create({
          data: {
            schoolId: existing.schoolId,
            studentId: alloc.invoice.studentId,
            invoiceId: alloc.invoiceId,
            paymentId: existing.id,
            entryType: 'PAYMENT_CREDIT',
            amountPaisa: -alloc.amountPaisa,
            description: `Online payment ${nextReceipt} via ${existing.gatewayProvider}`,
            actorUserId: existing.paidByUserId,
          },
        });
      }

      return nextReceipt;
    });

    await this.auditService.record({
      schoolId: existing.schoolId,
      actorUserId: existing.paidByUserId,
      action: 'FEE_PAYMENT_RECONCILED',
      entityType: 'FeePayment',
      entityId: existing.id,
      after: {
        receiptNumber,
        amountPaisa: existing.amountPaisa,
        gatewaySessionId: sessionId,
      },
    });

    return { received: true, duplicate: false, receiptNumber };
  }

  async handleStripeWebhook(rawBody: Buffer, signature: string) {
    const verified = this.gateway.verifyWebhookEvent(rawBody, signature);
    if (!verified) {
      return { received: true, ignored: true };
    }
    return this.reconcileGatewaySession(verified.sessionId, verified.eventId);
  }

  // --- Offline Receipts (Cash / Cheque / Bank Transfer) & Reversals ---
  async recordOfflinePayment(
    actor: AuthenticatedUser,
    input: RecordOfflinePaymentInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const inv = await db.feeInvoice.findFirst({ where: { id: input.invoiceId } });
    if (!inv) throw new NotFoundException('Invoice not found');

    const balance = Math.max(0, inv.totalPaisa - inv.paidPaisa);
    if (balance <= 0) {
      throw new BadRequestException('Invoice is already paid in full');
    }
    if (input.amountPaisa > balance) {
      throw new BadRequestException(
        `Amount exceeds remaining invoice balance (${formatPkrFromPaisa(balance)})`,
      );
    }

    const now = new Date();
    const yearPrefix = now.toISOString().slice(0, 4);

    const payment = await this.prisma.$transaction(async (tx) => {
      const paidCount = await tx.feePayment.count({
        where: { schoolId: actor.schoolId, receiptNumber: { not: null } },
      });
      const receiptNumber = `RCP-${yearPrefix}-${String(paidCount + 1).padStart(4, '0')}`;

      const created = await tx.feePayment.create({
        data: {
          schoolId: actor.schoolId,
          receiptNumber,
          gatewayProvider: 'OFFLINE',
          idempotencyKey: `offline_${randomUUID()}`,
          method: input.method,
          status: 'SUCCEEDED',
          amountPaisa: input.amountPaisa,
          referenceNo: input.referenceNo ?? null,
          recordedByUserId: actor.userId,
          paidAt: now,
        },
      });

      await tx.feePaymentAllocation.create({
        data: {
          schoolId: actor.schoolId,
          paymentId: created.id,
          invoiceId: inv.id,
          amountPaisa: input.amountPaisa,
        },
      });

      const nextPaid = inv.paidPaisa + input.amountPaisa;
      await tx.feeInvoice.update({
        where: { id: inv.id },
        data: {
          paidPaisa: nextPaid,
          status: nextPaid >= inv.totalPaisa ? 'PAID' : 'PARTIAL',
        },
      });

      await tx.financialLedgerEntry.create({
        data: {
          schoolId: actor.schoolId,
          studentId: inv.studentId,
          invoiceId: inv.id,
          paymentId: created.id,
          entryType: 'PAYMENT_CREDIT',
          amountPaisa: -input.amountPaisa,
          description: `Offline ${input.method} receipt ${receiptNumber}`,
          actorUserId: actor.userId,
        },
      });

      return created;
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'FEE_OFFLINE_RECEIPT_RECORDED',
      entityType: 'FeePayment',
      entityId: payment.id,
      after: {
        receiptNumber: payment.receiptNumber,
        method: input.method,
        amountPaisa: input.amountPaisa,
      },
    });

    return payment;
  }

  async reversePayment(
    actor: AuthenticatedUser,
    paymentId: string,
    input: ReversePaymentInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const payment = await db.feePayment.findFirst({
      where: { id: paymentId },
      include: { allocations: { include: { invoice: true } } },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== 'SUCCEEDED') {
      throw new BadRequestException('Only SUCCEEDED payments can be reversed');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const rev = await tx.feePayment.update({
        where: { id: payment.id },
        data: {
          status: 'REVERSED',
          reversedAt: new Date(),
          reversalReason: input.reason,
        },
      });

      for (const alloc of payment.allocations) {
        const nextPaid = Math.max(0, alloc.invoice.paidPaisa - alloc.amountPaisa);
        const nextStatus =
          nextPaid >= alloc.invoice.totalPaisa
            ? 'PAID'
            : nextPaid > 0
              ? 'PARTIAL'
              : 'UNPAID';

        await tx.feeInvoice.update({
          where: { id: alloc.invoiceId },
          data: { paidPaisa: nextPaid, status: nextStatus },
        });

        await tx.financialLedgerEntry.create({
          data: {
            schoolId: actor.schoolId,
            studentId: alloc.invoice.studentId,
            invoiceId: alloc.invoiceId,
            paymentId: payment.id,
            entryType: 'PAYMENT_REVERSAL',
            amountPaisa: alloc.amountPaisa,
            description: `Reversal of ${payment.receiptNumber ?? payment.id}: ${input.reason}`,
            actorUserId: actor.userId,
          },
        });
      }

      return rev;
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'FEE_PAYMENT_REVERSED',
      entityType: 'FeePayment',
      entityId: payment.id,
      before: { status: 'SUCCEEDED' },
      after: { status: 'REVERSED', reason: input.reason },
    });

    return updated;
  }

  async listPayments(actor: AuthenticatedUser): Promise<FeePaymentDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    let where: Prisma.FeePaymentWhereInput = {};

    if (actor.role === 'PARENT') {
      const links = await db.guardianship.findMany({
        where: { parentUserId: actor.userId, status: 'VERIFIED' },
        select: { studentId: true },
      });
      const verifiedIds = links.map((l) => l.studentId);
      where = {
        allocations: {
          some: { invoice: { studentId: { in: verifiedIds } } },
        },
      };
    }

    const payments = await db.feePayment.findMany({
      where,
      include: {
        allocations: {
          include: {
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                student: { select: { fullName: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return payments.map((p) => ({
      id: p.id,
      receiptNumber: p.receiptNumber,
      gatewayProvider: p.gatewayProvider,
      gatewaySessionId: p.gatewaySessionId,
      method: p.method,
      status: p.status,
      amountPaisa: p.amountPaisa,
      referenceNo: p.referenceNo,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      reversedAt: p.reversedAt ? p.reversedAt.toISOString() : null,
      reversalReason: p.reversalReason,
      allocations: p.allocations.map((a) => ({
        invoiceId: a.invoice.id,
        invoiceNumber: a.invoice.invoiceNumber,
        studentName: a.invoice.student.fullName,
        amountPaisa: a.amountPaisa,
      })),
    }));
  }

  async renderReceiptPdf(
    actor: AuthenticatedUser,
    paymentId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const db = this.prisma.forSchool(actor.schoolId);
    const payment = await db.feePayment.findFirst({
      where: { id: paymentId },
      include: {
        school: { select: { name: true } },
        allocations: {
          include: {
            invoice: {
              select: {
                id: true,
                studentId: true,
                invoiceNumber: true,
                student: { select: { fullName: true } },
              },
            },
          },
        },
      },
    });
    if (!payment) throw new NotFoundException('Receipt not found');

    if (actor.role === 'PARENT') {
      const links = await db.guardianship.findMany({
        where: { parentUserId: actor.userId, status: 'VERIFIED' },
        select: { studentId: true },
      });
      const verifiedSet = new Set(links.map((l) => l.studentId));
      const belongsToParent = payment.allocations.some((a) =>
        verifiedSet.has(a.invoice.studentId),
      );
      if (!belongsToParent) {
        throw new NotFoundException('Receipt not found');
      }
    }

    const dto: FeePaymentDto = {
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      gatewayProvider: payment.gatewayProvider,
      gatewaySessionId: payment.gatewaySessionId,
      method: payment.method,
      status: payment.status,
      amountPaisa: payment.amountPaisa,
      referenceNo: payment.referenceNo,
      paidAt: payment.paidAt ? payment.paidAt.toISOString() : null,
      reversedAt: payment.reversedAt ? payment.reversedAt.toISOString() : null,
      reversalReason: payment.reversalReason,
      allocations: payment.allocations.map((a) => ({
        invoiceId: a.invoice.id,
        invoiceNumber: a.invoice.invoiceNumber,
        studentName: a.invoice.student.fullName,
        amountPaisa: a.amountPaisa,
      })),
    };

    const html = buildFeeReceiptHtml({
      schoolName: payment.school.name,
      payment: dto,
    });
    const buffer = await this.pdfRenderer.renderHtmlToPdf(html);
    const safeReceipt = (payment.receiptNumber ?? payment.id).replace(
      /[^a-zA-Z0-9_-]/g,
      '_',
    );
    return { buffer, filename: `Receipt-${safeReceipt}.pdf` };
  }

  // --- Dues Aging & Automated BullMQ Reminders ---
  async getDuesAging(schoolId: string): Promise<DuesAgingReportDto> {
    const todayStr = getTodayInTimezone(DEFAULT_TIMEZONE);
    const todayMs = new Date(`${todayStr}T00:00:00.000Z`).getTime();

    const unpaid = await this.prisma.forSchool(schoolId).feeInvoice.findMany({
      where: { status: { in: ['UNPAID', 'PARTIAL'] } },
    });

    const buckets = {
      CURRENT: { label: 'Not Yet Due', invoiceCount: 0, totalBalancePaisa: 0 },
      '1_30_DAYS': { label: '1–30 Days Overdue', invoiceCount: 0, totalBalancePaisa: 0 },
      '31_60_DAYS': { label: '31–60 Days Overdue', invoiceCount: 0, totalBalancePaisa: 0 },
      '60_PLUS_DAYS': { label: '60+ Days Overdue', invoiceCount: 0, totalBalancePaisa: 0 },
    };

    let totalOutstandingPaisa = 0;
    let totalOverdueInvoices = 0;

    for (const inv of unpaid) {
      const balance = Math.max(0, inv.totalPaisa - inv.paidPaisa);
      if (balance <= 0) continue;
      totalOutstandingPaisa += balance;

      const diffDays = Math.floor(
        (todayMs - inv.dueDate.getTime()) / (24 * 60 * 60 * 1000),
      );
      if (diffDays <= 0) {
        buckets.CURRENT.invoiceCount += 1;
        buckets.CURRENT.totalBalancePaisa += balance;
      } else {
        totalOverdueInvoices += 1;
        if (diffDays <= 30) {
          buckets['1_30_DAYS'].invoiceCount += 1;
          buckets['1_30_DAYS'].totalBalancePaisa += balance;
        } else if (diffDays <= 60) {
          buckets['31_60_DAYS'].invoiceCount += 1;
          buckets['31_60_DAYS'].totalBalancePaisa += balance;
        } else {
          buckets['60_PLUS_DAYS'].invoiceCount += 1;
          buckets['60_PLUS_DAYS'].totalBalancePaisa += balance;
        }
      }
    }

    return {
      asOfDate: todayStr,
      totalOutstandingPaisa,
      totalOverdueInvoices,
      buckets: [
        { bucket: 'CURRENT', ...buckets.CURRENT },
        { bucket: '1_30_DAYS', ...buckets['1_30_DAYS'] },
        { bucket: '31_60_DAYS', ...buckets['31_60_DAYS'] },
        { bucket: '60_PLUS_DAYS', ...buckets['60_PLUS_DAYS'] },
      ],
    };
  }

  async sendOverdueReminders(actor: AuthenticatedUser) {
    const todayStr = getTodayInTimezone(DEFAULT_TIMEZONE);
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

    const overdue = await this.prisma
      .forSchool(actor.schoolId)
      .feeInvoice.findMany({
        where: {
          status: { in: ['UNPAID', 'PARTIAL'] },
          dueDate: { lt: todayDate },
        },
        include: { student: { select: { id: true, fullName: true } } },
      });

    let queuedNotifications = 0;
    for (const inv of overdue) {
      const balance = Math.max(0, inv.totalPaisa - inv.paidPaisa);
      if (balance <= 0) continue;
      queuedNotifications += await this.notificationsService.queueFeeReminder({
        schoolId: actor.schoolId,
        studentId: inv.student.id,
        studentName: inv.student.fullName,
        invoiceNumber: inv.invoiceNumber,
        dueDate: inv.dueDate.toISOString().slice(0, 10),
        balanceFormatted: formatPkrFromPaisa(balance),
      });
    }

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'FEE_REMINDERS_QUEUED',
      entityType: 'FeeInvoice',
      after: {
        overdueInvoiceCount: overdue.length,
        queuedNotifications,
      },
    });

    return {
      overdueInvoiceCount: overdue.length,
      queuedNotifications,
    };
  }
}
