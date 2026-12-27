'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  AcademicYearDto,
  AdmissionDto,
  AuditLogEntry,
  CalendarEventDto,
  ClassSectionDto,
  CsvImportResult,
  GuardianshipRecord,
  NotificationLogDto,
  StaffMemberDto,
  StudentRecordDto,
  SubjectDto,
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
import { apiFetch, apiUpload } from '@/lib/api-client';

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
      const [y, c, s, cal, st, ta, adm, stu, g, a, n] = await Promise.all([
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
    ])
      .then(([y, c, s, cal, st, ta, adm, stu, g, a, n]) => {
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

  const currentYear = years.find((y) => y.isCurrent) ?? years[0];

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
          <h1 className="text-2xl font-bold tracking-tight">Admin Console</h1>
          <p className="text-sm text-muted-foreground">
            Active Academic Year:{' '}
            <strong>{currentYear?.name ?? 'Not configured'}</strong> ·{' '}
            {classes.length} Class Sections · {students.length} Students
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void loadAll()}>
          Refresh All
        </Button>
      </div>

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
          <TabsTrigger value="setup">School Setup &amp; Calendar</TabsTrigger>
          <TabsTrigger value="staff">Staff &amp; Assignments</TabsTrigger>
          <TabsTrigger value="alerts">Alert Delivery Logs</TabsTrigger>
          <TabsTrigger value="guardianships">Guardianships</TabsTrigger>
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

        {/* TAB 2: SCHOOL SETUP & CALENDAR */}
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
