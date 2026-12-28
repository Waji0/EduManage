import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateExamPaperInput,
  CreateExamTermInput,
  CreateGradingSchemeInput,
  ExamPaperDto,
  ExamTermDto,
  GradeBand,
  GradingSchemeDto,
  MarkSheetDto,
  ReportCardSubjectRowDto,
  StudentReportCardDto,
  UpsertMarksInput,
} from '@edumanage/shared';
import {
  PDF_RENDERER,
  type PdfRendererAdapter,
} from '../../common/pdf/pdf-renderer.adapter.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { buildReportCardHtml } from './report-card.template.js';

export function resolveGradeBand(
  percentage: number,
  bands: GradeBand[],
): GradeBand {
  const clamped = Math.max(0, Math.min(100, percentage));
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  for (const band of sorted) {
    if (clamped >= band.minPercent && clamped <= band.maxPercent) {
      return band;
    }
  }
  return (
    sorted[sorted.length - 1] ?? {
      minPercent: 0,
      maxPercent: 49.99,
      grade: 'F',
      gpa: 0,
      remark: 'Needs Improvement',
    }
  );
}

@Injectable()
export class ExamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(PDF_RENDERER)
    private readonly pdfRenderer: PdfRendererAdapter,
  ) {}

  // --- Grading Schemes ---
  async listGradingSchemes(schoolId: string): Promise<GradingSchemeDto[]> {
    const schemes = await this.prisma
      .forSchool(schoolId)
      .gradingScheme.findMany({
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      });
    return schemes.map((s) => ({
      id: s.id,
      name: s.name,
      isDefault: s.isDefault,
      bands: (s.bands as unknown as GradeBand[]) ?? [],
    }));
  }

  async createGradingScheme(
    actor: AuthenticatedUser,
    input: CreateGradingSchemeInput,
  ): Promise<GradingSchemeDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const dup = await db.gradingScheme.findFirst({ where: { name: input.name } });
    if (dup) {
      throw new ConflictException(`Grading scheme "${input.name}" already exists`);
    }

    if (input.isDefault) {
      await db.gradingScheme.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }

    const created = await db.gradingScheme.create({
      data: {
        schoolId: actor.schoolId,
        name: input.name,
        isDefault: input.isDefault ?? false,
        bands: input.bands as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      id: created.id,
      name: created.name,
      isDefault: created.isDefault,
      bands: (created.bands as unknown as GradeBand[]) ?? [],
    };
  }

  // --- Exam Terms & Papers ---
  async listExamTerms(schoolId: string): Promise<ExamTermDto[]> {
    const terms = await this.prisma.forSchool(schoolId).examTerm.findMany({
      include: { _count: { select: { papers: true } } },
      orderBy: { startDate: 'desc' },
    });
    return terms.map((t) => ({
      id: t.id,
      academicYearId: t.academicYearId,
      gradingSchemeId: t.gradingSchemeId,
      name: t.name,
      weightagePercent: t.weightagePercent,
      startDate: t.startDate.toISOString().slice(0, 10),
      endDate: t.endDate.toISOString().slice(0, 10),
      status: t.status,
      publishedAt: t.publishedAt ? t.publishedAt.toISOString() : null,
      paperCount: t._count.papers,
    }));
  }

  async createExamTerm(
    actor: AuthenticatedUser,
    input: CreateExamTermInput,
  ): Promise<ExamTermDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const [year, scheme] = await Promise.all([
      db.academicYear.findFirst({ where: { id: input.academicYearId } }),
      db.gradingScheme.findFirst({ where: { id: input.gradingSchemeId } }),
    ]);
    if (!year) throw new NotFoundException('Academic year not found');
    if (!scheme) throw new NotFoundException('Grading scheme not found');

    const dup = await db.examTerm.findFirst({
      where: { academicYearId: input.academicYearId, name: input.name },
    });
    if (dup) {
      throw new ConflictException(`Exam term "${input.name}" already exists`);
    }

    const created = await db.examTerm.create({
      data: {
        schoolId: actor.schoolId,
        academicYearId: input.academicYearId,
        gradingSchemeId: input.gradingSchemeId,
        name: input.name,
        weightagePercent: input.weightagePercent,
        startDate: new Date(`${input.startDate}T00:00:00.000Z`),
        endDate: new Date(`${input.endDate}T00:00:00.000Z`),
        status: 'DRAFT',
      },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'EXAM_TERM_CREATED',
      entityType: 'ExamTerm',
      entityId: created.id,
      after: { name: created.name, weightagePercent: created.weightagePercent },
    });

    return {
      id: created.id,
      academicYearId: created.academicYearId,
      gradingSchemeId: created.gradingSchemeId,
      name: created.name,
      weightagePercent: created.weightagePercent,
      startDate: created.startDate.toISOString().slice(0, 10),
      endDate: created.endDate.toISOString().slice(0, 10),
      status: created.status,
      publishedAt: null,
      paperCount: 0,
    };
  }

  async createExamPaper(
    actor: AuthenticatedUser,
    termId: string,
    input: CreateExamPaperInput,
  ): Promise<ExamPaperDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const [term, section, subject] = await Promise.all([
      db.examTerm.findFirst({ where: { id: termId } }),
      db.classSection.findFirst({ where: { id: input.classSectionId } }),
      db.subject.findFirst({ where: { id: input.subjectId } }),
    ]);

    if (!term) throw new NotFoundException('Exam term not found');
    if (!section) throw new NotFoundException('Class section not found');
    if (!subject) throw new NotFoundException('Subject not found');

    const dup = await db.examSubjectPaper.findFirst({
      where: {
        examTermId: term.id,
        classSectionId: section.id,
        subjectId: subject.id,
      },
    });
    if (dup) {
      throw new ConflictException(
        `Exam paper for ${subject.name} already exists in this class & term`,
      );
    }

    const created = await db.examSubjectPaper.create({
      data: {
        schoolId: actor.schoolId,
        examTermId: term.id,
        classSectionId: section.id,
        subjectId: subject.id,
        maxMarks: input.maxMarks,
        passingMarks: input.passingMarks,
        examDate: input.examDate
          ? new Date(`${input.examDate}T00:00:00.000Z`)
          : null,
        workflowStatus: 'DRAFT',
      },
    });

    return {
      id: created.id,
      examTermId: term.id,
      examTermName: term.name,
      examTermStatus: term.status,
      classSection: {
        id: section.id,
        gradeName: section.gradeName,
        sectionName: section.sectionName,
      },
      subject: {
        id: subject.id,
        code: subject.code,
        name: subject.name,
        isCoScholastic: subject.isCoScholastic,
      },
      maxMarks: created.maxMarks,
      passingMarks: created.passingMarks,
      examDate: created.examDate
        ? created.examDate.toISOString().slice(0, 10)
        : null,
      workflowStatus: created.workflowStatus,
      enteredCount: 0,
    };
  }

  async listPapers(
    actor: AuthenticatedUser,
    termId?: string,
  ): Promise<ExamPaperDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const papers = await db.examSubjectPaper.findMany({
      where: termId ? { examTermId: termId } : {},
      include: {
        examTerm: { select: { id: true, name: true, status: true } },
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: {
          select: { id: true, code: true, name: true, isCoScholastic: true },
        },
        _count: { select: { marks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    let filtered = papers;
    if (actor.role === 'TEACHER') {
      const assignments = await db.teacherAssignment.findMany({
        where: { teacherUserId: actor.userId },
      });
      filtered = papers.filter((p) =>
        assignments.some(
          (a) =>
            a.classSectionId === p.classSectionId &&
            (a.assignmentRole === 'CLASS_TEACHER' ||
              (a.assignmentRole === 'SUBJECT_TEACHER' &&
                a.subjectId === p.subjectId)),
        ),
      );
    }

    return filtered.map((p) => ({
      id: p.id,
      examTermId: p.examTerm.id,
      examTermName: p.examTerm.name,
      examTermStatus: p.examTerm.status,
      classSection: p.classSection,
      subject: p.subject,
      maxMarks: p.maxMarks,
      passingMarks: p.passingMarks,
      examDate: p.examDate ? p.examDate.toISOString().slice(0, 10) : null,
      workflowStatus: p.workflowStatus,
      enteredCount: p._count.marks,
    }));
  }

  private async assertTeacherAssignedToPaper(
    actor: AuthenticatedUser,
    classSectionId: string,
    subjectId: string,
    paperId: string,
  ): Promise<void> {
    if (actor.role === 'ADMIN') return;

    const assignment = await this.prisma
      .forSchool(actor.schoolId)
      .teacherAssignment.findFirst({
        where: {
          teacherUserId: actor.userId,
          classSectionId,
          OR: [
            { assignmentRole: 'CLASS_TEACHER' },
            { assignmentRole: 'SUBJECT_TEACHER', subjectId },
          ],
        },
      });

    if (!assignment) {
      await this.auditService.record({
        schoolId: actor.schoolId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'EXAM_MARKS_UNAUTHORIZED_ATTEMPT',
        entityType: 'ExamSubjectPaper',
        entityId: paperId,
        after: { classSectionId, subjectId },
      });
      throw new ForbiddenException(
        'You are not assigned to enter marks for this class and subject',
      );
    }
  }

  async getMarkSheet(
    actor: AuthenticatedUser,
    paperId: string,
  ): Promise<MarkSheetDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const paper = await db.examSubjectPaper.findFirst({
      where: { id: paperId },
      include: {
        examTerm: { select: { id: true, name: true, status: true } },
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
        subject: {
          select: { id: true, code: true, name: true, isCoScholastic: true },
        },
        marks: true,
      },
    });
    if (!paper) throw new NotFoundException('Exam paper not found');

    await this.assertTeacherAssignedToPaper(
      actor,
      paper.classSectionId,
      paper.subjectId,
      paper.id,
    );

    const enrollments = await db.studentEnrollment.findMany({
      where: { classSectionId: paper.classSectionId, status: 'ENROLLED' },
      include: {
        student: { select: { id: true, admissionNo: true, fullName: true } },
      },
      orderBy: { rollNumber: 'asc' },
    });

    const markByStudent = new Map(paper.marks.map((m) => [m.studentId, m]));
    const canEdit =
      actor.role === 'ADMIN' || paper.workflowStatus === 'DRAFT';

    return {
      paper: {
        id: paper.id,
        examTermId: paper.examTerm.id,
        examTermName: paper.examTerm.name,
        examTermStatus: paper.examTerm.status,
        classSection: paper.classSection,
        subject: paper.subject,
        maxMarks: paper.maxMarks,
        passingMarks: paper.passingMarks,
        examDate: paper.examDate
          ? paper.examDate.toISOString().slice(0, 10)
          : null,
        workflowStatus: paper.workflowStatus,
        enteredCount: paper.marks.length,
      },
      canEdit,
      rows: enrollments.map((e) => {
        const mark = markByStudent.get(e.student.id);
        return {
          studentId: e.student.id,
          admissionNo: e.student.admissionNo,
          fullName: e.student.fullName,
          rollNumber: e.rollNumber,
          markStatus: mark?.markStatus ?? 'PRESENT',
          marksObtained: mark?.marksObtained ?? null,
          coScholasticGrade: mark?.coScholasticGrade ?? null,
          remarks: mark?.remarks ?? null,
        };
      }),
    };
  }

  async upsertMarks(
    actor: AuthenticatedUser,
    paperId: string,
    input: UpsertMarksInput,
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const paper = await db.examSubjectPaper.findFirst({
      where: { id: paperId },
      include: {
        subject: { select: { isCoScholastic: true } },
      },
    });
    if (!paper) throw new NotFoundException('Exam paper not found');

    await this.assertTeacherAssignedToPaper(
      actor,
      paper.classSectionId,
      paper.subjectId,
      paper.id,
    );

    if (actor.role === 'TEACHER' && paper.workflowStatus !== 'DRAFT') {
      throw new ForbiddenException(
        `Paper is locked in ${paper.workflowStatus} state. Ask Admin to reopen for edits.`,
      );
    }

    if (
      actor.role === 'ADMIN' &&
      paper.workflowStatus === 'PUBLISHED' &&
      !input.overrideReason
    ) {
      throw new BadRequestException(
        'overrideReason is required when editing marks after publication',
      );
    }

    // Validate all entries against maxMarks & AB/EX rules
    for (const entry of input.entries) {
      if (entry.markStatus === 'PRESENT' && !paper.subject.isCoScholastic) {
        if (
          entry.marksObtained === undefined ||
          entry.marksObtained === null
        ) {
          throw new BadRequestException(
            `marksObtained is required for PRESENT student ${entry.studentId}`,
          );
        }
        if (entry.marksObtained < 0 || entry.marksObtained > paper.maxMarks) {
          throw new BadRequestException(
            `Marks (${entry.marksObtained}) must be between 0 and ${paper.maxMarks}`,
          );
        }
      }
    }

    await this.prisma.$transaction(async (tx) => {
      for (const entry of input.entries) {
        const numericMarks =
          entry.markStatus === 'PRESENT' && !paper.subject.isCoScholastic
            ? (entry.marksObtained ?? 0)
            : null;

        await tx.studentMark.upsert({
          where: {
            schoolId_examPaperId_studentId: {
              schoolId: actor.schoolId,
              examPaperId: paper.id,
              studentId: entry.studentId,
            },
          },
          update: {
            markStatus: entry.markStatus,
            marksObtained: numericMarks,
            coScholasticGrade: entry.coScholasticGrade ?? null,
            remarks: entry.remarks ?? null,
            updatedByUserId: actor.userId,
          },
          create: {
            schoolId: actor.schoolId,
            examPaperId: paper.id,
            studentId: entry.studentId,
            markStatus: entry.markStatus,
            marksObtained: numericMarks,
            coScholasticGrade: entry.coScholasticGrade ?? null,
            remarks: entry.remarks ?? null,
            enteredByUserId: actor.userId,
          },
        });
      }
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action:
        paper.workflowStatus === 'PUBLISHED'
          ? 'EXAM_MARKS_ADMIN_CORRECTION'
          : 'EXAM_MARKS_SAVED',
      entityType: 'ExamSubjectPaper',
      entityId: paper.id,
      after: {
        entriesCount: input.entries.length,
        overrideReason: input.overrideReason ?? null,
      },
    });

    return { savedCount: input.entries.length, paperId: paper.id };
  }

  async transitionPaperStatus(
    actor: AuthenticatedUser,
    paperId: string,
    target: 'SUBMITTED' | 'APPROVED' | 'DRAFT',
  ) {
    const db = this.prisma.forSchool(actor.schoolId);
    const paper = await db.examSubjectPaper.findFirst({
      where: { id: paperId },
    });
    if (!paper) throw new NotFoundException('Exam paper not found');

    if (target === 'SUBMITTED') {
      await this.assertTeacherAssignedToPaper(
        actor,
        paper.classSectionId,
        paper.subjectId,
        paper.id,
      );
      if (paper.workflowStatus !== 'DRAFT') {
        throw new BadRequestException('Only DRAFT papers can be submitted');
      }
    } else if (actor.role !== 'ADMIN') {
      throw new ForbiddenException('Only Admin can approve or reopen papers');
    }

    const updated = await this.prisma.examSubjectPaper.update({
      where: { id: paper.id },
      data: { workflowStatus: target },
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: `EXAM_PAPER_${target}`,
      entityType: 'ExamSubjectPaper',
      entityId: paper.id,
      before: { workflowStatus: paper.workflowStatus },
      after: { workflowStatus: target },
    });

    return updated;
  }

  async publishExamTerm(actor: AuthenticatedUser, termId: string) {
    const db = this.prisma.forSchool(actor.schoolId);
    const term = await db.examTerm.findFirst({ where: { id: termId } });
    if (!term) throw new NotFoundException('Exam term not found');

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.examSubjectPaper.updateMany({
        where: { schoolId: actor.schoolId, examTermId: term.id },
        data: { workflowStatus: 'PUBLISHED' },
      });
      return tx.examTerm.update({
        where: { id: term.id },
        data: {
          status: 'PUBLISHED',
          publishedAt: now,
          publishedById: actor.userId,
        },
      });
    });

    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'EXAM_TERM_PUBLISHED',
      entityType: 'ExamTerm',
      entityId: term.id,
      before: { status: term.status },
      after: { status: 'PUBLISHED', publishedAt: now.toISOString() },
    });

    return updated;
  }

  // --- Report Card Calculation & Playwright PDF ---
  async buildStudentReportCard(
    actor: AuthenticatedUser,
    termId: string,
    studentId: string,
  ): Promise<StudentReportCardDto> {
    const db = this.prisma.forSchool(actor.schoolId);
    const term = await db.examTerm.findFirst({
      where: { id: termId },
      include: {
        school: { select: { name: true } },
        academicYear: { select: { id: true, name: true } },
        gradingScheme: true,
      },
    });
    if (!term) throw new NotFoundException('Exam term not found');

    // Parents can ONLY view PUBLISHED report cards (return 404 to avoid leaking draft terms)
    if (actor.role === 'PARENT' && term.status !== 'PUBLISHED') {
      throw new NotFoundException('Report card is not published yet');
    }

    const enrollment = await db.studentEnrollment.findFirst({
      where: { studentId, academicYearId: term.academicYearId },
      include: {
        student: { select: { id: true, admissionNo: true, fullName: true } },
        classSection: {
          select: { id: true, gradeName: true, sectionName: true },
        },
      },
    });
    if (!enrollment) {
      throw new NotFoundException(
        'Student is not enrolled in this academic year',
      );
    }

    const [papers, attendanceRecords] = await Promise.all([
      db.examSubjectPaper.findMany({
        where: {
          examTermId: term.id,
          classSectionId: enrollment.classSectionId,
        },
        include: {
          subject: {
            select: { code: true, name: true, isCoScholastic: true },
          },
          marks: { where: { studentId } },
        },
        orderBy: { subject: { code: 'asc' } },
      }),
      db.attendanceRecord.findMany({
        where: { studentId },
        select: { status: true },
      }),
    ]);

    const bands = (term.gradingScheme.bands as unknown as GradeBand[]) ?? [];
    const subjects: ReportCardSubjectRowDto[] = [];
    let totalMaxMarks = 0;
    let totalObtainedMarks = 0;
    let failedAny = false;

    for (const p of papers) {
      const mark = p.marks[0];
      const markStatus = mark?.markStatus ?? 'PRESENT';

      if (p.subject.isCoScholastic) {
        subjects.push({
          subjectCode: p.subject.code,
          subjectName: p.subject.name,
          isCoScholastic: true,
          maxMarks: p.maxMarks,
          passingMarks: p.passingMarks,
          markStatus,
          marksObtained: null,
          coScholasticGrade: mark?.coScholasticGrade ?? '—',
          percentage: null,
          grade: mark?.coScholasticGrade ?? '—',
          passed: true,
          remarks: mark?.remarks ?? null,
        });
        continue;
      }

      if (markStatus === 'EXEMPT') {
        subjects.push({
          subjectCode: p.subject.code,
          subjectName: p.subject.name,
          isCoScholastic: false,
          maxMarks: p.maxMarks,
          passingMarks: p.passingMarks,
          markStatus: 'EXEMPT',
          marksObtained: null,
          coScholasticGrade: null,
          percentage: null,
          grade: 'EX',
          passed: true,
          remarks: mark?.remarks ?? 'Medical / Approved Exemption',
        });
        continue;
      }

      totalMaxMarks += p.maxMarks;

      if (markStatus === 'ABSENT') {
        failedAny = true;
        subjects.push({
          subjectCode: p.subject.code,
          subjectName: p.subject.name,
          isCoScholastic: false,
          maxMarks: p.maxMarks,
          passingMarks: p.passingMarks,
          markStatus: 'ABSENT',
          marksObtained: null,
          coScholasticGrade: null,
          percentage: 0,
          grade: 'AB',
          passed: false,
          remarks: mark?.remarks ?? 'Absent in exam',
        });
        continue;
      }

      const obtained = mark?.marksObtained ?? 0;
      totalObtainedMarks += obtained;
      const pct =
        p.maxMarks > 0
          ? Math.round((obtained / p.maxMarks) * 1000) / 10
          : 0;
      const band = resolveGradeBand(pct, bands);
      const passed = obtained >= p.passingMarks;
      if (!passed) failedAny = true;

      subjects.push({
        subjectCode: p.subject.code,
        subjectName: p.subject.name,
        isCoScholastic: false,
        maxMarks: p.maxMarks,
        passingMarks: p.passingMarks,
        markStatus: 'PRESENT',
        marksObtained: obtained,
        coScholasticGrade: null,
        percentage: pct,
        grade: band.grade,
        passed,
        remarks: mark?.remarks ?? band.remark,
      });
    }

    const overallPercentage =
      totalMaxMarks > 0
        ? Math.round((totalObtainedMarks / totalMaxMarks) * 1000) / 10
        : 0;
    const overallBand = resolveGradeBand(overallPercentage, bands);

    const totalAtt = attendanceRecords.length;
    const presentAtt = attendanceRecords.filter(
      (a) => a.status !== 'ABSENT',
    ).length;

    return {
      schoolName: term.school.name,
      academicYearName: term.academicYear.name,
      examTermId: term.id,
      examTermName: term.name,
      examTermStatus: term.status,
      publishedAt: term.publishedAt ? term.publishedAt.toISOString() : null,
      student: {
        id: enrollment.student.id,
        admissionNo: enrollment.student.admissionNo,
        fullName: enrollment.student.fullName,
        gradeName: enrollment.classSection.gradeName,
        sectionName: enrollment.classSection.sectionName,
        rollNumber: enrollment.rollNumber,
      },
      subjects,
      totalMaxMarks,
      totalObtainedMarks,
      overallPercentage,
      overallGrade: overallBand.grade,
      overallGpa: overallBand.gpa,
      overallRemark: overallBand.remark,
      result: failedAny || overallBand.grade === 'F' ? 'FAIL' : 'PASS',
      attendanceSummary: {
        totalDays: totalAtt,
        presentDays: presentAtt,
        percentage:
          totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 1000) / 10 : 100,
      },
    };
  }

  async listStudentReportCards(
    actor: AuthenticatedUser,
    studentId: string,
  ): Promise<StudentReportCardDto[]> {
    const db = this.prisma.forSchool(actor.schoolId);
    const terms = await db.examTerm.findMany({
      where: actor.role === 'PARENT' ? { status: 'PUBLISHED' } : {},
      orderBy: { startDate: 'desc' },
    });

    const cards: StudentReportCardDto[] = [];
    for (const t of terms) {
      try {
        const card = await this.buildStudentReportCard(actor, t.id, studentId);
        if (card.subjects.length > 0) {
          cards.push(card);
        }
      } catch {
        // Student not enrolled in that term's academic year
      }
    }
    return cards;
  }

  async renderReportCardPdf(
    actor: AuthenticatedUser,
    termId: string,
    studentId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const card = await this.buildStudentReportCard(actor, termId, studentId);
    const html = buildReportCardHtml(card);
    const buffer = await this.pdfRenderer.renderHtmlToPdf(html);
    const safeAdm = card.student.admissionNo.replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      buffer,
      filename: `ReportCard-${safeAdm}.pdf`,
    };
  }
}
