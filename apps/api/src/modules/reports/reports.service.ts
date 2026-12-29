import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import {
  DEFAULT_TIMEZONE,
  formatPkrFromPaisa,
  type RoleDashboardDto,
  type SchoolSettingsDto,
  type UpdateSchoolSettingsInput,
} from '@edumanage/shared';
import {
  PDF_RENDERER,
  type PdfRendererAdapter,
} from '../../common/pdf/pdf-renderer.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { getTodayInTimezone } from '../attendance/attendance.service.js';
import { AuditService } from '../audit/audit.service.js';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(PDF_RENDERER)
    private readonly pdfRenderer: PdfRendererAdapter,
  ) {}

  // --- Role-Specific Dashboard KPIs ---
  async getDashboard(actor: AuthenticatedUser): Promise<RoleDashboardDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const todayStr = getTodayInTimezone(DEFAULT_TIMEZONE);
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

    if (actor.role === 'ADMIN') {
      const [
        totalStudents,
        activeStaff,
        pendingGuardianships,
        todayRecords,
        invoices,
        publishedExams,
        activeNotices,
      ] = await Promise.all([
        db.student.count({ where: { status: 'ACTIVE' } }),
        db.staffProfile.count({ where: { isActive: true } }),
        db.guardianship.count({ where: { status: 'PENDING' } }),
        db.attendanceRecord.findMany({
          where: { session: { date: todayDate, mode: 'DAILY' } },
          select: { status: true },
        }),
        db.feeInvoice.findMany({
          select: { totalPaisa: true, paidPaisa: true, status: true, dueDate: true },
        }),
        db.examTerm.count({ where: { status: 'PUBLISHED' } }),
        db.notice.count(),
      ]);

      const totalAtt = todayRecords.length;
      const presentAtt = todayRecords.filter((r) => r.status !== 'ABSENT').length;
      const todayAttendancePct =
        totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 1000) / 10 : 0;

      const collectedPaisa = invoices.reduce((s, i) => s + i.paidPaisa, 0);
      const outstandingPaisa = invoices.reduce(
        (s, i) => s + Math.max(0, i.totalPaisa - i.paidPaisa),
        0,
      );
      const overdueCount = invoices.filter(
        (i) =>
          (i.status === 'UNPAID' || i.status === 'PARTIAL') &&
          i.dueDate < todayDate,
      ).length;

      return {
        role: 'ADMIN',
        asOfDate: todayStr,
        metrics: {
          totalStudents,
          activeStaff,
          pendingGuardianships,
          todayAttendancePct,
          collectedPaisa,
          collectedFormatted: formatPkrFromPaisa(collectedPaisa),
          outstandingPaisa,
          outstandingFormatted: formatPkrFromPaisa(outstandingPaisa),
          overdueInvoices: overdueCount,
          publishedExams,
          activeNotices,
        },
      };
    }

    if (actor.role === 'ACCOUNTANT') {
      const [invoices, draftStructures, draftConcessions] = await Promise.all([
        db.feeInvoice.findMany({
          select: { totalPaisa: true, paidPaisa: true, status: true, dueDate: true },
        }),
        db.feeStructure.count({ where: { approvalStatus: 'DRAFT' } }),
        db.studentConcession.count({ where: { approvalStatus: 'DRAFT' } }),
      ]);

      const billedPaisa = invoices.reduce((s, i) => s + i.totalPaisa, 0);
      const collectedPaisa = invoices.reduce((s, i) => s + i.paidPaisa, 0);
      const outstandingPaisa = Math.max(0, billedPaisa - collectedPaisa);
      const overdueInvoices = invoices.filter(
        (i) =>
          (i.status === 'UNPAID' || i.status === 'PARTIAL') &&
          i.dueDate < todayDate,
      ).length;

      return {
        role: 'ACCOUNTANT',
        asOfDate: todayStr,
        metrics: {
          billedPaisa,
          billedFormatted: formatPkrFromPaisa(billedPaisa),
          collectedPaisa,
          collectedFormatted: formatPkrFromPaisa(collectedPaisa),
          outstandingPaisa,
          outstandingFormatted: formatPkrFromPaisa(outstandingPaisa),
          overdueInvoices,
          pendingApprovals: draftStructures + draftConcessions,
        },
      };
    }

    if (actor.role === 'TEACHER') {
      const assignments = await db.teacherAssignment.findMany({
        where: { teacherUserId: actor.userId },
        select: { classSectionId: true },
      });
      const classIds = [...new Set(assignments.map((a) => a.classSectionId))];
      const [assignedStudents, todayMarkedSessions, draftPapers, homeworkCount] =
        await Promise.all([
          db.studentEnrollment.count({
            where: { classSectionId: { in: classIds }, status: 'ENROLLED' },
          }),
          db.attendanceSession.count({
            where: { classSectionId: { in: classIds }, date: todayDate },
          }),
          db.examSubjectPaper.count({
            where: { classSectionId: { in: classIds }, workflowStatus: 'DRAFT' },
          }),
          db.homeworkEntry.count({ where: { teacherUserId: actor.userId } }),
        ]);

      return {
        role: 'TEACHER',
        asOfDate: todayStr,
        metrics: {
          assignedClasses: classIds.length,
          assignedStudents,
          todayMarkedSessions,
          draftPapers,
          homeworkPosted: homeworkCount,
        },
      };
    }

    // PARENT
    const links = await db.guardianship.findMany({
      where: { parentUserId: actor.userId, status: 'VERIFIED' },
      select: { studentId: true },
    });
    const childIds = links.map((l) => l.studentId);
    const unpaidInvoices = await db.feeInvoice.findMany({
      where: {
        studentId: { in: childIds },
        status: { in: ['UNPAID', 'PARTIAL'] },
      },
      select: { totalPaisa: true, paidPaisa: true },
    });
    const totalDuePaisa = unpaidInvoices.reduce(
      (s, i) => s + Math.max(0, i.totalPaisa - i.paidPaisa),
      0,
    );

    return {
      role: 'PARENT',
      asOfDate: todayStr,
      metrics: {
        verifiedChildren: childIds.length,
        totalDuePaisa,
        totalDueFormatted: formatPkrFromPaisa(totalDuePaisa),
        unpaidInvoiceCount: unpaidInvoices.length,
      },
    };
  }

  // --- Excel (.xlsx) & PDF Exports ---
  async exportFeesExcel(schoolId: string): Promise<Buffer> {
    const invoices = await this.prisma.forSchool(schoolId).feeInvoice.findMany({
      include: {
        student: { select: { admissionNo: true, fullName: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { invoiceNumber: 'asc' }],
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'EduManage SMS';
    const sheet = workbook.addWorksheet('Fee Collection Report');

    sheet.columns = [
      { header: 'Invoice #', key: 'invoiceNumber', width: 18 },
      { header: 'Adm No', key: 'admissionNo', width: 14 },
      { header: 'Student Name', key: 'studentName', width: 24 },
      { header: 'Period', key: 'billingPeriod', width: 14 },
      { header: 'Due Date', key: 'dueDate', width: 14 },
      { header: 'Total (PKR)', key: 'totalPkr', width: 15 },
      { header: 'Paid (PKR)', key: 'paidPkr', width: 15 },
      { header: 'Balance (PKR)', key: 'balancePkr', width: 15 },
      { header: 'Status', key: 'status', width: 12 },
    ];
    sheet.getRow(1).font = { bold: true };

    for (const inv of invoices) {
      sheet.addRow({
        invoiceNumber: inv.invoiceNumber,
        admissionNo: inv.student.admissionNo,
        studentName: inv.student.fullName,
        billingPeriod: inv.billingPeriod,
        dueDate: inv.dueDate.toISOString().slice(0, 10),
        totalPkr: inv.totalPaisa / 100,
        paidPkr: inv.paidPaisa / 100,
        balancePkr: Math.max(0, inv.totalPaisa - inv.paidPaisa) / 100,
        status: inv.status,
      });
    }

    const raw = await workbook.xlsx.writeBuffer();
    return Buffer.from(raw);
  }

  async exportFeesPdf(schoolId: string): Promise<Buffer> {
    const [school, invoices] = await Promise.all([
      this.prisma.school.findUnique({ where: { id: schoolId } }),
      this.prisma.forSchool(schoolId).feeInvoice.findMany({
        include: {
          student: { select: { admissionNo: true, fullName: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { invoiceNumber: 'asc' }],
      }),
    ]);

    const totalBilled = invoices.reduce((s, i) => s + i.totalPaisa, 0);
    const totalPaid = invoices.reduce((s, i) => s + i.paidPaisa, 0);
    const totalDue = Math.max(0, totalBilled - totalPaid);

    const rows = invoices
      .map(
        (i) => `
      <tr>
        <td>${escapeHtml(i.invoiceNumber)}</td>
        <td>${escapeHtml(i.student.fullName)} (${escapeHtml(i.student.admissionNo)})</td>
        <td>${escapeHtml(i.billingPeriod)}</td>
        <td>${escapeHtml(i.dueDate.toISOString().slice(0, 10))}</td>
        <td class="num">${escapeHtml(formatPkrFromPaisa(i.totalPaisa))}</td>
        <td class="num">${escapeHtml(formatPkrFromPaisa(i.paidPaisa))}</td>
        <td class="num">${escapeHtml(formatPkrFromPaisa(Math.max(0, i.totalPaisa - i.paidPaisa)))}</td>
        <td>${escapeHtml(i.status)}</td>
      </tr>`,
      )
      .join('');

    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8" />
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #111827; }
  h1 { margin: 0; color: #1e3a8a; }
  .meta { margin: 6px 0 14px; color: #475569; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #eff6ff; color: #1e3a8a; }
  .num { text-align: right; }
</style></head>
<body>
  <h1>${escapeHtml(school?.name ?? 'EduManage')} — Fee Collection Summary</h1>
  <p class="meta">Billed: <strong>${escapeHtml(formatPkrFromPaisa(totalBilled))}</strong> · Collected: <strong>${escapeHtml(formatPkrFromPaisa(totalPaid))}</strong> · Outstanding: <strong>${escapeHtml(formatPkrFromPaisa(totalDue))}</strong></p>
  <table>
    <thead><tr><th>Invoice #</th><th>Student</th><th>Period</th><th>Due</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body></html>`;

    return this.pdfRenderer.renderHtmlToPdf(html);
  }

  async exportAttendanceExcel(
    actor: AuthenticatedUser,
    month: string,
  ): Promise<Buffer> {
    const db = this.prisma.forSchool(actor.schoolId);
    const [yearStr, monthStr] = month.split('-');
    const y = Number.parseInt(yearStr ?? '2026', 10);
    const m = Number.parseInt(monthStr ?? '12', 10);
    const start = new Date(Date.UTC(y, m - 1, 1));
    const end = new Date(Date.UTC(y, m, 0));

    let classSectionFilter: string[] | undefined;
    if (actor.role === 'TEACHER') {
      const assigns = await db.teacherAssignment.findMany({
        where: { teacherUserId: actor.userId },
        select: { classSectionId: true },
      });
      classSectionFilter = assigns.map((a) => a.classSectionId);
    }

    const records = await db.attendanceRecord.findMany({
      where: {
        session: {
          date: { gte: start, lte: end },
          ...(classSectionFilter
            ? { classSectionId: { in: classSectionFilter } }
            : {}),
        },
      },
      include: {
        student: { select: { admissionNo: true, fullName: true } },
        session: {
          select: {
            date: true,
            mode: true,
            classSection: { select: { gradeName: true, sectionName: true } },
          },
        },
      },
      orderBy: [{ session: { date: 'asc' } }],
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(`Attendance ${month}`);
    sheet.columns = [
      { header: 'Date', key: 'date', width: 14 },
      { header: 'Class', key: 'className', width: 18 },
      { header: 'Adm No', key: 'admissionNo', width: 14 },
      { header: 'Student', key: 'studentName', width: 24 },
      { header: 'Mode', key: 'mode', width: 10 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Remarks', key: 'remarks', width: 24 },
    ];
    sheet.getRow(1).font = { bold: true };

    for (const r of records) {
      sheet.addRow({
        date: r.session.date.toISOString().slice(0, 10),
        className: `${r.session.classSection.gradeName} - ${r.session.classSection.sectionName}`,
        admissionNo: r.student.admissionNo,
        studentName: r.student.fullName,
        mode: r.session.mode,
        status: r.status,
        remarks: r.remarks ?? '',
      });
    }

    const raw = await workbook.xlsx.writeBuffer();
    return Buffer.from(raw);
  }

  async exportStudentsExcel(actor: AuthenticatedUser): Promise<Buffer> {
    const students = await this.prisma
      .forSchool(actor.schoolId)
      .student.findMany({
        include: {
          enrollments: {
            where: { status: 'ENROLLED' },
            include: {
              classSection: { select: { gradeName: true, sectionName: true } },
            },
            take: 1,
          },
        },
        orderBy: { admissionNo: 'asc' },
      });

    const isAccountant = actor.role === 'ACCOUNTANT';
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Students');
    sheet.columns = [
      { header: 'Adm No', key: 'admissionNo', width: 14 },
      { header: 'Full Name', key: 'fullName', width: 24 },
      { header: 'Class / Section', key: 'className', width: 18 },
      { header: 'Roll #', key: 'rollNumber', width: 10 },
      { header: 'Status', key: 'status', width: 12 },
      // Medical flags strictly omitted for Accountant!
      ...(!isAccountant
        ? [{ header: 'Medical Flags', key: 'medicalFlags', width: 28 }]
        : []),
    ];
    sheet.getRow(1).font = { bold: true };

    for (const st of students) {
      const enr = st.enrollments[0];
      sheet.addRow({
        admissionNo: st.admissionNo,
        fullName: st.fullName,
        className: enr
          ? `${enr.classSection.gradeName} - ${enr.classSection.sectionName}`
          : 'Unassigned',
        rollNumber: enr?.rollNumber ?? '',
        status: st.status,
        ...(!isAccountant ? { medicalFlags: st.medicalFlags ?? '' } : {}),
      });
    }

    const raw = await workbook.xlsx.writeBuffer();
    return Buffer.from(raw);
  }

  // --- School Branding & Settings ---
  async getSchoolSettings(schoolId: string): Promise<SchoolSettingsDto> {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
    });
    if (!school) throw new NotFoundException('School not found');
    return {
      id: school.id,
      code: school.code,
      name: school.name,
      currency: school.currency,
      timezone: school.timezone,
      address: school.address,
      phone: school.phone,
      email: school.email,
      motto: school.motto,
      attendanceDefaulterThreshold: school.attendanceDefaulterThreshold,
      primaryColor: school.primaryColor,
    };
  }

  async updateSchoolSettings(
    actor: AuthenticatedUser,
    input: UpdateSchoolSettingsInput,
  ): Promise<SchoolSettingsDto> {
    const existing = await this.prisma.school.findUnique({
      where: { id: actor.schoolId },
    });
    if (!existing) throw new NotFoundException('School not found');

    const updated = await this.prisma.school.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.motto !== undefined ? { motto: input.motto } : {}),
        ...(input.attendanceDefaulterThreshold !== undefined
          ? {
              attendanceDefaulterThreshold: input.attendanceDefaulterThreshold,
            }
          : {}),
        ...(input.primaryColor !== undefined
          ? { primaryColor: input.primaryColor }
          : {}),
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SCHOOL_SETTINGS_UPDATED',
      entityType: 'School',
      entityId: existing.id,
      before: {
        name: existing.name,
        attendanceDefaulterThreshold: existing.attendanceDefaulterThreshold,
      },
      after: {
        name: updated.name,
        attendanceDefaulterThreshold: updated.attendanceDefaulterThreshold,
      },
    });

    return this.getSchoolSettings(updated.id);
  }
}
