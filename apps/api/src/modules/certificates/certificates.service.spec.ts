import { describe, expect, it, vi } from 'vitest';
import type { PdfRendererAdapter } from '../../common/pdf/pdf-renderer.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { CertificatesService } from './certificates.service.js';

const adminActor: AuthenticatedUser = {
  userId: 'admin-1',
  schoolId: 'school-1',
  role: 'ADMIN',
  email: 'admin@edumanage.pk',
  phone: null,
  mfaVerified: true,
};

describe('CertificatesService (Phase 9 TC, Bonafide & QR ID Cards)', () => {
  it('issues a numbered TC and marks student TRANSFERRED atomically', async () => {
    const mockDb = {
      student: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'stu-1',
          admissionNo: 'ADM-001',
          fullName: 'Zainab Ali',
          enrollments: [{ id: 'en-1' }],
        }),
      },
      studentCertificate: {
        count: vi.fn().mockResolvedValue(2),
      },
    };

    const tx = {
      studentCertificate: {
        create: vi.fn().mockResolvedValue({
          id: 'cert-1',
          studentId: 'stu-1',
          type: 'TRANSFER',
          serialNumber: `TC-${new Date().getUTCFullYear()}-0003`,
          reason: 'Family relocation',
          conductRemark: 'Excellent',
          issuedAt: new Date('2026-12-29T00:00:00.000Z'),
          student: { admissionNo: 'ADM-001', fullName: 'Zainab Ali' },
          issuedBy: { fullName: 'Principal Admin' },
        }),
      },
      student: { update: vi.fn() },
      studentEnrollment: { update: vi.fn() },
    };

    const prisma = {
      forSchool: vi.fn().mockReturnValue(mockDb),
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;
    const auditService = { record: vi.fn() } as unknown as AuditService;
    const pdfRenderer = {
      renderHtmlToPdf: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4')),
    } as unknown as PdfRendererAdapter;

    const service = new CertificatesService(prisma, auditService, pdfRenderer);
    const issued = await service.issue(adminActor, {
      studentId: 'stu-1',
      type: 'TRANSFER',
      reason: 'Family relocation',
      conductRemark: 'Excellent',
      markAsTransferred: true,
    });

    expect(issued.serialNumber).toMatch(/^TC-\d{4}-0003$/);
    expect(tx.student.update).toHaveBeenCalledWith({
      where: { id: 'stu-1' },
      data: { status: 'TRANSFERRED' },
    });
    expect(tx.studentEnrollment.update).toHaveBeenCalled();
  });
});
