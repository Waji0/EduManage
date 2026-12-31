'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  AttendanceSheetDto,
  AttendanceStatus,
  ExamPaperDto,
  HomeworkEntryDto,
  MarkAttendanceResultDto,
  MarkSheetDto,
  MarkStatus,
  MessageThreadDto,
  MonthlyAttendanceReportDto,
  NoticeDto,
  StudentLeaveDto,
  StudentRecordDto,
  SubjectDto,
  TeacherAssignmentDto,
  ThreadMessageDto,
  TimetableSlotDto,
  TimetableSubstitutionDto,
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
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { apiDownloadBlob, apiFetch, apiUpload } from '@/lib/api-client';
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
  const [mySchedule, setMySchedule] = useState<TimetableSlotDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [homeworkList, setHomeworkList] = useState<HomeworkEntryDto[]>([]);
  const [examPapers, setExamPapers] = useState<ExamPaperDto[]>([]);
  const [selectedPaperId, setSelectedPaperId] = useState<string>('');
  const [markSheet, setMarkSheet] = useState<MarkSheetDto | null>(null);
  const [markDrafts, setMarkDrafts] = useState<
    Record<
      string,
      { markStatus: MarkStatus; marksObtained: string; coScholasticGrade: string }
    >
  >({});

  // Post Homework form state
  const [hwSubjectId, setHwSubjectId] = useState('');
  const [hwDueDate, setHwDueDate] = useState(() => getTodayKarachi());
  const [hwTitle, setHwTitle] = useState('');
  const [hwInstructions, setHwInstructions] = useState('');
  const [hwFile, setHwFile] = useState<File | null>(null);
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<StudentLeaveDto[]>([]);
  const [threads, setThreads] = useState<MessageThreadDto[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [threadMessages, setThreadMessages] = useState<ThreadMessageDto[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [substitutions, setSubstitutions] = useState<TimetableSubstitutionDto[]>([]);
  const [classNoticeTitle, setClassNoticeTitle] = useState('');
  const [classNoticeBody, setClassNoticeBody] = useState('');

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
      apiFetch<TimetableSlotDto[]>('/timetable/my-schedule'),
      apiFetch<SubjectDto[]>('/school-setup/subjects'),
      apiFetch<HomeworkEntryDto[]>('/homework'),
      apiFetch<ExamPaperDto[]>('/exams/papers'),
      apiFetch<NoticeDto[]>('/notices'),
      apiFetch<StudentLeaveDto[]>('/leaves'),
      apiFetch<MessageThreadDto[]>('/messaging/threads'),
      apiFetch<TimetableSubstitutionDto[]>('/timetable/substitutions'),
    ])
      .then(([ta, stu, sched, subs, hw, papers, nots, lvs, ths, tsubs]) => {
        if (!active) return;
        setAssignments(ta);
        setStudents(stu);
        setMySchedule(sched);
        setSubjects(subs);
        setHomeworkList(hw);
        setExamPapers(papers);
        setNotices(nots);
        setLeaveRequests(lvs);
        setThreads(ths);
        setSubstitutions(tsubs);
        if (papers[0]) setSelectedPaperId((prev) => prev || papers[0].id);
        if (subs[0]) setHwSubjectId((prev) => prev || subs[0].id);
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

  useEffect(() => {
    if (!selectedPaperId) return;
    let active = true;
    apiFetch<MarkSheetDto>(`/exams/papers/${selectedPaperId}/marks`)
      .then((data) => {
        if (!active) return;
        setMarkSheet(data);
        const drafts: Record<
          string,
          { markStatus: MarkStatus; marksObtained: string; coScholasticGrade: string }
        > = {};
        for (const row of data.rows) {
          drafts[row.studentId] = {
            markStatus: row.markStatus,
            marksObtained:
              row.marksObtained !== null ? String(row.marksObtained) : '',
            coScholasticGrade: row.coScholasticGrade ?? '',
          };
        }
        setMarkDrafts(drafts);
      })
      .catch(() => {
        if (active) setMarkSheet(null);
      });
    return () => {
      active = false;
    };
  }, [selectedPaperId]);

  const handleSaveMarks = async (andSubmit: boolean) => {
    if (!markSheet) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const entries = markSheet.rows.map((row) => {
        const d = markDrafts[row.studentId] ?? {
          markStatus: 'PRESENT' as MarkStatus,
          marksObtained: '',
          coScholasticGrade: '',
        };
        return {
          studentId: row.studentId,
          markStatus: d.markStatus,
          marksObtained:
            d.markStatus === 'PRESENT' &&
            !markSheet.paper.subject.isCoScholastic &&
            d.marksObtained !== ''
              ? Number(d.marksObtained)
              : null,
          coScholasticGrade: markSheet.paper.subject.isCoScholastic
            ? d.coScholasticGrade || 'A'
            : null,
        };
      });

      await apiFetch(`/exams/papers/${markSheet.paper.id}/marks`, {
        method: 'POST',
        body: JSON.stringify({ entries }),
      });

      if (andSubmit) {
        await apiFetch(`/exams/papers/${markSheet.paper.id}/submit`, {
          method: 'PATCH',
        });
        setNotice('Marks saved and submitted for Admin approval (paper locked).');
      } else {
        setNotice('Draft marks saved.');
      }

      const [updatedSheet, updatedPapers] = await Promise.all([
        apiFetch<MarkSheetDto>(`/exams/papers/${markSheet.paper.id}/marks`),
        apiFetch<ExamPaperDto[]>('/exams/papers'),
      ]);
      setMarkSheet(updatedSheet);
      setExamPapers(updatedPapers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save marks');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSectionId || !hwSubjectId) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append('classSectionId', selectedSectionId);
      formData.append('subjectId', hwSubjectId);
      formData.append('dueDate', hwDueDate);
      formData.append('title', hwTitle);
      formData.append('instructions', hwInstructions);
      if (hwFile) {
        formData.append('attachment', hwFile);
      }
      await apiUpload<HomeworkEntryDto>('/homework', formData);
      setHwTitle('');
      setHwInstructions('');
      setHwFile(null);
      setNotice('Daily homework posted and now visible on the Parent Portal.');
      const updated = await apiFetch<HomeworkEntryDto[]>('/homework');
      setHomeworkList(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post homework');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteHomework = async (id: string) => {
    try {
      await apiFetch(`/homework/${id}`, { method: 'DELETE' });
      setHomeworkList((prev) => prev.filter((h) => h.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete homework');
    }
  };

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
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="attendance">Mark Attendance</TabsTrigger>
          <TabsTrigger value="gradebook">Gradebook / Marks</TabsTrigger>
          <TabsTrigger value="homework">Daily Homework / Diary</TabsTrigger>
          <TabsTrigger value="timetable">My Timetable</TabsTrigger>
          <TabsTrigger value="reports">Monthly &amp; Defaulters</TabsTrigger>
          <TabsTrigger value="notices">Notices ({notices.length})</TabsTrigger>
          <TabsTrigger value="leaves">
            Leave Requests (
            {leaveRequests.filter((l) => l.status === 'PENDING').length})
          </TabsTrigger>
          <TabsTrigger value="messages">
            Messages &amp; Substitutions ({threads.length})
          </TabsTrigger>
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

        {/* TAB 2: GRADEBOOK / MARKS ENTRY */}
        <TabsContent value="gradebook" className="space-y-4 pt-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Gradebook &amp; Marks Entry</CardTitle>
                <CardDescription>
                  Enter numeric marks (or toggle AB / EX) and submit for Admin
                  approval.
                </CardDescription>
              </div>
              <select
                className="rounded-md border bg-background px-3 py-2 text-sm"
                value={selectedPaperId}
                onChange={(e) => setSelectedPaperId(e.target.value)}
              >
                {examPapers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.examTermName} — {p.classSection.gradeName}-
                    {p.classSection.sectionName} {p.subject.name} (
                    {p.workflowStatus})
                  </option>
                ))}
              </select>
            </CardHeader>
            <CardContent className="space-y-4">
              {markSheet ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                    <span>
                      Max Marks: <strong>{markSheet.paper.maxMarks}</strong> ·
                      Passing: <strong>{markSheet.paper.passingMarks}</strong>
                    </span>
                    <Badge
                      variant={
                        markSheet.paper.workflowStatus === 'DRAFT'
                          ? 'secondary'
                          : 'default'
                      }
                    >
                      {markSheet.paper.workflowStatus}
                    </Badge>
                  </div>

                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Roll #</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">
                          {markSheet.paper.subject.isCoScholastic
                            ? 'Grade (A/B/C)'
                            : `Marks (0–${markSheet.paper.maxMarks})`}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {markSheet.rows.map((row) => {
                        const draft = markDrafts[row.studentId] ?? {
                          markStatus: 'PRESENT' as MarkStatus,
                          marksObtained: '',
                          coScholasticGrade: '',
                        };
                        return (
                          <TableRow key={row.studentId}>
                            <TableCell>{row.rollNumber}</TableCell>
                            <TableCell className="font-medium">
                              {row.fullName}
                            </TableCell>
                            <TableCell className="space-x-1">
                              {(['PRESENT', 'ABSENT', 'EXEMPT'] as MarkStatus[]).map(
                                (st) => (
                                  <Button
                                    key={st}
                                    size="sm"
                                    disabled={!markSheet.canEdit}
                                    variant={
                                      draft.markStatus === st
                                        ? st === 'ABSENT'
                                          ? 'destructive'
                                          : 'default'
                                        : 'outline'
                                    }
                                    onClick={() =>
                                      setMarkDrafts((prev) => ({
                                        ...prev,
                                        [row.studentId]: {
                                          ...draft,
                                          markStatus: st,
                                        },
                                      }))
                                    }
                                  >
                                    {st === 'PRESENT'
                                      ? 'OK'
                                      : st === 'ABSENT'
                                        ? 'AB'
                                        : 'EX'}
                                  </Button>
                                ),
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {markSheet.paper.subject.isCoScholastic ? (
                                <Input
                                  className="ml-auto w-24 text-right"
                                  disabled={
                                    !markSheet.canEdit ||
                                    draft.markStatus !== 'PRESENT'
                                  }
                                  placeholder="A"
                                  value={draft.coScholasticGrade}
                                  onChange={(e) =>
                                    setMarkDrafts((prev) => ({
                                      ...prev,
                                      [row.studentId]: {
                                        ...draft,
                                        coScholasticGrade: e.target.value,
                                      },
                                    }))
                                  }
                                />
                              ) : (
                                <Input
                                  type="number"
                                  min={0}
                                  max={markSheet.paper.maxMarks}
                                  step="0.5"
                                  className="ml-auto w-28 text-right"
                                  disabled={
                                    !markSheet.canEdit ||
                                    draft.markStatus !== 'PRESENT'
                                  }
                                  placeholder="0"
                                  value={draft.marksObtained}
                                  onChange={(e) =>
                                    setMarkDrafts((prev) => ({
                                      ...prev,
                                      [row.studentId]: {
                                        ...draft,
                                        marksObtained: e.target.value,
                                      },
                                    }))
                                  }
                                />
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>

                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      disabled={!markSheet.canEdit || submitting}
                      onClick={() => void handleSaveMarks(false)}
                    >
                      Save Draft
                    </Button>
                    <Button
                      disabled={!markSheet.canEdit || submitting}
                      onClick={() => void handleSaveMarks(true)}
                    >
                      Save &amp; Submit for Approval
                    </Button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No assigned exam papers available yet.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: DAILY HOMEWORK / DIARY */}
        <TabsContent value="homework" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Post Daily Homework / Diary</CardTitle>
              <CardDescription>
                Published immediately to parents of students in the selected
                class section.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePostHomework} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label>Subject</Label>
                    <select
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                      value={hwSubjectId}
                      onChange={(e) => setHwSubjectId(e.target.value)}
                      required
                    >
                      {subjects.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.code} — {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Due Date</Label>
                    <Input
                      type="date"
                      value={hwDueDate}
                      onChange={(e) => setHwDueDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Attachment (Optional PDF/Image)</Label>
                    <Input
                      type="file"
                      accept=".pdf,image/png,image/jpeg"
                      onChange={(e) => setHwFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Title</Label>
                  <Input
                    placeholder="e.g. Chapter 4 Fractions Practice"
                    value={hwTitle}
                    onChange={(e) => setHwTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Instructions</Label>
                  <Textarea
                    rows={3}
                    placeholder="Page numbers, exercises, or notes for parents..."
                    value={hwInstructions}
                    onChange={(e) => setHwInstructions(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Posting...' : 'Post Homework'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Homework ({homeworkList.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {homeworkList.map((hw) => (
                <div
                  key={hw.id}
                  className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{hw.subject.name}</Badge>
                      <Badge variant="secondary">
                        {hw.classSection.gradeName} -{' '}
                        {hw.classSection.sectionName}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        Due: {hw.dueDate}
                      </span>
                    </div>
                    <p className="font-medium">{hw.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {hw.instructions}
                    </p>
                    {hw.attachment && (
                      <a
                        href={hw.attachment.signedDownloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-xs underline"
                      >
                        Attachment: {hw.attachment.name}
                      </a>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => void handleDeleteHomework(hw.id)}
                  >
                    Delete
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: MY WEEKLY TIMETABLE */}
        <TabsContent value="timetable" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>My Weekly Teaching Schedule ({mySchedule.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Day</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Room</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {mySchedule.map((slot) => (
                    <TableRow key={slot.id}>
                      <TableCell>
                        <Badge variant="outline">{slot.dayOfWeek}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {slot.startTime}–{slot.endTime}
                      </TableCell>
                      <TableCell>
                        {slot.classSection.gradeName} -{' '}
                        {slot.classSection.sectionName}
                      </TableCell>
                      <TableCell className="font-medium">
                        {slot.subject.name}
                      </TableCell>
                      <TableCell>{slot.roomNumber ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: MONTHLY SUMMARY & DEFAULTERS (<75%) */}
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
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="month"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(e.target.value)}
                  className="w-44"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      const blob = await apiDownloadBlob(
                        `/reports/export/attendance.xlsx?month=${encodeURIComponent(reportMonth)}`,
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `EduManage-Attendance-${reportMonth}.xlsx`;
                      a.click();
                      URL.revokeObjectURL(url);
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : 'Export failed',
                      );
                    }
                  }}
                >
                  Export .xlsx
                </Button>
              </div>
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

        {/* TAB: CLASS NOTICES */}
        <TabsContent value="notices" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Post Class Notice</CardTitle>
              <CardDescription>
                Sends a class-scoped notice to parents of your currently
                selected section.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!selectedSectionId) return;
                  setSubmitting(true);
                  setError(null);
                  setNotice(null);
                  try {
                    await apiFetch('/notices', {
                      method: 'POST',
                      body: JSON.stringify({
                        title: classNoticeTitle,
                        body: classNoticeBody,
                        priority: 'NORMAL',
                        audience: 'CLASS_SECTION',
                        classSectionId: selectedSectionId,
                      }),
                    });
                    setClassNoticeTitle('');
                    setClassNoticeBody('');
                    setNotice('Class notice published.');
                    const updated = await apiFetch<NoticeDto[]>('/notices');
                    setNotices(updated);
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to publish notice',
                    );
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="space-y-3"
              >
                <Input
                  placeholder="Notice title (e.g., Science Lab Coat Reminder)"
                  value={classNoticeTitle}
                  onChange={(e) => setClassNoticeTitle(e.target.value)}
                  required
                />
                <Textarea
                  rows={2}
                  placeholder="Message for parents..."
                  value={classNoticeBody}
                  onChange={(e) => setClassNoticeBody(e.target.value)}
                  required
                />
                <Button type="submit" disabled={submitting || !selectedSectionId}>
                  Publish Class Notice
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>School &amp; Class Notices ({notices.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {notices.map((n) => (
                <div key={n.id} className="rounded-md border p-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        n.priority === 'EMERGENCY' ? 'destructive' : 'secondary'
                      }
                    >
                      {n.priority}
                    </Badge>
                    <span className="font-semibold">{n.title}</span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{n.body}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB: STUDENT LEAVE APPROVALS */}
        <TabsContent value="leaves" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Homeroom Student Leave Requests</CardTitle>
              <CardDescription>
                Approve or reject leave applications submitted by parents for
                your homeroom class.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {leaveRequests.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No student leave applications yet.
                </p>
              ) : (
                leaveRequests.map((lv) => (
                  <div
                    key={lv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        {lv.studentName} ({lv.admissionNo}) · {lv.fromDate} →{' '}
                        {lv.toDate}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {lv.reason}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          lv.status === 'APPROVED'
                            ? 'default'
                            : lv.status === 'REJECTED'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {lv.status}
                      </Badge>
                      {lv.status === 'PENDING' && (
                        <>
                          <Button
                            size="sm"
                            disabled={submitting}
                            onClick={async () => {
                              setSubmitting(true);
                              try {
                                await apiFetch(`/leaves/${lv.id}/review`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: 'APPROVED' }),
                                });
                                const updated =
                                  await apiFetch<StudentLeaveDto[]>('/leaves');
                                setLeaveRequests(updated);
                                setNotice('Leave request approved.');
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Approval failed',
                                );
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={submitting}
                            onClick={async () => {
                              setSubmitting(true);
                              try {
                                await apiFetch(`/leaves/${lv.id}/review`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: 'REJECTED' }),
                                });
                                const updated =
                                  await apiFetch<StudentLeaveDto[]>('/leaves');
                                setLeaveRequests(updated);
                                setNotice('Leave request rejected.');
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Rejection failed',
                                );
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB: PARENT-TEACHER MESSAGES & SUBSTITUTIONS */}
        <TabsContent value="messages" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Parent–Teacher Message Threads ({threads.length})</CardTitle>
              <CardDescription>
                Select a conversation to view history and reply.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {threads.map((th) => (
                  <Button
                    key={th.id}
                    size="sm"
                    variant={activeThreadId === th.id ? 'default' : 'outline'}
                    onClick={async () => {
                      setActiveThreadId(th.id);
                      try {
                        setThreadMessages(
                          await apiFetch<ThreadMessageDto[]>(
                            `/messaging/threads/${th.id}/messages`,
                          ),
                        );
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'Failed to load messages',
                        );
                      }
                    }}
                  >
                    {th.parentName} ({th.studentName})
                  </Button>
                ))}
              </div>
              {activeThreadId && (
                <div className="space-y-2 rounded-md border p-3">
                  {threadMessages.map((m) => (
                    <div key={m.id} className="text-xs">
                      <strong>{m.senderName}:</strong> {m.body}
                    </div>
                  ))}
                  <form
                    className="flex gap-2 pt-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!replyBody.trim()) return;
                      try {
                        await apiFetch(
                          `/messaging/threads/${activeThreadId}/messages`,
                          {
                            method: 'POST',
                            body: JSON.stringify({ body: replyBody }),
                          },
                        );
                        setReplyBody('');
                        setThreadMessages(
                          await apiFetch<ThreadMessageDto[]>(
                            `/messaging/threads/${activeThreadId}/messages`,
                          ),
                        );
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'Failed to send reply',
                        );
                      }
                    }}
                  >
                    <Input
                      placeholder="Write a reply..."
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      required
                    />
                    <Button size="sm" type="submit">
                      Send
                    </Button>
                  </form>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>My Substitution Duties ({substitutions.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {substitutions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No substitution duties assigned.
                </p>
              ) : (
                substitutions.map((s) => (
                  <div key={s.id} className="rounded border p-2">
                    <strong>{s.date}</strong> {s.startTime}–{s.endTime} ·{' '}
                    {s.className} ({s.subjectName}) — Cover:{' '}
                    {s.substituteTeacherName}
                  </div>
                ))
              )}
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
