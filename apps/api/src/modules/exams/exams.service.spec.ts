import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PdfRendererAdapter } from '../../common/pdf/pdf-renderer.adapter.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { ExamsService, resolveGradeBand } from './exams.service.js';

describe('ExamsService security, lock workflow & grading math', () => {
  const teacherActor = {
    userId: 'teacher-1',
    schoolId: 'school-1',
    role: 'TEACHER' as const,
    mfaVerified: true,
    email: 'teacher@demo.edu.pk',
    phone: null,
  };

  const parentActor = {
    userId: 'parent-1',
    schoolId: 'school-1',
    role: 'PARENT' as const,
    mfaVerified: true,
    email: null,
    phone: '+923001112222',
  };

  const defaultBands = [
    { minPercent: 90, maxPercent: 100, grade: 'A+', gpa: 4.0, remark: 'Outstanding' },
    { minPercent: 80, maxPercent: 89.99, grade: 'A', gpa: 3.7, remark: 'Excellent' },
    { minPercent: 50, maxPercent: 79.99, grade: 'B', gpa: 3.0, remark: 'Good' },
    { minPercent: 0, maxPercent: 49.99, grade: 'F', gpa: 0.0, remark: 'Needs Improvement' },
  ];

  it('rejects unassigned teacher with 403 and writes EXAM_MARKS_UNAUTHORIZED_ATTEMPT audit log', async () => {
    const recordFn = vi.fn().mockResolvedValue(undefined);
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        examSubjectPaper: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'paper-1',
            classSectionId: 'sec-other',
            subjectId: 'sub-1',
            maxMarks: 100,
            workflowStatus: 'DRAFT',
            subject: { isCoScholastic: false },
          }),
        },
        teacherAssignment: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: recordFn } as unknown as AuditService;
    const pdfMock = { renderHtmlToPdf: vi.fn() } as PdfRendererAdapter;

    const service = new ExamsService(prismaMock, auditMock, pdfMock);

    await expect(
      service.upsertMarks(teacherActor, 'paper-1', {
        entries: [{ studentId: 'stu-1', markStatus: 'PRESENT', marksObtained: 85 }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(recordFn).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'EXAM_MARKS_UNAUTHORIZED_ATTEMPT' }),
    );
  });

  it('rejects marks exceeding maxMarks (400) and blocks teacher edits after SUBMITTED (403)', async () => {
    const prismaOverMax = {
      forSchool: vi.fn().mockReturnValue({
        examSubjectPaper: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'paper-1',
            classSectionId: 'sec-1',
            subjectId: 'sub-1',
            maxMarks: 50,
            workflowStatus: 'DRAFT',
            subject: { isCoScholastic: false },
          }),
        },
        teacherAssignment: {
          findFirst: vi.fn().mockResolvedValue({ id: 'ta-1' }),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;
    const pdfMock = { renderHtmlToPdf: vi.fn() } as PdfRendererAdapter;

    const service1 = new ExamsService(prismaOverMax, auditMock, pdfMock);
    await expect(
      service1.upsertMarks(teacherActor, 'paper-1', {
        entries: [{ studentId: 'stu-1', markStatus: 'PRESENT', marksObtained: 55 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const prismaLocked = {
      forSchool: vi.fn().mockReturnValue({
        examSubjectPaper: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'paper-1',
            classSectionId: 'sec-1',
            subjectId: 'sub-1',
            maxMarks: 100,
            workflowStatus: 'SUBMITTED',
            subject: { isCoScholastic: false },
          }),
        },
        teacherAssignment: {
          findFirst: vi.fn().mockResolvedValue({ id: 'ta-1' }),
        },
      }),
    } as unknown as PrismaService;

    const service2 = new ExamsService(prismaLocked, auditMock, pdfMock);
    await expect(
      service2.upsertMarks(teacherActor, 'paper-1', {
        entries: [{ studentId: 'stu-1', markStatus: 'PRESENT', marksObtained: 80 }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks Parent from viewing unpublished exam term (404) and excludes EXEMPT subjects from denominator', async () => {
    const prismaDraft = {
      forSchool: vi.fn().mockReturnValue({
        examTerm: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'term-1',
            status: 'DRAFT',
            school: { name: 'Demo' },
            academicYear: { id: 'yr-1', name: '2026-2027' },
            gradingScheme: { bands: defaultBands },
          }),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;
    const pdfMock = { renderHtmlToPdf: vi.fn() } as PdfRendererAdapter;

    const serviceDraft = new ExamsService(prismaDraft, auditMock, pdfMock);
    await expect(
      serviceDraft.buildStudentReportCard(parentActor, 'term-1', 'stu-1'),
    ).rejects.toBeInstanceOf(NotFoundException);

    const prismaPublished = {
      forSchool: vi.fn().mockReturnValue({
        examTerm: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'term-1',
            academicYearId: 'yr-1',
            name: 'Mid-Term',
            status: 'PUBLISHED',
            publishedAt: new Date('2026-12-27'),
            school: { name: 'Beacon Crescent School' },
            academicYear: { id: 'yr-1', name: '2026-2027' },
            gradingScheme: { bands: defaultBands },
          }),
        },
        studentEnrollment: {
          findFirst: vi.fn().mockResolvedValue({
            classSectionId: 'sec-1',
            rollNumber: 1,
            student: { id: 'stu-1', admissionNo: 'ADM-001', fullName: 'Aarav Khan' },
            classSection: { id: 'sec-1', gradeName: 'Grade 5', sectionName: 'A' },
          }),
        },
        examSubjectPaper: {
          findMany: vi.fn().mockResolvedValue([
            {
              maxMarks: 100,
              passingMarks: 40,
              subject: { code: 'MATH', name: 'Mathematics', isCoScholastic: false },
              marks: [{ markStatus: 'PRESENT', marksObtained: 92, remarks: null }],
            },
            {
              maxMarks: 100,
              passingMarks: 40,
              subject: { code: 'ENG', name: 'English', isCoScholastic: false },
              marks: [{ markStatus: 'EXEMPT', marksObtained: null, remarks: 'Medical' }],
            },
          ]),
        },
        attendanceRecord: {
          findMany: vi.fn().mockResolvedValue([{ status: 'PRESENT' }, { status: 'PRESENT' }]),
        },
      }),
    } as unknown as PrismaService;

    const servicePub = new ExamsService(prismaPublished, auditMock, pdfMock);
    const card = await servicePub.buildStudentReportCard(parentActor, 'term-1', 'stu-1');

    // EXEMPT English is excluded from totalMaxMarks -> 92/100 = 92% (A+, 4.0)
    expect(card.totalMaxMarks).toBe(100);
    expect(card.totalObtainedMarks).toBe(92);
    expect(card.overallPercentage).toBe(92);
    expect(card.overallGrade).toBe('A+');
    expect(card.result).toBe('PASS');
    expect(resolveGradeBand(92, defaultBands).gpa).toBe(4.0);
  });
});
