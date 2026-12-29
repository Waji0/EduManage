import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { PdfRendererAdapter } from '../../common/pdf/pdf-renderer.adapter.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { FeesService } from './fees.service.js';
import type { PaymentGatewayAdapter } from './payment-gateway.adapter.js';

describe('FeesService idempotency, anti-IDOR & dues aging', () => {
  const configMock = {
    get: vi.fn().mockReturnValue('http://localhost:3000'),
  } as unknown as ConfigService;
  const notifMock = {
    queueFeeReminder: vi.fn().mockResolvedValue(2),
  } as unknown as NotificationsService;
  const gatewayMock = {
    providerName: 'MOCK',
    isMock: true,
    createCheckoutSession: vi.fn(),
    verifyWebhookEvent: vi.fn(),
  } as PaymentGatewayAdapter;
  const pdfMock = { renderHtmlToPdf: vi.fn() } as PdfRendererAdapter;

  it('treats replayed webhook session as an idempotent no-op (zero double credit)', async () => {
    const txFn = vi.fn();
    const prismaMock = {
      $transaction: txFn,
      feePayment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'pay-1',
          schoolId: 'school-1',
          status: 'SUCCEEDED',
          receiptNumber: 'RCP-2026-0001',
          allocations: [],
        }),
      },
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;

    const service = new FeesService(
      prismaMock,
      auditMock,
      notifMock,
      configMock,
      gatewayMock,
      pdfMock,
    );

    const res = await service.reconcileGatewaySession('cs_test_123', 'evt_1');
    expect(res.duplicate).toBe(true);
    expect(res.receiptNumber).toBe('RCP-2026-0001');
    expect(txFn).not.toHaveBeenCalled();
  });

  it('blocks Parent checkout on another family invoice with 404 + AUTH_IDOR_BLOCKED audit log', async () => {
    const recordFn = vi.fn().mockResolvedValue(undefined);
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        feeInvoice: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'inv-other',
              studentId: 'stu-other',
              totalPaisa: 100000,
              paidPaisa: 0,
              invoiceNumber: 'INV-2026-0002',
              student: { fullName: 'Other Child' },
            },
          ]),
        },
        guardianship: {
          findMany: vi.fn().mockResolvedValue([{ studentId: 'stu-own' }]),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: recordFn } as unknown as AuditService;

    const service = new FeesService(
      prismaMock,
      auditMock,
      notifMock,
      configMock,
      gatewayMock,
      pdfMock,
    );

    await expect(
      service.createCheckout(
        {
          userId: 'parent-1',
          schoolId: 'school-1',
          role: 'PARENT',
          mfaVerified: true,
          email: null,
          phone: '+923001112222',
        },
        { invoiceIds: ['inv-other'] },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(recordFn).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_IDOR_BLOCKED',
        entityType: 'FeeInvoice',
        entityId: 'inv-other',
      }),
    );
  });

  it('accurately buckets dues aging across CURRENT, 1-30, 31-60, and 60+ days', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T06:00:00.000Z'));
    try {
      const prismaMock = {
        forSchool: vi.fn().mockReturnValue({
          feeInvoice: {
            findMany: vi.fn().mockResolvedValue([
              { totalPaisa: 100000, paidPaisa: 0, dueDate: new Date('2027-01-10') }, // CURRENT
              { totalPaisa: 200000, paidPaisa: 50000, dueDate: new Date('2026-12-15') }, // 13d -> 1_30
              { totalPaisa: 300000, paidPaisa: 0, dueDate: new Date('2026-11-10') }, // 48d -> 31_60
              { totalPaisa: 400000, paidPaisa: 0, dueDate: new Date('2026-09-01') }, // 118d -> 60_PLUS
            ]),
          },
        }),
      } as unknown as PrismaService;
      const auditMock = { record: vi.fn() } as unknown as AuditService;

      const service = new FeesService(
        prismaMock,
        auditMock,
        notifMock,
        configMock,
        gatewayMock,
        pdfMock,
      );

      const report = await service.getDuesAging('school-1');
      expect(report.totalOutstandingPaisa).toBe(950000);
      expect(report.totalOverdueInvoices).toBe(3);
      expect(report.buckets.find((b) => b.bucket === 'CURRENT')?.totalBalancePaisa).toBe(100000);
      expect(report.buckets.find((b) => b.bucket === '1_30_DAYS')?.totalBalancePaisa).toBe(150000);
      expect(report.buckets.find((b) => b.bucket === '31_60_DAYS')?.totalBalancePaisa).toBe(300000);
      expect(report.buckets.find((b) => b.bucket === '60_PLUS_DAYS')?.totalBalancePaisa).toBe(400000);
    } finally {
      vi.useRealTimers();
    }
  });
});
