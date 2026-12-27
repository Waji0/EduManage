import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import { TimetableService } from './timetable.service.js';

describe('TimetableService 3-way clash detection', () => {
  const adminActor = {
    userId: 'admin-1',
    schoolId: 'school-1',
    role: 'ADMIN' as const,
    mfaVerified: true,
    email: 'admin@demo.edu.pk',
    phone: null,
  };

  function buildService(overlappingSlots: unknown[]) {
    const createFn = vi.fn().mockResolvedValue({
      id: 'slot-new',
      academicYearId: 'yr-1',
      dayOfWeek: 'MONDAY',
      startTime: '08:45',
      endTime: '09:30',
      roomNumber: 'Room 101',
      classSectionId: 'sec-1',
      teacherUserId: 'teacher-1',
      classSection: { id: 'sec-1', gradeName: 'Grade 5', sectionName: 'A' },
      subject: { id: 'sub-1', code: 'MATH', name: 'Mathematics' },
      teacher: { id: 'teacher-1', fullName: 'Sana Farooq', email: 't@demo.edu.pk' },
    });

    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        classSection: { findFirst: vi.fn().mockResolvedValue({ id: 'sec-1' }) },
        subject: { findFirst: vi.fn().mockResolvedValue({ id: 'sub-1' }) },
        user: { findFirst: vi.fn().mockResolvedValue({ id: 'teacher-1' }) },
        timetableSlot: {
          findMany: vi.fn().mockResolvedValue(overlappingSlots),
          create: createFn,
        },
      }),
    } as unknown as PrismaService;
    const auditMock = {
      record: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    return {
      service: new TimetableService(prismaMock, auditMock),
      createFn,
    };
  }

  it('rejects CLASS_OVERLAP, TEACHER_CLASH, and ROOM_CLASH with 409 ConflictException', async () => {
    const { service, createFn } = buildService([
      {
        id: 'slot-existing',
        classSectionId: 'sec-1',
        teacherUserId: 'teacher-1',
        startTime: '08:00',
        endTime: '08:45',
        roomNumber: 'Room 101',
        classSection: { id: 'sec-1', gradeName: 'Grade 5', sectionName: 'A' },
        subject: { id: 'sub-1', code: 'MATH', name: 'Mathematics' },
        teacher: { id: 'teacher-1', fullName: 'Sana Farooq', email: 't@demo.edu.pk' },
      },
    ]);

    await expect(
      service.createSlot(adminActor, {
        academicYearId: 'yr-1',
        classSectionId: 'sec-1',
        subjectId: 'sub-1',
        teacherUserId: 'teacher-1',
        dayOfWeek: 'MONDAY',
        startTime: '08:15',
        endTime: '09:00',
        roomNumber: 'room 101', // case-insensitive room clash
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(createFn).not.toHaveBeenCalled();
  });

  it('allows back-to-back non-overlapping periods (08:45-09:30 after 08:00-08:45)', async () => {
    const { service, createFn } = buildService([]);

    const created = await service.createSlot(adminActor, {
      academicYearId: 'yr-1',
      classSectionId: 'sec-1',
      subjectId: 'sub-1',
      teacherUserId: 'teacher-1',
      dayOfWeek: 'MONDAY',
      startTime: '08:45',
      endTime: '09:30',
      roomNumber: 'Room 101',
    });

    expect(created.id).toBe('slot-new');
    expect(createFn).toHaveBeenCalledTimes(1);
  });
});
