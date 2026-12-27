import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { StorageAdapter } from '../../common/storage/storage.adapter.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { HomeworkService } from './homework.service.js';

describe('HomeworkService authorization & signed attachments', () => {
  const teacherActor = {
    userId: 'teacher-1',
    schoolId: 'school-1',
    role: 'TEACHER' as const,
    mfaVerified: true,
    email: 'teacher@demo.edu.pk',
    phone: null,
  };

  it('blocks an unassigned teacher from posting homework to another class', async () => {
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        teacherAssignment: { findFirst: vi.fn().mockResolvedValue(null) },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;
    const storageMock = {} as StorageAdapter;

    const service = new HomeworkService(prismaMock, auditMock, storageMock);

    await expect(
      service.create(teacherActor, {
        classSectionId: 'sec-other',
        subjectId: 'sub-1',
        dueDate: '2026-12-30',
        title: 'Unauthorized Homework',
        instructions: 'Should be blocked by assignment check.',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows an assigned teacher to post homework and signs attachment URL', async () => {
    const createSignedDownloadUrl = vi
      .fn()
      .mockReturnValue('http://localhost:4000/api/homework/hw-1/attachment?exp=999&sig=abc');
    const storageMock = {
      putObject: vi.fn().mockResolvedValue('school-1/file.pdf'),
      createSignedDownloadUrl,
    } as unknown as StorageAdapter;

    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        teacherAssignment: { findFirst: vi.fn().mockResolvedValue({ id: 'ta-1' }) },
        classSection: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sec-1',
            academicYearId: 'yr-1',
          }),
        },
        subject: { findFirst: vi.fn().mockResolvedValue({ id: 'sub-1' }) },
        homeworkEntry: {
          create: vi.fn().mockResolvedValue({
            id: 'hw-1',
            academicYearId: 'yr-1',
            assignedDate: new Date('2026-12-27'),
            dueDate: new Date('2026-12-30'),
            title: 'Fractions Sheet',
            instructions: 'Complete Q1-Q5',
            attachmentKey: 'school-1/file.pdf',
            attachmentName: 'sheet.pdf',
            attachmentMimeType: 'application/pdf',
            attachmentSizeBytes: 1024,
            createdAt: new Date(),
            classSection: { id: 'sec-1', gradeName: 'Grade 5', sectionName: 'A' },
            subject: { id: 'sub-1', code: 'MATH', name: 'Mathematics' },
            teacher: { id: 'teacher-1', fullName: 'Sana Farooq' },
          }),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    const service = new HomeworkService(prismaMock, auditMock, storageMock);
    const created = await service.create(
      teacherActor,
      {
        classSectionId: 'sec-1',
        subjectId: 'sub-1',
        assignedDate: '2026-12-27',
        dueDate: '2026-12-30',
        title: 'Fractions Sheet',
        instructions: 'Complete Q1-Q5',
      },
      {
        originalname: 'sheet.pdf',
        mimetype: 'application/pdf',
        size: 1024,
        buffer: Buffer.from('%PDF-1.4'),
      } as Express.Multer.File,
    );

    expect(created.attachment?.signedDownloadUrl).toContain('/api/homework/hw-1/attachment');
    expect(createSignedDownloadUrl).toHaveBeenCalledWith(
      'hw-1',
      300,
      '/api/homework/:id/attachment',
    );
  });
});
