'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  AttendanceSheetDto,
  AttendanceStatus,
  MarkAttendanceResultDto,
  MonthlyAttendanceReportDto,
  StudentRecordDto,
  TeacherAssignmentDto,
} from '@edumanage/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';

function getTodayKarachi(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const STATUS_OPTIONS: Array<{ value: AttendanceStatus; label: string }> = [
  { value: 'PRESENT', label: 'P' },
  { value: 'ABSENT', label: 'A' },
  { value: 'LATE', label: 'L' },
  { value: 'EXCUSED', label: 'E' },
];

export default function TeacherDashboardPage() {
  const { user } = useAuth();
  const [assignments, setAssignments] = useState<TeacherAssignmentDto[]>([]);
  const [students, setStudents] = useState<StudentRecordDto[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [date, setDate] = useState<string>(() => getTodayKarachi());
  const [sheet, setSheet] = useState<AttendanceSheetDto | null>(null);
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [reportMonth, setReportMonth] = useState<string>(() =>
    getTodayKarachi().slice(0, 7),
  );
  const [report, setReport] = useState<MonthlyAttendanceReportDto | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const classTeacherSections = assignments
    .filter((a) => a.assignmentRole === 'CLASS_TEACHER')
    .map((a) => a.classSection);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<TeacherAssignmentDto[]>('/school-setup/teacher-assignments'),
      apiFetch<StudentRecordDto[]>('/sis/students'),
    ])
      .then(([ta, stu]) => {
        if (!active) return;
        setAssignments(ta);
        setStudents(stu);
        const firstHomeroom =
          ta.find((a) => a.assignmentRole === 'CLASS_TEACHER')?.classSection
            .id ??
          ta[0]?.classSection.id ??
          '';
        setSelectedSectionId(firstHomeroom);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load data');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const loadSheet = useCallback(async (sectionId: string, targetDate: string) => {
    if (!sectionId) return;
    try {
      const data = await apiFetch<AttendanceSheetDto>(
        `/attendance/sheet?classSectionId=${encodeURIComponent(sectionId)}&date=${encodeURIComponent(targetDate)}`,
      );
      setSheet(data);
      const nextStatuses: Record<string, AttendanceStatus> = {};
      for (const row of data.rows) {
        nextStatuses[row.studentId] = row.status;
      }
      setStatuses(nextStatuses);
      setError(null);
    } catch (err) {
      setSheet(null);
      setError(err instanceof Error ? err.message : 'Unable to load sheet');
    }
  }, []);

  const loadMonthly = useCallback(async (sectionId: string, month: string) => {
    if (!sectionId) return;
    try {
      const data = await apiFetch<MonthlyAttendanceReportDto>(
        `/attendance/reports/monthly?classSectionId=${encodeURIComponent(sectionId)}&month=${encodeURIComponent(month)}&threshold=75`,
      );
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load report');
    }
  }, []);

  useEffect(() => {
    if (!selectedSectionId) return;
    let active = true;
    apiFetch<AttendanceSheetDto>(
      `/attendance/sheet?classSectionId=${encodeURIComponent(selectedSectionId)}&date=${encodeURIComponent(date)}`,
    )
      .then((data) => {
        if (!active) return;
        setSheet(data);
        const nextStatuses: Record<string, AttendanceStatus> = {};
        for (const row of data.rows) {
          nextStatuses[row.studentId] = row.status;
        }
        setStatuses(nextStatuses);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) {
          setSheet(null);
          setError(err instanceof Error ? err.message : 'Unable to load sheet');
        }
      });
    return () => {
      active = false;
    };
  }, [selectedSectionId, date]);

  useEffect(() => {
    if (!selectedSectionId) return;
    let active = true;
    apiFetch<MonthlyAttendanceReportDto>(
      `/attendance/reports/monthly?classSectionId=${encodeURIComponent(selectedSectionId)}&month=${encodeURIComponent(reportMonth)}&threshold=75`,
    )
      .then((data) => {
        if (active) setReport(data);
      })
      .catch(() => {
        // Handled by user refresh if needed
      });
    return () => {
      active = false;
    };
  }, [selectedSectionId, reportMonth]);

  const handleSubmitAttendance = async () => {
    if (!sheet) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<MarkAttendanceResultDto>('/attendance/mark', {
        method: 'POST',
        body: JSON.stringify({
          classSectionId: sheet.classSectionId,
          date: sheet.date,
          mode: 'DAILY',
          records: sheet.rows.map((row) => ({
            studentId: row.studentId,
            status: statuses[row.studentId] ?? 'PRESENT',
          })),
        }),
      });
      setNotice(
        `Attendance saved (${res.markedCount} students, ${res.absentCount} absent). Queued ${res.queuedAlertsCount} async guardian alert(s) via BullMQ.`,
      );
      await Promise.all([
        loadSheet(sheet.classSectionId, sheet.date),
        loadMonthly(sheet.classSectionId, reportMonth),
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit attendance',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Teacher Workspace</h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {user?.fullName} ({user?.email})
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border bg-muted p-3 text-sm">{notice}</div>
      )}

      <Tabs defaultValue="attendance" className="w-full">
        <TabsList>
          <TabsTrigger value="attendance">Mark Attendance</TabsTrigger>
          <TabsTrigger value="reports">Monthly &amp; Defaulters</TabsTrigger>
          <TabsTrigger value="roster">Class Roster</TabsTrigger>
        </TabsList>

        {/* TAB 1: FAST <=3 TAP DAILY ATTENDANCE */}
        <TabsContent value="attendance" className="space-y-4 pt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Daily Attendance Sheet</CardTitle>
                <CardDescription>
                  All students default to Present — tap only absent/late
                  students and submit.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {classTeacherSections.map((sec) => (
                  <Button
                    key={sec.id}
                    size="sm"
                    variant={
                      selectedSectionId === sec.id ? 'default' : 'outline'
                    }
                    onClick={() => setSelectedSectionId(sec.id)}
                  >
                    {sec.gradeName} - {sec.sectionName}
                  </Button>
                ))}
                <Input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-40"
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {sheet && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                    <span>{sheet.editWindowMessage}</span>
                    <div className="flex items-center gap-2">
                      {sheet.alreadyMarked && (
                        <Badge variant="secondary">Already Marked</Badge>
                      )}
                      {sheet.isNonWorkingDay && (
                        <Badge variant="destructive">
                          {sheet.nonWorkingReason}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Roll #</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead className="text-right">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sheet.rows.map((row) => {
                        const current = statuses[row.studentId] ?? 'PRESENT';
                        return (
                          <TableRow key={row.studentId}>
                            <TableCell>{row.rollNumber}</TableCell>
                            <TableCell className="font-medium">
                              {row.fullName}{' '}
                              <span className="text-xs text-muted-foreground">
                                ({row.admissionNo})
                              </span>
                            </TableCell>
                            <TableCell className="space-x-1 text-right">
                              {STATUS_OPTIONS.map((opt) => (
                                <Button
                                  key={opt.value}
                                  size="sm"
                                  disabled={!sheet.canEdit}
                                  variant={
                                    current === opt.value
                                      ? opt.value === 'ABSENT'
                                        ? 'destructive'
                                        : 'default'
                                      : 'outline'
                                  }
                                  onClick={() =>
                                    setStatuses((prev) => ({
                                      ...prev,
                                      [row.studentId]: opt.value,
                                    }))
                                  }
                                >
                                  {opt.label}
                                </Button>
                              ))}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>

                  <div className="flex justify-end">
                    <Button
                      disabled={!sheet.canEdit || submitting}
                      onClick={() => void handleSubmitAttendance()}
                    >
                      {submitting
                        ? 'Saving & Queuing Alerts...'
                        : sheet.alreadyMarked
                          ? 'Update Same-Day Attendance'
                          : 'Submit Attendance'}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: MONTHLY SUMMARY & DEFAULTERS (<75%) */}
        <TabsContent value="reports" className="space-y-4 pt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Monthly Attendance &amp; Defaulters (&lt;75%)</CardTitle>
                <CardDescription>
                  Sessions recorded: {report?.totalSessions ?? 0} · Defaulters:{' '}
                  {report?.defaulterCount ?? 0}
                </CardDescription>
              </div>
              <Input
                type="month"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
                className="w-44"
              />
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Roll #</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Present</TableHead>
                    <TableHead>Absent</TableHead>
                    <TableHead>Late</TableHead>
                    <TableHead className="text-right">%</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(report?.students ?? []).map((st) => (
                    <TableRow key={st.studentId}>
                      <TableCell>{st.rollNumber}</TableCell>
                      <TableCell className="font-medium">
                        {st.fullName}
                      </TableCell>
                      <TableCell>{st.presentDays}</TableCell>
                      <TableCell>{st.absentDays}</TableCell>
                      <TableCell>{st.lateDays}</TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={st.isDefaulter ? 'destructive' : 'secondary'}
                        >
                          {st.attendancePercentage}%
                          {st.isDefaulter ? ' (Defaulter)' : ''}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: ROSTER & MEDICAL ALERTS */}
        <TabsContent value="roster" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>My Assigned Classes &amp; Subjects</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {assignments.map((a) => (
                <Badge
                  key={a.id}
                  variant={
                    a.assignmentRole === 'CLASS_TEACHER' ? 'default' : 'outline'
                  }
                  className="px-3 py-1"
                >
                  {a.classSection.gradeName} - {a.classSection.sectionName} ·{' '}
                  {a.assignmentRole === 'CLASS_TEACHER'
                    ? 'Class Teacher'
                    : `Subject: ${a.subject?.name ?? ''}`}
                </Badge>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Assigned Class Roster ({students.length})</CardTitle>
              <CardDescription>
                Medical/allergy badges are highlighted for classroom safety.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Roll #</TableHead>
                    <TableHead>Adm No</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Medical Alert</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {students.map((st) => (
                    <TableRow key={st.id}>
                      <TableCell>
                        {st.currentEnrollment?.rollNumber ?? '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {st.admissionNo}
                      </TableCell>
                      <TableCell className="font-medium">
                        {st.fullName}
                      </TableCell>
                      <TableCell>
                        {st.currentEnrollment
                          ? `${st.currentEnrollment.gradeName} - ${st.currentEnrollment.sectionName}`
                          : '—'}
                      </TableCell>
                      <TableCell>
                        {st.medicalFlags ? (
                          <Badge variant="destructive">{st.medicalFlags}</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            None
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
