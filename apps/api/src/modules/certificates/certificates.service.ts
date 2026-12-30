import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import QRCode from 'qrcode';
import type {
  IssueCertificateInput,
  StudentCertificateDto,
} from '@edumanage/shared';
import {
  PDF_RENDERER,
  type PdfRendererAdapter,
} from '../../common/pdf/pdf-renderer.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

const PREFIX_MAP = {
  BONAFIDE: 'BON',
  TRANSFER: 'TC',
  ID_CARD: 'ID',
} as const;

@Injectable()
export class CertificatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(PDF_RENDERER)
    private readonly pdfRenderer: PdfRendererAdapter,
  ) {}

  async issue(
    actor: AuthenticatedUser,
    input: IssueCertificateInput,
  ): Promise<StudentCertificateDto> {
    const db = this.prisma.forSchool(actor.schoolId);

    const student = await db.student.findFirst({
      where: { id: input.studentId },
      include: {
        enrollments: {
          where: { status: 'ENROLLED' },
          take: 1,
        },
      },
    });
    if (!student) {
      throw new NotFoundException('Student not found');
    }

    const existingCount = await db.studentCertificate.count({
      where: { type: input.type },
    });
    const year = new Date().getUTCFullYear();
    const serialNumber = `${PREFIX_MAP[input.type]}-${year}-${String(existingCount + 1).padStart(4, '0')}`;

    const cert = await this.prisma.$transaction(async (tx) => {
      const created = await tx.studentCertificate.create({
        data: {
          schoolId: actor.schoolId,
          studentId: student.id,
          type: input.type,
          serialNumber,
          reason: input.reason ?? null,
          conductRemark: input.conductRemark ?? 'Good',
          issuedByUserId: actor.userId,
        },
        include: {
          student: { select: { admissionNo: true, fullName: true } },
          issuedBy: { select: { fullName: true } },
        },
      });

      if (input.type === 'TRANSFER' && input.markAsTransferred) {
        await tx.student.update({
          where: { id: student.id },
          data: { status: 'TRANSFERRED' },
        });
        const activeEnroll = student.enrollments[0];
        if (activeEnroll) {
          await tx.studentEnrollment.update({
            where: { id: activeEnroll.id },
            data: { status: 'TRANSFERRED_OUT', leftAt: new Date() },
          });
        }
      }

      return created;
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'CERTIFICATE_ISSUED',
      entityType: 'StudentCertificate',
      entityId: cert.id,
      after: {
        type: cert.type,
        serialNumber: cert.serialNumber,
        studentId: cert.studentId,
        markAsTransferred:
          input.type === 'TRANSFER' ? input.markAsTransferred : false,
      },
    });

    return {
      id: cert.id,
      studentId: cert.studentId,
      studentName: cert.student.fullName,
      admissionNo: cert.student.admissionNo,
      type: cert.type,
      serialNumber: cert.serialNumber,
      reason: cert.reason,
      conductRemark: cert.conductRemark,
      issuedByName: cert.issuedBy.fullName,
      issuedAt: cert.issuedAt.toISOString(),
    };
  }

  async list(schoolId: string): Promise<StudentCertificateDto[]> {
    const certs = await this.prisma
      .forSchool(schoolId)
      .studentCertificate.findMany({
        include: {
          student: { select: { admissionNo: true, fullName: true } },
          issuedBy: { select: { fullName: true } },
        },
        orderBy: { issuedAt: 'desc' },
        take: 100,
      });

    return certs.map((c) => ({
      id: c.id,
      studentId: c.studentId,
      studentName: c.student.fullName,
      admissionNo: c.student.admissionNo,
      type: c.type,
      serialNumber: c.serialNumber,
      reason: c.reason,
      conductRemark: c.conductRemark,
      issuedByName: c.issuedBy.fullName,
      issuedAt: c.issuedAt.toISOString(),
    }));
  }

  async renderPdf(actor: AuthenticatedUser, certId: string): Promise<Buffer> {
    const db = this.prisma.forSchool(actor.schoolId);
    const cert = await db.studentCertificate.findFirst({
      where: { id: certId },
      include: {
        school: true,
        student: {
          include: {
            enrollments: {
              include: {
                classSection: true,
                academicYear: true,
              },
              orderBy: { enrolledAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    if (!cert) {
      throw new NotFoundException('Certificate not found');
    }

    if (actor.role === 'PARENT') {
      const link = await db.guardianship.findFirst({
        where: {
          parentUserId: actor.userId,
          studentId: cert.studentId,
          status: 'VERIFIED',
        },
      });
      if (!link) {
        throw new NotFoundException('Certificate not found');
      }
      if (cert.type === 'TRANSFER') {
        throw new ForbiddenException(
          'Transfer Certificates must be collected from the School Office',
        );
      }
    }

    const latestEnroll = cert.student.enrollments[0];
    const className = latestEnroll
      ? `${latestEnroll.classSection.gradeName} - ${latestEnroll.classSection.sectionName}`
      : 'Unassigned';
    const yearName = latestEnroll?.academicYear.name ?? '';
    const issuedDate = cert.issuedAt.toISOString().slice(0, 10);
    const brandColor = cert.school.primaryColor || '#1e3a8a';

    if (cert.type === 'ID_CARD') {
      const qrDataUrl = await QRCode.toDataURL(
        `${cert.school.code}|${cert.student.admissionNo}|${cert.student.fullName}|${cert.serialNumber}`,
        { width: 120, margin: 1 },
      );

      const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8" />
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; display: flex; justify-content: center; padding: 32px; background: #f8fafc; }
  .card { width: 340px; border: 2px solid ${escapeHtml(brandColor)}; border-radius: 12px; overflow: hidden; background: #fff; }
  .header { background: ${escapeHtml(brandColor)}; color: #fff; padding: 14px 16px; text-align: center; }
  .header h1 { margin: 0; font-size: 16px; }
  .header p { margin: 3px 0 0; font-size: 10px; opacity: 0.9; }
  .body { padding: 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .info p { margin: 4px 0; font-size: 12px; color: #1e293b; }
  .name { font-size: 15px !important; font-weight: 700; color: #0f172a !important; }
  .footer { background: #f1f5f9; padding: 8px 16px; font-size: 10px; color: #475569; display: flex; justify-content: space-between; }
</style></head>
<body>
  <div class="card">
    <div class="header">
      <h1>${escapeHtml(cert.school.name)}</h1>
      <p>STUDENT IDENTITY CARD · ${escapeHtml(yearName)}</p>
    </div>
    <div class="body">
      <div class="info">
        <p class="name">${escapeHtml(cert.student.fullName)}</p>
        <p><strong>Adm #:</strong> ${escapeHtml(cert.student.admissionNo)}</p>
        <p><strong>Class:</strong> ${escapeHtml(className)}</p>
        <p><strong>Roll #:</strong> ${latestEnroll?.rollNumber ?? '—'}</p>
        <p><strong>Card #:</strong> ${escapeHtml(cert.serialNumber)}</p>
      </div>
      <img src="${qrDataUrl}" width="96" height="96" alt="QR" />
    </div>
    <div class="footer">
      <span>${escapeHtml(cert.school.phone ?? '')}</span>
      <span>Issued: ${escapeHtml(issuedDate)}</span>
    </div>
  </div>
</body></html>`;

      return this.pdfRenderer.renderHtmlToPdf(html);
    }

    const title =
      cert.type === 'TRANSFER'
        ? 'SCHOOL LEAVING / TRANSFER CERTIFICATE'
        : 'BONAFIDE STUDENT CERTIFICATE';

    const bodyParagraph =
      cert.type === 'TRANSFER'
        ? `This is to certify that <strong>${escapeHtml(cert.student.fullName)}</strong> (Admission No: <strong>${escapeHtml(cert.student.admissionNo)}</strong>) was a bonafide student of <strong>${escapeHtml(cert.school.name)}</strong> in class <strong>${escapeHtml(className)}</strong> (${escapeHtml(yearName)}). The student leaves the institution with conduct rated <strong>${escapeHtml(cert.conductRemark ?? 'Good')}</strong>.${cert.reason ? ` Reason for leaving: ${escapeHtml(cert.reason)}.` : ''}`
        : `This is to certify that <strong>${escapeHtml(cert.student.fullName)}</strong> (Admission No: <strong>${escapeHtml(cert.student.admissionNo)}</strong>) is a bonafide regular student of <strong>${escapeHtml(cert.school.name)}</strong>, currently enrolled in class <strong>${escapeHtml(className)}</strong> for the academic year <strong>${escapeHtml(yearName)}</strong>.${cert.reason ? ` Purpose: ${escapeHtml(cert.reason)}.` : ''}`;

    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8" />
<style>
  body { font-family: Georgia, 'Times New Roman', serif; padding: 36px; color: #111827; }
  .frame { border: 3px double ${escapeHtml(brandColor)}; padding: 32px; }
  .school { text-align: center; border-bottom: 2px solid ${escapeHtml(brandColor)}; padding-bottom: 14px; }
  .school h1 { margin: 0; color: ${escapeHtml(brandColor)}; font-size: 24px; }
  .school p { margin: 4px 0 0; font-size: 12px; color: #475569; }
  .meta { display: flex; justify-content: space-between; margin: 18px 0; font-size: 12px; }
  h2 { text-align: center; text-decoration: underline; margin: 24px 0; font-size: 18px; letter-spacing: 0.5px; }
  .content { font-size: 14px; line-height: 1.9; text-align: justify; margin: 20px 0 48px; }
  .sigs { display: flex; justify-content: space-between; margin-top: 64px; font-size: 12px; }
  .sig-box { border-top: 1px solid #334155; padding-top: 6px; width: 180px; text-align: center; }
</style></head>
<body>
  <div class="frame">
    <div class="school">
      <h1>${escapeHtml(cert.school.name)}</h1>
      <p>${escapeHtml(cert.school.address ?? '')} ${cert.school.phone ? `· ${escapeHtml(cert.school.phone)}` : ''}</p>
    </div>
    <div class="meta">
      <span><strong>Serial No:</strong> ${escapeHtml(cert.serialNumber)}</span>
      <span><strong>Date of Issue:</strong> ${escapeHtml(issuedDate)}</span>
    </div>
    <h2>${title}</h2>
    <p class="content">${bodyParagraph}</p>
    <div class="sigs">
      <div class="sig-box">Prepared By</div>
      <div class="sig-box">Principal Signature &amp; Stamp</div>
    </div>
  </div>
</body></html>`;

    return this.pdfRenderer.renderHtmlToPdf(html);
  }
}
