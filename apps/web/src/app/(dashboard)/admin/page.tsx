'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  formatPkrFromPaisa,
  type AcademicYearDto,
  type AdmissionDto,
  type AuditLogEntry,
  type CalendarEventDto,
  type CertificateType,
  type ClassSectionDto,
  type CsvImportResult,
  type DayOfWeek,
  type DuesAgingReportDto,
  type ExamPaperDto,
  type ExamTermDto,
  type FeeStructureDto,
  type GuardianshipRecord,
  type MessageThreadDto,
  type NoticeAudience,
  type NoticeDto,
  type NoticePriority,
  type NotificationLogDto,
  type ProfileCorrectionDto,
  type PtmEventDto,
  type RoleDashboardDto,
  type SchoolSettingsDto,
  type StaffMemberDto,
  type StudentCertificateDto,
  type StudentConcessionDto,
  type StudentLeaveDto,
  type StudentRecordDto,
  type SubjectDto,
  type TeacherAssignmentDto,
  type TimetableSlotDto,
  type TimetableSubstitutionDto,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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

export default function AdminDashboardPage() {
  const [years, setYears] = useState<AcademicYearDto[]>([]);
  const [classes, setClasses] = useState<ClassSectionDto[]>([]);
  const [subjects, setSubjects] = useState<SubjectDto[]>([]);
  const [calendar, setCalendar] = useState<CalendarEventDto[]>([]);
  const [staff, setStaff] = useState<StaffMemberDto[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignmentDto[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionDto[]>([]);
  const [students, setStudents] = useState<StudentRecordDto[]>([]);
  const [guardianships, setGuardianships] = useState<GuardianshipRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [notifLogs, setNotifLogs] = useState<NotificationLogDto[]>([]);
  const [timetableSlots, setTimetableSlots] = useState<TimetableSlotDto[]>([]);
  const [examTerms, setExamTerms] = useState<ExamTermDto[]>([]);
  const [examPapers, setExamPapers] = useState<ExamPaperDto[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructureDto[]>([]);
  const [concessions, setConcessions] = useState<StudentConcessionDto[]>([]);
  const [duesAging, setDuesAging] = useState<DuesAgingReportDto | null>(null);
  const [dashboard, setDashboard] = useState<RoleDashboardDto | null>(null);
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [settings, setSettings] = useState<SchoolSettingsDto | null>(null);
  const [certificates, setCertificates] = useState<StudentCertificateDto[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<StudentLeaveDto[]>([]);
  const [corrections, setCorrections] = useState<ProfileCorrectionDto[]>([]);
  const [ptmEvents, setPtmEvents] = useState<PtmEventDto[]>([]);
  const [messageThreads, setMessageThreads] = useState<MessageThreadDto[]>([]);
  const [substitutions, setSubstitutions] = useState<TimetableSubstitutionDto[]>([]);

  // PTM event creator form
  const [ptmTitle, setPtmTitle] = useState('Term 1 Parent-Teacher Meeting');
  const [ptmDate, setPtmDate] = useState('2027-01-10');
  const [ptmStart, setPtmStart] = useState('09:00');
  const [ptmEnd, setPtmEnd] = useState('12:00');

  // Certificate issuer form state
  const [certStudentId, setCertStudentId] = useState('');
  const [certType, setCertType] = useState<CertificateType>('BONAFIDE');
  const [certReason, setCertReason] = useState('');

  // Notice / Emergency Broadcast composer
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticePriority, setNoticePriority] = useState<NoticePriority>('NORMAL');
  const [noticeAudience, setNoticeAudience] = useState<NoticeAudience>('ALL');
  const [noticeClassId, setNoticeClassId] = useState('');

  // School settings form state
  const [schoolName, setSchoolName] = useState('');
  const [schoolMotto, setSchoolMotto] = useState('');
  const [schoolAddress, setSchoolAddress] = useState('');
  const [schoolPhone, setSchoolPhone] = useState('');
  const [schoolEmail, setSchoolEmail] = useState('');
  const [defaulterThreshold, setDefaulterThreshold] = useState('75');
  const [primaryColor, setPrimaryColor] = useState('#1d4ed8');

  // Timetable builder form state
  const [ttClassId, setTtClassId] = useState('');
  const [ttSubjectId, setTtSubjectId] = useState('');
  const [ttTeacherId, setTtTeacherId] = useState('');
  const [ttDay, setTtDay] = useState<DayOfWeek>('MONDAY');
  const [ttStart, setTtStart] = useState('09:30');
  const [ttEnd, setTtEnd] = useState('10:15');
  const [ttRoom, setTtRoom] = useState('Room 101');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Quick-add class section form
  const [gradeName, setGradeName] = useState('Grade 6');
  const [sectionName, setSectionName] = useState('A');
  const [capacity, setCapacity] = useState('35');

  // Quick-add holiday form
  const [holidayDate, setHolidayDate] = useState('2026-12-25');
  const [holidayTitle, setHolidayTitle] = useState('Quaid-e-Azam Day');

  // CSV Import state
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);

  // Parent phone recovery modal
  const [recoveryParent, setRecoveryParent] = useState<{
    id: string;
    fullName: string;
    phone: string | null;
  } | null>(null);
  const [newPhone, setNewPhone] = useState('+92');
  const [reason, setReason] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [y, c, s, cal, st, ta, adm, stu, g, a, n, tt, et, ep, fs, con, da, dash, nots, cfg, certs, lvs, corrs, ptms, threads, subs] =
        await Promise.all([
          apiFetch<AcademicYearDto[]>('/school-setup/academic-years'),
          apiFetch<ClassSectionDto[]>('/school-setup/classes'),
          apiFetch<SubjectDto[]>('/school-setup/subjects'),
          apiFetch<CalendarEventDto[]>('/school-setup/calendar'),
          apiFetch<StaffMemberDto[]>('/school-setup/staff'),
          apiFetch<TeacherAssignmentDto[]>('/school-setup/teacher-assignments'),
          apiFetch<AdmissionDto[]>('/sis/admissions'),
          apiFetch<StudentRecordDto[]>('/sis/students'),
          apiFetch<GuardianshipRecord[]>('/guardianships'),
          apiFetch<AuditLogEntry[]>('/audit-logs?limit=25'),
          apiFetch<NotificationLogDto[]>('/notifications/logs?limit=25'),
          apiFetch<TimetableSlotDto[]>('/timetable/slots'),
          apiFetch<ExamTermDto[]>('/exams/terms'),
          apiFetch<ExamPaperDto[]>('/exams/papers'),
          apiFetch<FeeStructureDto[]>('/fees/structures'),
          apiFetch<StudentConcessionDto[]>('/fees/concessions'),
          apiFetch<DuesAgingReportDto>('/fees/reports/dues-aging'),
          apiFetch<RoleDashboardDto>('/reports/dashboard'),
          apiFetch<NoticeDto[]>('/notices'),
          apiFetch<SchoolSettingsDto>('/school-settings'),
          apiFetch<StudentCertificateDto[]>('/certificates'),
          apiFetch<StudentLeaveDto[]>('/leaves'),
          apiFetch<ProfileCorrectionDto[]>('/profile-corrections'),
          apiFetch<PtmEventDto[]>('/ptm/events'),
          apiFetch<MessageThreadDto[]>('/messaging/threads'),
          apiFetch<TimetableSubstitutionDto[]>('/timetable/substitutions'),
        ]);
      setYears(y);
      setClasses(c);
      setSubjects(s);
      setCalendar(cal);
      setStaff(st);
      setAssignments(ta);
      setAdmissions(adm);
      setStudents(stu);
      setGuardianships(g);
      setAuditLogs(a);
      setNotifLogs(n);
      setTimetableSlots(tt);
      setExamTerms(et);
      setExamPapers(ep);
      setFeeStructures(fs);
      setConcessions(con);
      setDuesAging(da);
      setDashboard(dash);
      setNotices(nots);
      setSettings(cfg);
      setCertificates(certs);
      setLeaveRequests(lvs);
      setCorrections(corrs);
      setPtmEvents(ptms);
      setMessageThreads(threads);
      setSubstitutions(subs);
      setSchoolName(cfg.name);
      setSchoolMotto(cfg.motto ?? '');
      setSchoolAddress(cfg.address ?? '');
      setSchoolPhone(cfg.phone ?? '');
      setSchoolEmail(cfg.email ?? '');
      setDefaulterThreshold(String(cfg.attendanceDefaulterThreshold));
      setPrimaryColor(cfg.primaryColor);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<AcademicYearDto[]>('/school-setup/academic-years'),
      apiFetch<ClassSectionDto[]>('/school-setup/classes'),
      apiFetch<SubjectDto[]>('/school-setup/subjects'),
      apiFetch<CalendarEventDto[]>('/school-setup/calendar'),
      apiFetch<StaffMemberDto[]>('/school-setup/staff'),
      apiFetch<TeacherAssignmentDto[]>('/school-setup/teacher-assignments'),
      apiFetch<AdmissionDto[]>('/sis/admissions'),
      apiFetch<StudentRecordDto[]>('/sis/students'),
      apiFetch<GuardianshipRecord[]>('/guardianships'),
      apiFetch<AuditLogEntry[]>('/audit-logs?limit=25'),
      apiFetch<NotificationLogDto[]>('/notifications/logs?limit=25'),
      apiFetch<TimetableSlotDto[]>('/timetable/slots'),
      apiFetch<ExamTermDto[]>('/exams/terms'),
      apiFetch<ExamPaperDto[]>('/exams/papers'),
      apiFetch<FeeStructureDto[]>('/fees/structures'),
      apiFetch<StudentConcessionDto[]>('/fees/concessions'),
      apiFetch<DuesAgingReportDto>('/fees/reports/dues-aging'),
      apiFetch<RoleDashboardDto>('/reports/dashboard'),
      apiFetch<NoticeDto[]>('/notices'),
      apiFetch<SchoolSettingsDto>('/school-settings'),
      apiFetch<StudentCertificateDto[]>('/certificates'),
      apiFetch<StudentLeaveDto[]>('/leaves'),
      apiFetch<ProfileCorrectionDto[]>('/profile-corrections'),
      apiFetch<PtmEventDto[]>('/ptm/events'),
      apiFetch<MessageThreadDto[]>('/messaging/threads'),
      apiFetch<TimetableSubstitutionDto[]>('/timetable/substitutions'),
    ])
      .then(([y, c, s, cal, st, ta, adm, stu, g, a, n, tt, et, ep, fs, con, da, dash, nots, cfg, certs, lvs, corrs, ptms, threads, subs]) => {
        if (!active) return;
        setYears(y);
        setClasses(c);
        setSubjects(s);
        setCalendar(cal);
        setStaff(st);
        setAssignments(ta);
        setAdmissions(adm);
        setStudents(stu);
        setGuardianships(g);
        setAuditLogs(a);
        setNotifLogs(n);
        setTimetableSlots(tt);
        setExamTerms(et);
        setExamPapers(ep);
        setFeeStructures(fs);
        setConcessions(con);
        setDuesAging(da);
        setDashboard(dash);
        setNotices(nots);
        setSettings(cfg);
        setCertificates(certs);
        setLeaveRequests(lvs);
        setCorrections(corrs);
        setPtmEvents(ptms);
        setMessageThreads(threads);
        setSubstitutions(subs);
        if (stu[0]) setCertStudentId((prev) => prev || stu[0].id);
        setSchoolName(cfg.name);
        setSchoolMotto(cfg.motto ?? '');
        setSchoolAddress(cfg.address ?? '');
        setSchoolPhone(cfg.phone ?? '');
        setSchoolEmail(cfg.email ?? '');
        setDefaulterThreshold(String(cfg.attendanceDefaulterThreshold));
        setPrimaryColor(cfg.primaryColor);
        if (c[0]) {
          setTtClassId((prev) => prev || c[0].id);
          setNoticeClassId((prev) => prev || c[0].id);
        }
        if (s[0]) setTtSubjectId((prev) => prev || s[0].id);
        const firstTeacher = st.find((m) => m.user.role === 'TEACHER');
        if (firstTeacher) setTtTeacherId((prev) => prev || firstTeacher.userId);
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

  const handleDownloadExport = async (path: string, filename: string) => {
    setBusyId(path);
    setError(null);
    try {
      const blob = await apiDownloadBlob(path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('publish-notice');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ notice: NoticeDto; queuedAlertsCount: number }>(
        '/notices',
        {
          method: 'POST',
          body: JSON.stringify({
            title: noticeTitle,
            body: noticeBody,
            priority: noticePriority,
            audience: noticeAudience,
            classSectionId:
              noticeAudience === 'CLASS_SECTION' ? noticeClassId : null,
          }),
        },
      );
      setNoticeTitle('');
      setNoticeBody('');
      setNotice(
        `Published "${res.notice.title}" (${res.notice.priority}). Queued ${res.queuedAlertsCount} BullMQ broadcast alert(s).`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish notice');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteNotice = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/notices/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete notice');
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certStudentId) return;
    setBusyId('issue-cert');
    setError(null);
    setNotice(null);
    try {
      const issued = await apiFetch<StudentCertificateDto>('/certificates', {
        method: 'POST',
        body: JSON.stringify({
          studentId: certStudentId,
          type: certType,
          reason: certReason || null,
          markAsTransferred: certType === 'TRANSFER',
        }),
      });
      setCertReason('');
      setNotice(
        `Issued ${issued.type} (${issued.serialNumber}) for ${issued.studentName}.`,
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to issue certificate',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewRequest = async (
    kind: 'leaves' | 'profile-corrections',
    id: string,
    status: 'APPROVED' | 'REJECTED',
  ) => {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/${kind}/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Marked request ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePtmEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentYear) return;
    setBusyId('create-ptm');
    setError(null);
    setNotice(null);
    try {
      const ev = await apiFetch<PtmEventDto>('/ptm/events', {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: currentYear.id,
          title: ptmTitle,
          date: ptmDate,
          startTime: ptmStart,
          endTime: ptmEnd,
          slotDurationMin: 15,
        }),
      });
      setNotice(
        `Created PTM "${ev.title}" with ${ev.totalSlots} auto-generated teacher slots.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create PTM');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleThreadLock = async (thread: MessageThreadDto) => {
    setBusyId(thread.id);
    setError(null);
    try {
      await apiFetch(`/messaging/threads/${thread.id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ isLocked: !thread.isLocked }),
      });
      setNotice(
        `Thread "${thread.subject}" ${!thread.isLocked ? 'locked' : 'unlocked'}.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('save-settings');
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/school-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: schoolName,
          motto: schoolMotto || null,
          address: schoolAddress || null,
          phone: schoolPhone || null,
          email: schoolEmail || null,
          attendanceDefaulterThreshold: Number(defaulterThreshold) || 75,
          primaryColor,
        }),
      });
      setNotice('School branding & settings saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setBusyId(null);
    }
  };

  const currentYear = years.find((y) => y.isCurrent) ?? years[0];

  const handleApproveFeeItem = async (
    kind: 'structures' | 'concessions',
    id: string,
  ) => {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/fees/${kind}/${id}/approve`, { method: 'PATCH' });
      setNotice(`Approved ${kind === 'structures' ? 'fee structure' : 'concession'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    } finally {
      setBusyId(null);
    }
  };

  const handlePaperWorkflow = async (
    paperId: string,
    action: 'approve' | 'reopen',
  ) => {
    setBusyId(paperId);
    setError(null);
    try {
      await apiFetch(`/exams/papers/${paperId}/${action}`, { method: 'PATCH' });
      setNotice(`Exam paper ${action === 'approve' ? 'approved' : 'reopened'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} paper`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishTerm = async (termId: string) => {
    setBusyId(termId);
    setError(null);
    try {
      await apiFetch(`/exams/terms/${termId}/publish`, { method: 'PATCH' });
      setNotice('Exam term published! Verified parents can now view and download PDF report cards.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish term');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTimetableSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentYear || !ttClassId || !ttSubjectId || !ttTeacherId) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/timetable/slots', {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: currentYear.id,
          classSectionId: ttClassId,
          subjectId: ttSubjectId,
          teacherUserId: ttTeacherId,
          dayOfWeek: ttDay,
          startTime: ttStart,
          endTime: ttEnd,
          roomNumber: ttRoom || null,
        }),
      });
      setNotice(`Scheduled ${ttDay} ${ttStart}–${ttEnd} (${ttRoom || 'No room'})`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Timetable clash or error');
    }
  };

  const handleDeleteTimetableSlot = async (slotId: string) => {
    setBusyId(slotId);
    try {
      await apiFetch(`/timetable/slots/${slotId}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete slot');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentYear) return;
    setError(null);
    try {
      await apiFetch('/school-setup/classes', {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: currentYear.id,
          gradeName,
          sectionName,
          capacity: Number(capacity),
        }),
      });
      setNotice(`Created ${gradeName} - ${sectionName}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create class');
    }
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentYear) return;
    setError(null);
    try {
      await apiFetch('/school-setup/calendar', {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: currentYear.id,
          date: holidayDate,
          title: holidayTitle,
          type: 'HOLIDAY',
          isNonWorkingDay: true,
        }),
      });
      setNotice(`Added holiday "${holidayTitle}" on ${holidayDate}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add holiday');
    }
  };

  const handleEnrollAdmission = async (adm: AdmissionDto) => {
    const targetSectionId = adm.targetClassSectionId ?? classes[0]?.id;
    if (!targetSectionId) {
      setError('Create a class section before enrolling admissions');
      return;
    }
    setBusyId(adm.id);
    setError(null);
    try {
      await apiFetch(`/sis/admissions/${adm.id}/enroll`, {
        method: 'POST',
        body: JSON.stringify({ classSectionId: targetSectionId }),
      });
      setNotice(`Enrolled ${adm.applicantName} and verified guardian link.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enrollment failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCsvImport = async (dryRun: boolean) => {
    if (!csvFile) return;
    setError(null);
    setBusyId('csv');
    try {
      const formData = new FormData();
      formData.append('file', csvFile);
      const res = await apiUpload<CsvImportResult>(
        `/sis/students/import?dryRun=${dryRun ? 'true' : 'false'}`,
        formData,
      );
      setCsvResult(res);
      if (!dryRun && res.importedCount > 0) {
        setNotice(`Successfully imported ${res.importedCount} student(s).`);
        await loadAll();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleGuardianshipAction = async (
    id: string,
    action: 'verify' | 'revoke',
  ) => {
    setBusyId(id);
    try {
      await apiFetch(`/guardianships/${id}/${action}`, { method: 'PATCH' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action}`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePhoneRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryParent) return;
    setBusyId(recoveryParent.id);
    try {
      await apiFetch(`/guardianships/parents/${recoveryParent.id}/phone`, {
        method: 'PATCH',
        body: JSON.stringify({ newPhone, reason }),
      });
      setRecoveryParent(null);
      setNewPhone('+92');
      setReason('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phone recovery failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {settings?.name ?? 'Admin Console'}
          </h1>
          <p className="text-sm text-muted-foreground">
            Active Academic Year:{' '}
            <strong>{currentYear?.name ?? 'Not configured'}</strong> ·{' '}
            {classes.length} Class Sections · {students.length} Students
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busyId !== null}
            onClick={() =>
              void handleDownloadExport(
                '/reports/export/fees.xlsx',
                'EduManage-Fees-Report.xlsx',
              )
            }
          >
            Fees .xlsx
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busyId !== null}
            onClick={() =>
              void handleDownloadExport(
                '/reports/export/fees.pdf',
                'EduManage-Fees-Report.pdf',
              )
            }
          >
            Fees .pdf
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busyId !== null}
            onClick={() =>
              void handleDownloadExport(
                '/reports/export/attendance.xlsx',
                'EduManage-Attendance.xlsx',
              )
            }
          >
            Attendance .xlsx
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busyId !== null}
            onClick={() =>
              void handleDownloadExport(
                '/reports/export/students.xlsx',
                'EduManage-Students.xlsx',
              )
            }
          >
            Students .xlsx
          </Button>
          <Button size="sm" variant="outline" onClick={() => void loadAll()}>
            Refresh All
          </Button>
        </div>
      </div>

      {dashboard && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Active Students</CardDescription>
              <CardTitle className="text-2xl">
                {dashboard.metrics['totalStudents'] ?? 0}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Today&apos;s Attendance</CardDescription>
              <CardTitle className="text-2xl">
                {dashboard.metrics['todayAttendancePct'] ?? 0}%
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Fees Collected</CardDescription>
              <CardTitle className="text-xl">
                {dashboard.metrics['collectedFormatted'] ?? 'PKR 0'}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Outstanding Dues</CardDescription>
              <CardTitle className="text-xl text-destructive">
                {dashboard.metrics['outstandingFormatted'] ?? 'PKR 0'}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pending Guardianships</CardDescription>
              <CardTitle className="text-2xl">
                {dashboard.metrics['pendingGuardianships'] ?? 0}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border bg-muted p-3 text-sm">{notice}</div>
      )}

      <Tabs defaultValue="sis" className="w-full">
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="sis">Admissions &amp; SIS</TabsTrigger>
          <TabsTrigger value="notices">
            Notices &amp; Broadcast ({notices.length})
          </TabsTrigger>
          <TabsTrigger value="fees">Fees Governance</TabsTrigger>
          <TabsTrigger value="exams">Exams &amp; Results</TabsTrigger>
          <TabsTrigger value="timetable">Timetable</TabsTrigger>
          <TabsTrigger value="setup">School Setup &amp; Calendar</TabsTrigger>
          <TabsTrigger value="staff">Staff &amp; Assignments</TabsTrigger>
          <TabsTrigger value="alerts">Alert Delivery Logs</TabsTrigger>
          <TabsTrigger value="guardianships">Guardianships</TabsTrigger>
          <TabsTrigger value="certificates">
            Certificates &amp; IDs ({certificates.length})
          </TabsTrigger>
          <TabsTrigger value="requests">
            Leaves &amp; Corrections (
            {leaveRequests.filter((l) => l.status === 'PENDING').length +
              corrections.filter((c) => c.status === 'PENDING').length}
            )
          </TabsTrigger>
          <TabsTrigger value="ptm">
            PTM &amp; Moderation ({ptmEvents.length})
          </TabsTrigger>
          <TabsTrigger value="settings">School Settings</TabsTrigger>
          <TabsTrigger value="audit">Audit Log</TabsTrigger>
        </TabsList>

        {/* TAB 1: SIS & ADMISSIONS */}
        <TabsContent value="sis" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Admissions Pipeline</CardTitle>
              <CardDescription>
                Enroll verified applicants atomically (auto roll number, section
                capacity check, and verified guardian link).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Applicant</TableHead>
                    <TableHead>Guardian</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {admissions.map((adm) => (
                    <TableRow key={adm.id}>
                      <TableCell className="font-medium">
                        {adm.applicantName}
                      </TableCell>
                      <TableCell>
                        {adm.guardianName} ({adm.guardianPhone})
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            adm.status === 'ENROLLED' ? 'default' : 'secondary'
                          }
                        >
                          {adm.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {adm.status !== 'ENROLLED' && (
                          <Button
                            size="sm"
                            disabled={busyId === adm.id}
                            onClick={() => void handleEnrollAdmission(adm)}
                          >
                            Enroll Now
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Student Directory</CardTitle>
              <CardDescription>
                Immutable academic-year enrollments with medical alert badges.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Adm No</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Current Class</TableHead>
                    <TableHead>Medical Alert</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {students.map((st) => (
                    <TableRow key={st.id}>
                      <TableCell className="font-mono text-xs">
                        {st.admissionNo}
                      </TableCell>
                      <TableCell className="font-medium">
                        {st.fullName}
                      </TableCell>
                      <TableCell>
                        {st.currentEnrollment
                          ? `${st.currentEnrollment.gradeName} - ${st.currentEnrollment.sectionName} (Roll #${st.currentEnrollment.rollNumber})`
                          : 'Unassigned'}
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
                      <TableCell>
                        <Badge variant="outline">{st.status}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>CSV Bulk Student Import (Dry-Run Validated)</CardTitle>
              <CardDescription>
                Required columns:{' '}
                <code>
                  admissionNo,fullName,gradeName,sectionName,guardianName,guardianPhone
                </code>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  type="file"
                  accept=".csv"
                  className="max-w-xs"
                  onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                />
                <Button
                  variant="outline"
                  disabled={!csvFile || busyId === 'csv'}
                  onClick={() => void handleCsvImport(true)}
                >
                  Validate (Dry Run)
                </Button>
                <Button
                  disabled={
                    !csvFile ||
                    busyId === 'csv' ||
                    (csvResult !== null && csvResult.errorCount > 0)
                  }
                  onClick={() => void handleCsvImport(false)}
                >
                  Commit Import
                </Button>
              </div>
              {csvResult && (
                <div className="rounded-md border p-3 text-sm space-y-2">
                  <p>
                    Mode: <strong>{csvResult.dryRun ? 'Dry Run' : 'Commit'}</strong>{' '}
                    · Total: {csvResult.totalRows} · Valid:{' '}
                    {csvResult.validCount} · Errors: {csvResult.errorCount} ·
                    Imported: {csvResult.importedCount}
                  </p>
                  {csvResult.errors.length > 0 && (
                    <ul className="list-disc pl-5 text-xs text-destructive">
                      {csvResult.errors.map((er, i) => (
                        <li key={i}>
                          Row {er.row} ({er.field}): {er.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: FEES GOVERNANCE (ACCOUNTANT DRAFTS -> ADMIN APPROVES) */}
        <TabsContent value="fees" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Outstanding Dues Snapshot</CardTitle>
              <CardDescription>
                Total Outstanding:{' '}
                <strong>
                  {formatPkrFromPaisa(duesAging?.totalOutstandingPaisa ?? 0)}
                </strong>{' '}
                ({duesAging?.totalOverdueInvoices ?? 0} overdue invoices)
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-4">
              {(duesAging?.buckets ?? []).map((b) => (
                <div key={b.bucket} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{b.label}</p>
                  <p className="mt-1 font-bold">
                    {formatPkrFromPaisa(b.totalBalancePaisa)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {b.invoiceCount} invoice(s)
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Fee Structures Approval ({feeStructures.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Structure</TableHead>
                    <TableHead>Grade</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {feeStructures.map((fs) => (
                    <TableRow key={fs.id}>
                      <TableCell className="font-medium">{fs.name}</TableCell>
                      <TableCell>{fs.gradeName}</TableCell>
                      <TableCell>{formatPkrFromPaisa(fs.totalAmountPaisa)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            fs.approvalStatus === 'APPROVED'
                              ? 'default'
                              : 'secondary'
                          }
                        >
                          {fs.approvalStatus}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {fs.approvalStatus === 'DRAFT' && (
                          <Button
                            size="sm"
                            disabled={busyId === fs.id}
                            onClick={() =>
                              void handleApproveFeeItem('structures', fs.id)
                            }
                          >
                            Approve
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {concessions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Concession Approvals ({concessions.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {concessions.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell>{c.studentName}</TableCell>
                        <TableCell>{c.title}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{c.approvalStatus}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {c.approvalStatus === 'DRAFT' && (
                            <Button
                              size="sm"
                              disabled={busyId === c.id}
                              onClick={() =>
                                void handleApproveFeeItem('concessions', c.id)
                              }
                            >
                              Approve
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* TAB 3: EXAMS & RESULTS APPROVAL / PUBLISH */}
        <TabsContent value="exams" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Exam Terms ({examTerms.length})</CardTitle>
              <CardDescription>
                Publishing a term locks all subject papers and makes A4 PDF
                report cards visible exclusively to verified parents.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Exam Term</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead>Weightage</TableHead>
                    <TableHead>Papers</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {examTerms.map((term) => (
                    <TableRow key={term.id}>
                      <TableCell className="font-medium">{term.name}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {term.startDate} → {term.endDate}
                      </TableCell>
                      <TableCell>{term.weightagePercent}%</TableCell>
                      <TableCell>{term.paperCount}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            term.status === 'PUBLISHED' ? 'default' : 'secondary'
                          }
                        >
                          {term.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {term.status !== 'PUBLISHED' && (
                          <Button
                            size="sm"
                            disabled={busyId === term.id}
                            onClick={() => void handlePublishTerm(term.id)}
                          >
                            Publish to Parents
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Subject Papers Workflow ({examPapers.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Term</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Marks Entered</TableHead>
                    <TableHead>Workflow</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {examPapers.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="text-xs">{p.examTermName}</TableCell>
                      <TableCell>
                        {p.classSection.gradeName} - {p.classSection.sectionName}
                      </TableCell>
                      <TableCell className="font-medium">
                        {p.subject.name} (Max {p.maxMarks})
                      </TableCell>
                      <TableCell>{p.enteredCount}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{p.workflowStatus}</Badge>
                      </TableCell>
                      <TableCell className="space-x-2 text-right">
                        {p.workflowStatus === 'SUBMITTED' && (
                          <Button
                            size="sm"
                            disabled={busyId === p.id}
                            onClick={() =>
                              void handlePaperWorkflow(p.id, 'approve')
                            }
                          >
                            Approve
                          </Button>
                        )}
                        {(p.workflowStatus === 'SUBMITTED' ||
                          p.workflowStatus === 'APPROVED') && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === p.id}
                            onClick={() =>
                              void handlePaperWorkflow(p.id, 'reopen')
                            }
                          >
                            Reopen
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: TIMETABLE BUILDER WITH 3-WAY CLASH DETECTION */}
        <TabsContent value="timetable" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Add Timetable Slot (3-Way Clash Guard)</CardTitle>
              <CardDescription>
                Server blocks Class overlap, Teacher double-booking, and Room
                double-booking on the same day.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateTimetableSlot}
                className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4"
              >
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={ttClassId}
                  onChange={(e) => setTtClassId(e.target.value)}
                  required
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.gradeName} - {c.sectionName}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={ttSubjectId}
                  onChange={(e) => setTtSubjectId(e.target.value)}
                  required
                >
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.code} — {sub.name}
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={ttTeacherId}
                  onChange={(e) => setTtTeacherId(e.target.value)}
                  required
                >
                  {staff
                    .filter((m) => m.user.role === 'TEACHER')
                    .map((t) => (
                      <option key={t.userId} value={t.userId}>
                        {t.user.fullName}
                      </option>
                    ))}
                </select>
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={ttDay}
                  onChange={(e) => setTtDay(e.target.value as DayOfWeek)}
                >
                  {(
                    [
                      'MONDAY',
                      'TUESDAY',
                      'WEDNESDAY',
                      'THURSDAY',
                      'FRIDAY',
                      'SATURDAY',
                    ] as DayOfWeek[]
                  ).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <Input
                  type="time"
                  value={ttStart}
                  onChange={(e) => setTtStart(e.target.value)}
                  required
                />
                <Input
                  type="time"
                  value={ttEnd}
                  onChange={(e) => setTtEnd(e.target.value)}
                  required
                />
                <Input
                  value={ttRoom}
                  onChange={(e) => setTtRoom(e.target.value)}
                  placeholder="Room 101"
                />
                <Button type="submit">Add Slot</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Weekly Timetable ({timetableSlots.length} Slots)</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Day</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Teacher</TableHead>
                    <TableHead>Room</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {timetableSlots.map((slot) => (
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
                      <TableCell>{slot.teacher.fullName}</TableCell>
                      <TableCell>{slot.roomNumber ?? '—'}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busyId === slot.id}
                          onClick={() => void handleDeleteTimetableSlot(slot.id)}
                        >
                          Remove
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: SCHOOL SETUP & CALENDAR */}
        <TabsContent value="setup" className="space-y-6 pt-4">
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Classes &amp; Sections</CardTitle>
                <CardDescription>
                  Enrollment count vs. configured section capacity.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Class</TableHead>
                      <TableHead>Room</TableHead>
                      <TableHead className="text-right">Occupancy</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {classes.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">
                          {c.gradeName} - {c.sectionName}
                        </TableCell>
                        <TableCell>{c.roomNumber ?? '—'}</TableCell>
                        <TableCell className="text-right">
                          <Badge variant="secondary">
                            {c.enrolledCount} / {c.capacity}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <form
                  onSubmit={handleCreateClass}
                  className="grid grid-cols-3 gap-2 pt-2"
                >
                  <Input
                    value={gradeName}
                    onChange={(e) => setGradeName(e.target.value)}
                    placeholder="Grade 6"
                    required
                  />
                  <Input
                    value={sectionName}
                    onChange={(e) => setSectionName(e.target.value)}
                    placeholder="A"
                    required
                  />
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      min={1}
                      max={200}
                      required
                    />
                    <Button type="submit" size="sm">
                      Add
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Holiday &amp; Working-Day Calendar</CardTitle>
                <CardDescription>
                  Guards attendance marking on non-working days.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Type</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {calendar.map((ev) => (
                      <TableRow key={ev.id}>
                        <TableCell className="font-mono text-xs">
                          {ev.date}
                        </TableCell>
                        <TableCell>{ev.title}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{ev.type}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <form
                  onSubmit={handleCreateHoliday}
                  className="flex flex-wrap gap-2 pt-2"
                >
                  <Input
                    type="date"
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                    className="w-40"
                    required
                  />
                  <Input
                    value={holidayTitle}
                    onChange={(e) => setHolidayTitle(e.target.value)}
                    placeholder="Holiday name"
                    className="flex-1"
                    required
                  />
                  <Button type="submit" size="sm">
                    Add Holiday
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Subjects Catalog</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {subjects.map((sub) => (
                <Badge key={sub.id} variant="outline" className="px-3 py-1">
                  {sub.code} — {sub.name}
                  {sub.isElective ? ' (Elective)' : ''}
                  {sub.isCoScholastic ? ' (Co-Scholastic)' : ''}
                </Badge>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: STAFF & ASSIGNMENTS */}
        <TabsContent value="staff" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Staff Directory</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Designation</TableHead>
                    <TableHead>Qualification</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {staff.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-mono text-xs">
                        {m.employeeCode}
                      </TableCell>
                      <TableCell className="font-medium">
                        {m.user.fullName}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{m.user.role}</Badge>
                      </TableCell>
                      <TableCell>{m.designation}</TableCell>
                      <TableCell>{m.qualification ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Teacher Assignments (Class vs. Subject)</CardTitle>
              <CardDescription>
                Determines which teachers can mark daily attendance vs. subject
                marks.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Teacher</TableHead>
                    <TableHead>Class Section</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Subject</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assignments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-medium">
                        {a.teacher.fullName}
                      </TableCell>
                      <TableCell>
                        {a.classSection.gradeName} - {a.classSection.sectionName}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            a.assignmentRole === 'CLASS_TEACHER'
                              ? 'default'
                              : 'outline'
                          }
                        >
                          {a.assignmentRole}
                        </Badge>
                      </TableCell>
                      <TableCell>{a.subject?.name ?? 'Homeroom (All)'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: BULLMQ NOTIFICATION DELIVERY LOGS */}
        <TabsContent value="alerts" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Async Notification Delivery Log (BullMQ)</CardTitle>
              <CardDescription>
                Tracks absence alerts queued via Redis/BullMQ across IN_APP, SMS,
                and EMAIL channels.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Template</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {notifLogs.map((nl) => (
                    <TableRow key={nl.id}>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(nl.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{nl.channel}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {nl.destination}
                      </TableCell>
                      <TableCell className="text-xs">{nl.template}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            nl.status === 'SENT'
                              ? 'default'
                              : nl.status === 'FAILED'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {nl.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: GUARDIANSHIPS */}
        <TabsContent value="guardianships" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Guardianship Verification Queue</CardTitle>
              <CardDescription>
                Parents can only view a child&apos;s data after an Admin marks
                the guardianship as VERIFIED.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Parent</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {guardianships.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell className="font-medium">
                        {g.parent.fullName}
                      </TableCell>
                      <TableCell>{g.parent.phone ?? '—'}</TableCell>
                      <TableCell>
                        {g.student.fullName} ({g.student.admissionNo})
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            g.status === 'VERIFIED'
                              ? 'default'
                              : g.status === 'PENDING'
                                ? 'secondary'
                                : 'destructive'
                          }
                        >
                          {g.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="space-x-2 text-right">
                        {g.status !== 'VERIFIED' && (
                          <Button
                            size="sm"
                            disabled={busyId === g.id}
                            onClick={() =>
                              void handleGuardianshipAction(g.id, 'verify')
                            }
                          >
                            Verify
                          </Button>
                        )}
                        {g.status !== 'REVOKED' && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busyId === g.id}
                            onClick={() =>
                              void handleGuardianshipAction(g.id, 'revoke')
                            }
                          >
                            Revoke
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRecoveryParent(g.parent);
                            setNewPhone(g.parent.phone ?? '+92');
                          }}
                        >
                          Change Phone
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: AUDIT LOG */}
        <TabsContent value="audit" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Immutable Audit Log (Latest 25)</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Entity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditLogs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            log.action.includes('IDOR') ||
                            log.action.includes('REPLAY') ||
                            log.action.includes('LOCKED')
                              ? 'destructive'
                              : 'outline'
                          }
                        >
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell>{log.actorRole ?? 'SYSTEM'}</TableCell>
                      <TableCell className="text-xs">
                        {log.entityType}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB: NOTICES & EMERGENCY BROADCAST */}
        <TabsContent value="notices" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Publish Notice / Emergency Broadcast</CardTitle>
              <CardDescription>
                HIGH and EMERGENCY broadcasts fan out asynchronously via BullMQ
                to all targeted parents and staff.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePublishNotice} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <select
                    className="rounded-md border bg-background px-3 py-2 text-sm"
                    value={noticePriority}
                    onChange={(e) =>
                      setNoticePriority(e.target.value as NoticePriority)
                    }
                  >
                    <option value="NORMAL">NORMAL Circular</option>
                    <option value="HIGH">HIGH Priority (Alert)</option>
                    <option value="EMERGENCY">
                      EMERGENCY Broadcast (SMS + Banner)
                    </option>
                  </select>
                  <select
                    className="rounded-md border bg-background px-3 py-2 text-sm"
                    value={noticeAudience}
                    onChange={(e) =>
                      setNoticeAudience(e.target.value as NoticeAudience)
                    }
                  >
                    <option value="ALL">All Parents &amp; Staff</option>
                    <option value="PARENTS">All Parents</option>
                    <option value="TEACHERS">All Teachers</option>
                    <option value="CLASS_SECTION">Specific Class Section</option>
                  </select>
                  {noticeAudience === 'CLASS_SECTION' && (
                    <select
                      className="rounded-md border bg-background px-3 py-2 text-sm"
                      value={noticeClassId}
                      onChange={(e) => setNoticeClassId(e.target.value)}
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.gradeName} - {c.sectionName}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <Input
                  placeholder="Notice headline (e.g., Sudden Rain Holiday Tomorrow)"
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  required
                />
                <Textarea
                  rows={3}
                  placeholder="Detailed circular message..."
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  required
                />
                <Button
                  type="submit"
                  variant={
                    noticePriority === 'EMERGENCY' ? 'destructive' : 'default'
                  }
                  disabled={busyId === 'publish-notice'}
                >
                  {noticePriority === 'EMERGENCY'
                    ? 'Send EMERGENCY Broadcast'
                    : 'Publish Notice'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Published Notices ({notices.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {notices.map((n) => (
                <div
                  key={n.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          n.priority === 'EMERGENCY'
                            ? 'destructive'
                            : n.priority === 'HIGH'
                              ? 'default'
                              : 'secondary'
                        }
                      >
                        {n.priority}
                      </Badge>
                      <Badge variant="outline">{n.audience}</Badge>
                      <span className="font-semibold">{n.title}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{n.body}</p>
                    <p className="text-xs text-muted-foreground">
                      By {n.author.fullName} · Acknowledged by{' '}
                      <strong>{n.acknowledgementCount}</strong> user(s)
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === n.id}
                    onClick={() => void handleDeleteNotice(n.id)}
                  >
                    Delete
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB: CERTIFICATES & STUDENT ID CARDS */}
        <TabsContent value="certificates" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Issue Official Certificate / Student ID Card</CardTitle>
              <CardDescription>
                Generates school-branded A4 Bonafide, Transfer Certificate (TC),
                or QR Student ID Card PDFs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleIssueCertificate}
                className="grid gap-3 sm:grid-cols-4"
              >
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={certStudentId}
                  onChange={(e) => setCertStudentId(e.target.value)}
                  required
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.admissionNo})
                    </option>
                  ))}
                </select>
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={certType}
                  onChange={(e) =>
                    setCertType(e.target.value as CertificateType)
                  }
                >
                  <option value="BONAFIDE">Bonafide Certificate</option>
                  <option value="ID_CARD">Student ID Card (with QR)</option>
                  <option value="TRANSFER">Transfer Certificate (TC)</option>
                </select>
                <Input
                  placeholder="Purpose / reason (optional)"
                  value={certReason}
                  onChange={(e) => setCertReason(e.target.value)}
                />
                <Button type="submit" disabled={busyId === 'issue-cert'}>
                  Issue Certificate
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Issued Certificates ({certificates.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {certificates.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <div>
                    <Badge variant="outline" className="mr-2">
                      {c.serialNumber}
                    </Badge>
                    <span className="font-semibold">{c.studentName}</span> ·{' '}
                    {c.type}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleDownloadExport(
                        `/certificates/${c.id}/pdf`,
                        `${c.serialNumber}.pdf`,
                      )
                    }
                  >
                    Download PDF
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB: LEAVES & PROFILE CORRECTIONS */}
        <TabsContent value="requests" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>
                Parent Profile Correction Queue ({corrections.length})
              </CardTitle>
              <CardDescription>
                Approving atomically updates the student record with full
                before/after audit trail.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {corrections.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <div className="space-y-1">
                    <p className="font-medium">
                      {c.studentName} ({c.admissionNo}) — requested by{' '}
                      {c.parentName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Changes: {JSON.stringify(c.requestedChanges)} · Reason:{' '}
                      {c.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        c.status === 'APPROVED'
                          ? 'default'
                          : c.status === 'REJECTED'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {c.status}
                    </Badge>
                    {c.status === 'PENDING' && (
                      <>
                        <Button
                          size="sm"
                          disabled={busyId === c.id}
                          onClick={() =>
                            void handleReviewRequest(
                              'profile-corrections',
                              c.id,
                              'APPROVED',
                            )
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === c.id}
                          onClick={() =>
                            void handleReviewRequest(
                              'profile-corrections',
                              c.id,
                              'REJECTED',
                            )
                          }
                        >
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Student Leave Oversight ({leaveRequests.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {leaveRequests.map((lv) => (
                <div
                  key={lv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {lv.studentName} ({lv.className ?? 'Unassigned'}) ·{' '}
                      {lv.fromDate} → {lv.toDate}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Parent: {lv.parentName} · {lv.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{lv.status}</Badge>
                    {lv.status === 'PENDING' && (
                      <>
                        <Button
                          size="sm"
                          disabled={busyId === lv.id}
                          onClick={() =>
                            void handleReviewRequest('leaves', lv.id, 'APPROVED')
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === lv.id}
                          onClick={() =>
                            void handleReviewRequest('leaves', lv.id, 'REJECTED')
                          }
                        >
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB: PTM EVENTS, MODERATION & SUBSTITUTIONS */}
        <TabsContent value="ptm" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Create PTM Event (Auto-Generate 15-Min Slots)</CardTitle>
              <CardDescription>
                Generates bookable slots for all active teachers so parents can
                book online.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreatePtmEvent}
                className="grid gap-3 sm:grid-cols-5"
              >
                <Input
                  value={ptmTitle}
                  onChange={(e) => setPtmTitle(e.target.value)}
                  placeholder="PTM Title"
                  required
                />
                <Input
                  type="date"
                  value={ptmDate}
                  onChange={(e) => setPtmDate(e.target.value)}
                  required
                />
                <Input
                  type="time"
                  value={ptmStart}
                  onChange={(e) => setPtmStart(e.target.value)}
                  required
                />
                <Input
                  type="time"
                  value={ptmEnd}
                  onChange={(e) => setPtmEnd(e.target.value)}
                  required
                />
                <Button type="submit" disabled={busyId === 'create-ptm'}>
                  Create PTM
                </Button>
              </form>
              <div className="mt-4 space-y-2">
                {ptmEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between rounded border p-2.5 text-xs"
                  >
                    <span>
                      <strong>{ev.title}</strong> · {ev.date} ({ev.startTime}–
                      {ev.endTime})
                    </span>
                    <Badge variant="outline">
                      {ev.bookedSlots} / {ev.totalSlots} booked
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                Parent–Teacher Messaging Moderation ({messageThreads.length})
              </CardTitle>
              <CardDescription>
                Lock threads to halt further replies; every moderation action is
                audit-logged.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {messageThreads.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No message threads yet.
                </p>
              ) : (
                messageThreads.map((th) => (
                  <div
                    key={th.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        {th.subject} ({th.studentName})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Parent: {th.parentName} ↔ Teacher: {th.teacherName} ·{' '}
                        {th.messageCount} message(s)
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={th.isLocked ? 'default' : 'outline'}
                      disabled={busyId === th.id}
                      onClick={() => void handleToggleThreadLock(th)}
                    >
                      {th.isLocked ? 'Unlock Thread' : 'Lock Thread'}
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                Active Timetable Substitutions ({substitutions.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {substitutions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No teacher substitutions assigned yet.
                </p>
              ) : (
                substitutions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between rounded border p-2.5"
                  >
                    <span>
                      <strong>{sub.date}</strong> {sub.startTime}–{sub.endTime} ·{' '}
                      {sub.className} ({sub.subjectName}):{' '}
                      {sub.originalTeacherName} →{' '}
                      <strong>{sub.substituteTeacherName}</strong>
                    </span>
                    <Badge variant="secondary">{sub.reason ?? 'Cover'}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB: SCHOOL SETTINGS */}
        <TabsContent value="settings" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>School Branding &amp; Configuration</CardTitle>
              <CardDescription>
                Appears on PDF report cards, fee receipts, and dashboards.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleSaveSettings}
                className="grid max-w-2xl gap-4 sm:grid-cols-2"
              >
                <div className="space-y-1">
                  <Label htmlFor="set-name">School Name</Label>
                  <Input
                    id="set-name"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="set-motto">Motto</Label>
                  <Input
                    id="set-motto"
                    value={schoolMotto}
                    onChange={(e) => setSchoolMotto(e.target.value)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="set-address">Address</Label>
                  <Input
                    id="set-address"
                    value={schoolAddress}
                    onChange={(e) => setSchoolAddress(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="set-phone">Phone</Label>
                  <Input
                    id="set-phone"
                    value={schoolPhone}
                    onChange={(e) => setSchoolPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="set-email">Contact Email</Label>
                  <Input
                    id="set-email"
                    type="email"
                    value={schoolEmail}
                    onChange={(e) => setSchoolEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="set-threshold">
                    Attendance Defaulter Threshold (%)
                  </Label>
                  <Input
                    id="set-threshold"
                    type="number"
                    min={1}
                    max={100}
                    value={defaulterThreshold}
                    onChange={(e) => setDefaulterThreshold(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="set-color">Brand Color (Hex)</Label>
                  <Input
                    id="set-color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={busyId === 'save-settings'}>
                    Save School Settings
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog
        open={recoveryParent !== null}
        onOpenChange={(open) => {
          if (!open) setRecoveryParent(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Parent Phone Recovery</DialogTitle>
            <DialogDescription>
              Update OTP phone number for {recoveryParent?.fullName}. Active
              parent sessions will be revoked and logged.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePhoneRecovery} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rec-phone">New Mobile Number (+92)</Label>
              <Input
                id="rec-phone"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rec-reason">Verification Reason</Label>
              <Input
                id="rec-reason"
                placeholder="e.g. Parent verified CNIC in office after SIM loss"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={busyId === recoveryParent?.id}
            >
              Update Phone &amp; Revoke Old Sessions
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
