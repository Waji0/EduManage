import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { AttendanceService, getTodayInTimezone } from './attendance.service.js';

describe('AttendanceService business rules & BullMQ alerting', () => {
  const teacherActor = {
    userId: 'teacher-1',
    schoolId: 'school-1',
    role: 'TEACHER' as const,
    mfaVerified: true,
    email: 'teacher@demo.edu.pk',
    phone: null,
  };

  it('blocks teacher from marking attendance on a configured holiday', async () => {
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        teacherAssignment: {
          findFirst: vi.fn().mockResolvedValue({ id: 'assign-1' }),
        },
        classSection: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sec-1',
            academicYearId: 'yr-1',
            gradeName: 'Grade 5',
            sectionName: 'A',
          }),
        },
        schoolCalendarEvent: {
          findFirst: vi.fn().mockResolvedValue({
            type: 'HOLIDAY',
            title: 'Independence Day (Pakistan)',
          }),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;
    const notifMock = { queueAbsenceAlert: vi.fn() } as unknown as NotificationsService;

    const service = new AttendanceService(prismaMock, auditMock, notifMock);

    await expect(
      service.markAttendance(teacherActor, {
        classSectionId: 'sec-1',
        date: '2026-08-14',
        mode: 'DAILY',
        allowHolidayOverride: false,
        records: [{ studentId: 'stu-1', status: 'PRESENT' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks teacher from editing past-date attendance after same-day window', async () => {
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        teacherAssignment: {
          findFirst: vi.fn().mockResolvedValue({ id: 'assign-1' }),
        },
        classSection: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sec-1',
            academicYearId: 'yr-1',
            gradeName: 'Grade 5',
            sectionName: 'A',
          }),
        },
        schoolCalendarEvent: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;
    const notifMock = { queueAbsenceAlert: vi.fn() } as unknown as NotificationsService;

    const service = new AttendanceService(prismaMock, auditMock, notifMock);

    await expect(
      service.markAttendance(teacherActor, {
        classSectionId: 'sec-1',
        date: '2026-08-10', // Monday in the past
        mode: 'DAILY',
        allowHolidayOverride: false,
        records: [{ studentId: 'stu-1', status: 'ABSENT' }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('queues BullMQ absence alert only for students newly marked ABSENT', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T05:00:00.000Z')); // Monday in Asia/Karachi
    try {
      const today = getTodayInTimezone('Asia/Karachi');
      const queueFn = vi.fn().mockResolvedValue(2);
      const prismaMock = {
        forSchool: vi.fn().mockReturnValue({
          teacherAssignment: {
            findFirst: vi.fn().mockResolvedValue({ id: 'assign-1' }),
          },
          classSection: {
            findFirst: vi.fn().mockResolvedValue({
              id: 'sec-1',
              academicYearId: 'yr-1',
              gradeName: 'Grade 5',
              sectionName: 'A',
            }),
          },
          schoolCalendarEvent: {
            findFirst: vi.fn().mockResolvedValue(null),
          },
          studentEnrollment: {
            findMany: vi.fn().mockResolvedValue([
              { student: { id: 'stu-1', fullName: 'Aarav Khan' } },
              { student: { id: 'stu-2', fullName: 'Zoya Ahmed' } },
            ]),
          },
          attendanceSession: {
            findFirst: vi.fn().mockResolvedValue(null),
          },
        }),
        $transaction: vi.fn().mockImplementation(async (cb: (tx: unknown) => unknown) => {
          const tx = {
            attendanceSession: {
              create: vi.fn().mockResolvedValue({ id: 'sess-1' }),
            },
            attendanceRecord: {
              upsert: vi.fn().mockImplementation(({ create }: { create: { studentId: string } }) =>
                Promise.resolve({ id: `rec-${create.studentId}` }),
              ),
            },
          };
          return cb(tx);
        }),
      } as unknown as PrismaService;
      const auditMock = {
        record: vi.fn().mockResolvedValue(undefined),
      } as unknown as AuditService;
      const notifMock = {
        queueAbsenceAlert: queueFn,
      } as unknown as NotificationsService;

      const service = new AttendanceService(prismaMock, auditMock, notifMock);
      const result = await service.markAttendance(teacherActor, {
        classSectionId: 'sec-1',
        date: today,
        mode: 'DAILY',
        allowHolidayOverride: false,
        records: [
          { studentId: 'stu-1', status: 'ABSENT' },
          { studentId: 'stu-2', status: 'PRESENT' },
        ],
      });

      expect(result.absentCount).toBe(1);
      expect(result.queuedAlertsCount).toBe(2);
      expect(queueFn).toHaveBeenCalledTimes(1);
      expect(queueFn).toHaveBeenCalledWith(
        expect.objectContaining({
          studentId: 'stu-1',
          studentName: 'Aarav Khan',
          date: today,
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('flags students below configurable 75% threshold in monthly report', async () => {
    const prismaMock = {
      forSchool: vi.fn().mockReturnValue({
        teacherAssignment: {
          findFirst: vi.fn().mockResolvedValue({ id: 'assign-1' }),
        },
        classSection: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'sec-1',
            gradeName: 'Grade 5',
            sectionName: 'A',
          }),
        },
        studentEnrollment: {
          findMany: vi.fn().mockResolvedValue([
            {
              rollNumber: 1,
              student: { id: 'stu-1', admissionNo: 'ADM-001', fullName: 'Aarav Khan' },
            },
            {
              rollNumber: 2,
              student: { id: 'stu-2', admissionNo: 'ADM-002', fullName: 'Zoya Ahmed' },
            },
          ]),
        },
        attendanceSession: {
          findMany: vi.fn().mockResolvedValue([
            {
              records: [
                { studentId: 'stu-1', status: 'ABSENT' },
                { studentId: 'stu-2', status: 'PRESENT' },
              ],
            },
            {
              records: [
                { studentId: 'stu-1', status: 'ABSENT' },
                { studentId: 'stu-2', status: 'PRESENT' },
              ],
            },
            {
              records: [
                { studentId: 'stu-1', status: 'PRESENT' },
                { studentId: 'stu-2', status: 'PRESENT' },
              ],
            },
          ]),
        },
      }),
    } as unknown as PrismaService;
    const auditMock = { record: vi.fn() } as unknown as AuditService;
    const notifMock = { queueAbsenceAlert: vi.fn() } as unknown as NotificationsService;

    const service = new AttendanceService(prismaMock, auditMock, notifMock);
    const report = await service.getMonthlyReport(teacherActor, {
      classSectionId: 'sec-1',
      month: '2026-12',
      threshold: 75,
    });

    expect(report.defaulterCount).toBe(1);
    expect(report.students[0]?.isDefaulter).toBe(true);
    expect(report.students[0]?.attendancePercentage).toBe(33.3);
    expect(report.students[1]?.isDefaulter).toBe(false);
    expect(report.students[1]?.attendancePercentage).toBe(100);
  });
});
