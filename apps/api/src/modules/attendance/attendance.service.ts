import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_TIMEZONE,
  type AttendanceMode,
  type AttendanceSheetDto,
  type AttendanceStatus,
  type MarkAttendanceInput,
  type MarkAttendanceResultDto,
  type MonthlyAttendanceReportDto,
  type StudentAttendanceHistoryDto,
} from '@edumanage/shared';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.type.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

export function getTodayInTimezone(timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private async checkNonWorkingDay(
    schoolId: string,
    academicYearId: string,
    dateStr: string,
  ): Promise<{ isNonWorkingDay: boolean; reason: string | null }> {
    const utcDate = new Date(`${dateStr}T00:00:00.000Z`);
    if (utcDate.getUTCDay() === 0) {
      return { isNonWorkingDay: true, reason: 'Sunday (Weekly Off)' };
    }

    const event = await this.prisma
      .forSchool(schoolId)
      .schoolCalendarEvent.findFirst({
        where: {
          academicYearId,
          date: utcDate,
          isNonWorkingDay: true,
        },
      });

    if (event) {
      return {
        isNonWorkingDay: true,
        reason: `${event.type}: ${event.title}`,
      };
    }

    return { isNonWorkingDay: false, reason: null };
  }

  private async assertTeacherCanAccessSection(
    actor: AuthenticatedUser,
    classSectionId: string,
    mode: AttendanceMode,
    subjectId?: string | null,
  ): Promise<void> {
    if (actor.role === 'ADMIN') {
      return;
    }

    const db = this.prisma.forSchool(actor.schoolId);
    const assignment = await db.teacherAssignment.findFirst({
      where: {
        teacherUserId: actor.userId,
        classSectionId,
        ...(mode === 'DAILY'
          ? { assignmentRole: 'CLASS_TEACHER' }
          : subjectId
            ? {
                OR: [
                  { assignmentRole: 'CLASS_TEACHER' },
                  { assignmentRole: 'SUBJECT_TEACHER', subjectId },
                ],
              }
            : {}),
      },
    });

    if (!assignment) {
      await this.auditService.record({
        schoolId: actor.schoolId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'ATTENDANCE_UNAUTHORIZED_ATTEMPT',
        entityType: 'ClassSection',
        entityId: classSectionId,
        after: { mode, subjectId: subjectId ?? null },
      });
      throw new ForbiddenException(
        'You are not assigned to mark attendance for this class section',
      );
    }
  }

  async getSheet(
    actor: AuthenticatedUser,
    params: {
      classSectionId: string;
      date: string;
      mode?: AttendanceMode;
      periodLabel?: string;
    },
  ): Promise<AttendanceSheetDto> {
    const mode: AttendanceMode = params.mode ?? 'DAILY';
    await this.assertTeacherCanAccessSection(actor, params.classSectionId, mode);

    const db = this.prisma.forSchool(actor.schoolId);
    const section = await db.classSection.findFirst({
      where: { id: params.classSectionId },
    });
    if (!section) {
      throw new NotFoundException('Class section not found');
    }

    const enrollments = await db.studentEnrollment.findMany({
      where: { classSectionId: section.id, status: 'ENROLLED' },
      include: {
        student: { select: { id: true, admissionNo: true, fullName: true } },
      },
      orderBy: { rollNumber: 'asc' },
    });

    const dateObj = new Date(`${params.date}T00:00:00.000Z`);
    const existingSession = await db.attendanceSession.findFirst({
      where: {
        classSectionId: section.id,
        date: dateObj,
        mode,
        ...(mode === 'PERIOD' && params.periodLabel
          ? { periodLabel: params.periodLabel }
          : {}),
      },
      include: { records: true },
    });

    const recordByStudent = new Map(
      (existingSession?.records ?? []).map((r) => [r.studentId, r]),
    );

    const holiday = await this.checkNonWorkingDay(
      actor.schoolId,
      section.academicYearId,
      params.date,
    );

    const today = getTodayInTimezone(DEFAULT_TIMEZONE);
    const isSameDay = params.date === today;
    const isFuture = params.date > today;

    let canEdit = true;
    let requiresAdminOverride = false;
    let editWindowMessage = 'Same-day attendance window open.';

    if (isFuture) {
      canEdit = false;
      editWindowMessage = 'Cannot mark attendance for future dates.';
    } else if (holiday.isNonWorkingDay) {
      if (actor.role === 'ADMIN') {
        requiresAdminOverride = true;
        editWindowMessage = `Non-working day (${holiday.reason}). Admin override required.`;
      } else {
        canEdit = false;
        editWindowMessage = `Attendance blocked: ${holiday.reason}.`;
      }
    } else if (!isSameDay) {
      if (actor.role === 'ADMIN') {
        requiresAdminOverride = true;
        editWindowMessage =
          'Past-date edit: Admin override with audit reason required.';
      } else {
        canEdit = false;
        editWindowMessage =
          'Same-day edit window closed. Contact Admin for an audited override.';
      }
    }

    return {
      classSectionId: section.id,
      gradeName: section.gradeName,
      sectionName: section.sectionName,
      date: params.date,
      mode,
      sessionId: existingSession?.id ?? null,
      alreadyMarked: existingSession !== null,
      isNonWorkingDay: holiday.isNonWorkingDay,
      nonWorkingReason: holiday.reason,
      canEdit,
      requiresAdminOverride,
      editWindowMessage,
      rows: enrollments.map((e) => {
        const rec = recordByStudent.get(e.student.id);
        return {
          studentId: e.student.id,
          admissionNo: e.student.admissionNo,
          fullName: e.student.fullName,
          rollNumber: e.rollNumber,
          status: rec?.status ?? 'PRESENT',
          remarks: rec?.remarks ?? null,
        };
      }),
    };
  }

  async markAttendance(
    actor: AuthenticatedUser,
    input: MarkAttendanceInput,
  ): Promise<MarkAttendanceResultDto> {
    const mode: AttendanceMode = input.mode ?? 'DAILY';
    await this.assertTeacherCanAccessSection(
      actor,
      input.classSectionId,
      mode,
      input.subjectId,
    );

    const db = this.prisma.forSchool(actor.schoolId);
    const section = await db.classSection.findFirst({
      where: { id: input.classSectionId },
    });
    if (!section) {
      throw new NotFoundException('Class section not found');
    }

    const today = getTodayInTimezone(DEFAULT_TIMEZONE);
    if (input.date > today) {
      throw new BadRequestException('Cannot mark attendance for future dates');
    }

    const holiday = await this.checkNonWorkingDay(
      actor.schoolId,
      section.academicYearId,
      input.date,
    );
    if (holiday.isNonWorkingDay) {
      if (actor.role !== 'ADMIN' || !input.allowHolidayOverride) {
        throw new BadRequestException(
          `Cannot mark attendance on non-working day (${holiday.reason})`,
        );
      }
    }

    const isSameDay = input.date === today;
    if (!isSameDay) {
      if (actor.role !== 'ADMIN') {
        throw new ForbiddenException(
          'Same-day edit window closed. Contact Admin for an audited override.',
        );
      }
      if (!input.overrideReason) {
        throw new BadRequestException(
          'overrideReason is required for Admin past-date attendance overrides',
        );
      }
    }

    // Validate all students belong to this class section
    const enrollments = await db.studentEnrollment.findMany({
      where: { classSectionId: section.id, status: 'ENROLLED' },
      include: { student: { select: { id: true, fullName: true } } },
    });
    const enrolledMap = new Map(
      enrollments.map((e) => [e.student.id, e.student.fullName]),
    );

    for (const rec of input.records) {
      if (!enrolledMap.has(rec.studentId)) {
        throw new BadRequestException(
          `Student ${rec.studentId} is not enrolled in ${section.gradeName} - ${section.sectionName}`,
        );
      }
    }

    const dateObj = new Date(`${input.date}T00:00:00.000Z`);
    const existingSession = await db.attendanceSession.findFirst({
      where: {
        classSectionId: section.id,
        date: dateObj,
        mode,
        ...(mode === 'PERIOD' && input.periodLabel
          ? { periodLabel: input.periodLabel }
          : {}),
      },
      include: { records: true },
    });

    const previousStatusMap = new Map<string, AttendanceStatus>(
      (existingSession?.records ?? []).map((r) => [r.studentId, r.status]),
    );

    const saved = await this.prisma.$transaction(async (tx) => {
      const session = existingSession
        ? await tx.attendanceSession.update({
            where: { id: existingSession.id },
            data: {
              lastEditedByUserId: actor.userId,
              overrideReason: input.overrideReason ?? existingSession.overrideReason,
            },
          })
        : await tx.attendanceSession.create({
            data: {
              schoolId: actor.schoolId,
              academicYearId: section.academicYearId,
              classSectionId: section.id,
              subjectId: input.subjectId ?? null,
              date: dateObj,
              mode,
              periodLabel: input.periodLabel ?? null,
              markedByUserId: actor.userId,
              isSubstituteOverride: actor.role === 'ADMIN',
              overrideReason: input.overrideReason ?? null,
            },
          });

      const newlyAbsent: Array<{ studentId: string; recordId: string }> = [];

      for (const entry of input.records) {
        const upserted = await tx.attendanceRecord.upsert({
          where: {
            schoolId_sessionId_studentId: {
              schoolId: actor.schoolId,
              sessionId: session.id,
              studentId: entry.studentId,
            },
          },
          update: {
            status: entry.status,
            remarks: entry.remarks ?? null,
          },
          create: {
            schoolId: actor.schoolId,
            sessionId: session.id,
            studentId: entry.studentId,
            status: entry.status,
            remarks: entry.remarks ?? null,
          },
        });

        const prevStatus = previousStatusMap.get(entry.studentId);
        if (entry.status === 'ABSENT' && prevStatus !== 'ABSENT') {
          newlyAbsent.push({
            studentId: entry.studentId,
            recordId: upserted.id,
          });
        }
      }

      return { session, newlyAbsent };
    });

    const isUpdate = existingSession !== null;
    await this.auditService.record({
      schoolId: actor.schoolId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action:
        !isSameDay && actor.role === 'ADMIN'
          ? 'ATTENDANCE_ADMIN_OVERRIDE'
          : isUpdate
            ? 'ATTENDANCE_UPDATED'
            : 'ATTENDANCE_MARKED',
      entityType: 'AttendanceSession',
      entityId: saved.session.id,
      after: {
        classSectionId: section.id,
        date: input.date,
        mode,
        markedCount: input.records.length,
        absentCount: input.records.filter((r) => r.status === 'ABSENT').length,
        overrideReason: input.overrideReason ?? null,
      },
    });

    // Enqueue async absence alerts via BullMQ (never blocks HTTP response)
    let queuedAlertsCount = 0;
    const className = `${section.gradeName} - ${section.sectionName}`;
    for (const absent of saved.newlyAbsent) {
      const studentName = enrolledMap.get(absent.studentId) ?? 'Student';
      queuedAlertsCount += await this.notificationsService.queueAbsenceAlert({
        schoolId: actor.schoolId,
        studentId: absent.studentId,
        studentName,
        className,
        date: input.date,
        attendanceRecordId: absent.recordId,
      });
    }

    return {
      sessionId: saved.session.id,
      date: input.date,
      markedCount: input.records.length,
      absentCount: input.records.filter((r) => r.status === 'ABSENT').length,
      queuedAlertsCount,
      isUpdate,
    };
  }

  async getMonthlyReport(
    actor: AuthenticatedUser,
    params: { classSectionId: string; month: string; threshold: number },
  ): Promise<MonthlyAttendanceReportDto> {
    if (!/^\d{4}-\d{2}$/.test(params.month)) {
      throw new BadRequestException('month must be in YYYY-MM format');
    }
    await this.assertTeacherCanAccessSection(
      actor,
      params.classSectionId,
      'DAILY',
    );

    const db = this.prisma.forSchool(actor.schoolId);
    const section = await db.classSection.findFirst({
      where: { id: params.classSectionId },
    });
    if (!section) {
      throw new NotFoundException('Class section not found');
    }

    const [yearStr, monthStr] = params.month.split('-');
    const yearNum = Number.parseInt(yearStr ?? '2026', 10);
    const monthNum = Number.parseInt(monthStr ?? '1', 10);
    const startDate = new Date(Date.UTC(yearNum, monthNum - 1, 1));
    const endDate = new Date(Date.UTC(yearNum, monthNum, 0));

    const [enrollments, sessions] = await Promise.all([
      db.studentEnrollment.findMany({
        where: { classSectionId: section.id, status: 'ENROLLED' },
        include: {
          student: { select: { id: true, admissionNo: true, fullName: true } },
        },
        orderBy: { rollNumber: 'asc' },
      }),
      db.attendanceSession.findMany({
        where: {
          classSectionId: section.id,
          mode: 'DAILY',
          date: { gte: startDate, lte: endDate },
        },
        include: { records: true },
      }),
    ]);

    const statsByStudent = new Map<
      string,
      { present: number; absent: number; late: number; excused: number }
    >();

    for (const s of sessions) {
      for (const r of s.records) {
        const entry = statsByStudent.get(r.studentId) ?? {
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
        };
        if (r.status === 'PRESENT') entry.present += 1;
        else if (r.status === 'ABSENT') entry.absent += 1;
        else if (r.status === 'LATE') entry.late += 1;
        else if (r.status === 'EXCUSED') entry.excused += 1;
        statsByStudent.set(r.studentId, entry);
      }
    }

    const students = enrollments.map((e) => {
      const st = statsByStudent.get(e.student.id) ?? {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
      };
      const totalDays = st.present + st.absent + st.late + st.excused;
      const attendedDays = st.present + st.late + st.excused;
      const pct =
        totalDays === 0
          ? 100
          : Math.round((attendedDays / totalDays) * 1000) / 10;

      return {
        studentId: e.student.id,
        admissionNo: e.student.admissionNo,
        fullName: e.student.fullName,
        rollNumber: e.rollNumber,
        totalDays,
        presentDays: st.present,
        absentDays: st.absent,
        lateDays: st.late,
        excusedDays: st.excused,
        attendancePercentage: pct,
        isDefaulter: totalDays > 0 && pct < params.threshold,
      };
    });

    return {
      classSectionId: section.id,
      gradeName: section.gradeName,
      sectionName: section.sectionName,
      month: params.month,
      threshold: params.threshold,
      totalSessions: sessions.length,
      defaulterCount: students.filter((s) => s.isDefaulter).length,
      students,
    };
  }

  async getStudentHistory(
    schoolId: string,
    studentId: string,
  ): Promise<StudentAttendanceHistoryDto> {
    const records = await this.prisma
      .forSchool(schoolId)
      .attendanceRecord.findMany({
        where: { studentId },
        include: {
          session: { select: { date: true, mode: true } },
        },
        orderBy: { session: { date: 'desc' } },
        take: 60,
      });

    let presentDays = 0;
    let absentDays = 0;
    let lateDays = 0;
    let excusedDays = 0;

    for (const r of records) {
      if (r.status === 'PRESENT') presentDays += 1;
      else if (r.status === 'ABSENT') absentDays += 1;
      else if (r.status === 'LATE') lateDays += 1;
      else if (r.status === 'EXCUSED') excusedDays += 1;
    }

    const totalDays = presentDays + absentDays + lateDays + excusedDays;
    const attended = presentDays + lateDays + excusedDays;
    const attendancePercentage =
      totalDays === 0 ? 100 : Math.round((attended / totalDays) * 1000) / 10;

    const today = getTodayInTimezone(DEFAULT_TIMEZONE);
    const todayRecord = records.find(
      (r) => r.session.date.toISOString().slice(0, 10) === today,
    );

    return {
      studentId,
      totalDays,
      presentDays,
      absentDays,
      lateDays,
      excusedDays,
      attendancePercentage,
      todayStatus: todayRecord?.status ?? null,
      recentRecords: records.slice(0, 20).map((r) => ({
        id: r.id,
        date: r.session.date.toISOString().slice(0, 10),
        mode: r.session.mode,
        status: r.status,
        remarks: r.remarks,
      })),
    };
  }
}
