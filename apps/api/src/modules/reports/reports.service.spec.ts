import ExcelJS from 'exceljs';
import { describe, expect, it, vi } from 'vitest';
import type { PdfRendererAdapter } from '../../common/pdf/pdf-renderer.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { ReportsService } from './reports.service.js';

const accountantActor: AuthenticatedUser = {
  userId: 'acc-1',
  schoolId: 'school-1',
  role: 'ACCOUNTANT',
  email: 'accountant@edumanage.pk',
  phone: null,
  mfaVerified: true,
};

const adminActor: AuthenticatedUser = {
  userId: 'admin-1',
  schoolId: 'school-1',
  role: 'ADMIN',
  email: 'admin@edumanage.pk',
  phone: null,
  mfaVerified: true,
};

describe('ReportsService (Phase 7 ExcelJS Exports & Role Scoping)', () => {
  it('generates a valid .xlsx workbook for exportFeesExcel', async () => {
    const mockDb = {
      feeInvoice: {
        findMany: vi.fn().mockResolvedValue([
          {
            invoiceNumber: 'INV-2026-0001',
            billingPeriod: '2026-12',
            dueDate: new Date('2026-12-15T00:00:00.000Z'),
            totalPaisa: 1200000,
            paidPaisa: 500000,
            status: 'PARTIAL',
            student: { admissionNo: 'ADM-001', fullName: 'Zainab Ali' },
          },
        ]),
      },
    };
    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;
    const pdfRenderer = {
      renderHtmlToPdf: vi.fn(),
    } as unknown as PdfRendererAdapter;

    const service = new ReportsService(prisma, auditService, pdfRenderer);
    const buffer = await service.exportFeesExcel('school-1');

    // XLSX files are ZIP containers starting with "PK" (0x50, 0x4B)
    expect(buffer.length).toBeGreaterThan(100);
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('Fee Collection Report');
    expect(sheet).toBeDefined();
    expect(sheet?.getRow(2).getCell(1).value).toBe('INV-2026-0001');
    expect(sheet?.getRow(2).getCell(8).value).toBe(7000); // 700,000 paisa = PKR 7,000
  });

  it('strips Medical Flags column from student Excel export for Accountant but keeps it for Admin', async () => {
    const mockStudents = [
      {
        admissionNo: 'ADM-001',
        fullName: 'Zainab Ali',
        gender: 'FEMALE',
        status: 'ACTIVE',
        medicalFlags: 'Severe peanut allergy',
        enrollments: [
          {
            rollNumber: 1,
            classSection: { gradeName: 'Grade 5', sectionName: 'A' },
          },
        ],
      },
    ];
    const mockDb = {
      student: { findMany: vi.fn().mockResolvedValue(mockStudents) },
    };
    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;
    const pdfRenderer = {
      renderHtmlToPdf: vi.fn(),
    } as unknown as PdfRendererAdapter;

    const service = new ReportsService(prisma, auditService, pdfRenderer);

    const accBuf = await service.exportStudentsExcel(accountantActor);
    const accWb = new ExcelJS.Workbook();
    await accWb.xlsx.load(accBuf as unknown as ArrayBuffer);
    const accHeaders = accWb.getWorksheet('Students')?.getRow(1).values as Array<
      string | undefined
    >;
    expect(accHeaders).not.toContain('Medical Flags');

    const admBuf = await service.exportStudentsExcel(adminActor);
    const admWb = new ExcelJS.Workbook();
    await admWb.xlsx.load(admBuf as unknown as ArrayBuffer);
    const admHeaders = admWb.getWorksheet('Students')?.getRow(1).values as Array<
      string | undefined
    >;
    expect(admHeaders).toContain('Medical Flags');
  });
});
