import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { StorageAdapter } from '../../common/storage/storage.adapter.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { SisService } from './sis.service.js';

describe('SisService business & privacy rules', () => {
  const auditMock = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditService;
  const storageMock = {} as StorageAdapter;

  it('strips medicalFlags, emergencyContacts, and authorizedPickups for ACCOUNTANT role', () => {
    const service = new SisService({} as PrismaService, auditMock, storageMock);
    const sampleStudent = {
      id: 'stu-1',
      schoolId: 'sch-1',
      admissionNo: 'ADM-001',
      fullName: 'Aarav Khan',
      dateOfBirth: new Date('2015-05-01'),
      gender: 'MALE',
      bloodGroup: 'B+',
      address: 'Lahore',
      medicalFlags: 'Peanut Allergy',
      emergencyContacts: [{ name: 'Tariq', relation: 'Father', phone: '+923001112222' }],
      authorizedPickups: [{ name: 'Tariq', relation: 'Father', phone: '+923001112222' }],
      status: 'ACTIVE' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
      enrollments: [],
    };

    const forAccountant = service.formatStudentForRole(sampleStudent, 'ACCOUNTANT');
    expect(forAccountant.admissionNo).toBe('ADM-001');
    expect(forAccountant.medicalFlags).toBeUndefined();
    expect(forAccountant.emergencyContacts).toBeUndefined();
    expect(forAccountant.authorizedPickups).toBeUndefined();

    const forTeacher = service.formatStudentForRole(sampleStudent, 'TEACHER');
    expect(forTeacher.medicalFlags).toBe('Peanut Allergy');
  });

  it('blocks enrollment when class section is at capacity', async () => {
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        student: { findFirst: vi.fn().mockResolvedValue({ id: 'stu-1' }) },
        classSection: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sec-1',
            gradeName: 'Grade 5',
            sectionName: 'A',
            capacity: 2,
            _count: { studentEnrollments: 2 },
          }),
        },
      }),
    } as unknown as PrismaService;

    const service = new SisService(prismaMock, auditMock, storageMock);

    await expect(
      service.enrollStudent(
        {
          userId: 'admin-1',
          schoolId: 'sch-1',
          role: 'ADMIN',
          mfaVerified: true,
          email: 'admin@demo.edu.pk',
          phone: null,
        },
        'stu-1',
        { academicYearId: 'yr-1', classSectionId: 'sec-1' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('validates CSV rows in dry-run mode without writing to DB', async () => {
    const txFn = vi.fn();
    const prismaMock = {
      $transaction: txFn,
      forSchool: vi.fn().mockReturnValue({
        academicYear: {
          findFirst: vi.fn().mockResolvedValue({ id: 'yr-1', name: '2026-2027' }),
        },
        classSection: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'sec-1',
              gradeName: 'Grade 5',
              sectionName: 'A',
              capacity: 35,
              _count: { studentEnrollments: 2 },
            },
          ]),
        },
        student: {
          findMany: vi.fn().mockResolvedValue([{ admissionNo: 'ADM-001' }]),
        },
      }),
    } as unknown as PrismaService;

    const service = new SisService(prismaMock, auditMock, storageMock);
    const csv = [
      'admissionNo,fullName,gradeName,sectionName,guardianName,guardianPhone',
      'ADM-010,Ali Hassan,Grade 5,A,Hassan Ali,+923001234567',
      'ADM-001,Dup Student,Grade 5,A,Test,+923001234568',
      'ADM-011,Bad Phone,Grade 5,A,Test,03001234567',
    ].join('\n');

    const result = await service.importStudentsCsv(
      {
        userId: 'admin-1',
        schoolId: 'sch-1',
        role: 'ADMIN',
        mfaVerified: true,
        email: 'admin@demo.edu.pk',
        phone: null,
      },
      Buffer.from(csv, 'utf8'),
      true,
    );

    expect(result.dryRun).toBe(true);
    expect(result.totalRows).toBe(3);
    expect(result.validCount).toBe(1);
    expect(result.errorCount).toBe(2);
    expect(result.importedCount).toBe(0);
    expect(txFn).not.toHaveBeenCalled();
  });
});
