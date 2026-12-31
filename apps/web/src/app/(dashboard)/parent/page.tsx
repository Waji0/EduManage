'use client';

import { useEffect, useState } from 'react';
import {
  formatPkrFromPaisa,
  type CheckoutSessionDto,
  type FeeInvoiceDto,
  type FeePaymentDto,
  type HomeworkEntryDto,
  type MessageThreadDto,
  type NoticeDto,
  type NotificationLogDto,
  type ProfileCorrectionDto,
  type PtmEventDto,
  type PtmSlotDto,
  type StudentAttendanceHistoryDto,
  type StudentDocumentDto,
  type StudentLeaveDto,
  type StudentRecordDto,
  type StudentReportCardDto,
  type ThreadMessageDto,
  type TimetableSlotDto,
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
import { Textarea } from '@/components/ui/textarea';
import { apiDownloadBlob, apiFetch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';

export default function ParentDashboardPage() {
  const { user } = useAuth();
  const childrenList = user?.children ?? [];
  const [selectedChildId, setSelectedChildId] = useState<string | null>(
    childrenList[0]?.id ?? null,
  );
  const [student, setStudent] = useState<StudentRecordDto | null>(null);
  const [documents, setDocuments] = useState<StudentDocumentDto[]>([]);
  const [attendance, setAttendance] =
    useState<StudentAttendanceHistoryDto | null>(null);
  const [alerts, setAlerts] = useState<NotificationLogDto[]>([]);
  const [homework, setHomework] = useState<HomeworkEntryDto[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlotDto[]>([]);
  const [reportCards, setReportCards] = useState<StudentReportCardDto[]>([]);
  const [invoices, setInvoices] = useState<FeeInvoiceDto[]>([]);
  const [payments, setPayments] = useState<FeePaymentDto[]>([]);
  const [notices, setNotices] = useState<NoticeDto[]>([]);
  const [leaves, setLeaves] = useState<StudentLeaveDto[]>([]);
  const [corrections, setCorrections] = useState<ProfileCorrectionDto[]>([]);
  const [ptmEvents, setPtmEvents] = useState<PtmEventDto[]>([]);
  const [ptmSlots, setPtmSlots] = useState<PtmSlotDto[]>([]);
  const [selectedPtmId, setSelectedPtmId] = useState<string>('');
  const [threads, setThreads] = useState<MessageThreadDto[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [threadMessages, setThreadMessages] = useState<ThreadMessageDto[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [leaveFrom, setLeaveFrom] = useState('2026-12-30');
  const [leaveTo, setLeaveTo] = useState('2026-12-30');
  const [leaveReason, setLeaveReason] = useState('');
  const [corrMedical, setCorrMedical] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [busyAckId, setBusyAckId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeChildId = selectedChildId ?? childrenList[0]?.id ?? null;

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<NoticeDto[]>('/notices'),
      apiFetch<StudentLeaveDto[]>('/leaves'),
      apiFetch<ProfileCorrectionDto[]>('/profile-corrections'),
      apiFetch<PtmEventDto[]>('/ptm/events'),
      apiFetch<MessageThreadDto[]>('/messaging/threads'),
    ])
      .then(([nots, lvs, corrs, ptms, ths]) => {
        if (!active) return;
        setNotices(nots);
        setLeaves(lvs);
        setCorrections(corrs);
        setPtmEvents(ptms);
        setThreads(ths);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAcknowledgeNotice = async (noticeId: string) => {
    setBusyAckId(noticeId);
    try {
      await apiFetch(`/notices/${noticeId}/acknowledge`, { method: 'POST' });
      setNotices((prev) =>
        prev.map((n) =>
          n.id === noticeId
            ? {
                ...n,
                acknowledgedByMe: true,
                acknowledgementCount: n.acknowledgedByMe
                  ? n.acknowledgementCount
                  : n.acknowledgementCount + 1,
              }
            : n,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to acknowledge notice',
      );
    } finally {
      setBusyAckId(null);
    }
  };

  const unackedEmergencies = notices.filter(
    (n) => n.priority === 'EMERGENCY' && !n.acknowledgedByMe,
  );

  useEffect(() => {
    if (!activeChildId) return;
    let active = true;
    Promise.all([
      apiFetch<StudentRecordDto>(`/sis/students/${activeChildId}`),
      apiFetch<StudentDocumentDto[]>(`/sis/students/${activeChildId}/documents`),
      apiFetch<StudentAttendanceHistoryDto>(
        `/attendance/students/${activeChildId}`,
      ),
      apiFetch<NotificationLogDto[]>(
        `/notifications/logs?studentId=${encodeURIComponent(activeChildId)}&limit=10`,
      ),
      apiFetch<HomeworkEntryDto[]>(`/homework/students/${activeChildId}`),
      apiFetch<TimetableSlotDto[]>(`/timetable/students/${activeChildId}`),
      apiFetch<StudentReportCardDto[]>(
        `/exams/students/${activeChildId}/report-cards`,
      ),
      apiFetch<FeeInvoiceDto[]>('/fees/invoices'),
      apiFetch<FeePaymentDto[]>('/fees/payments'),
    ])
      .then(([profile, docs, att, notif, hw, tt, cards, invs, pays]) => {
        if (!active) return;
        setStudent(profile);
        setDocuments(docs);
        setAttendance(att);
        setAlerts(notif.filter((n) => n.channel === 'IN_APP'));
        setHomework(hw);
        setTimetable(tt);
        setReportCards(cards);
        setInvoices(invs);
        setPayments(pays);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) {
          setStudent(null);
          setDocuments([]);
          setAttendance(null);
          setAlerts([]);
          setHomework([]);
          setTimetable([]);
          setReportCards([]);
          setInvoices([]);
          setPayments([]);
          setError(err instanceof Error ? err.message : 'Unable to load child');
        }
      });
    return () => {
      active = false;
    };
  }, [activeChildId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Parent Portal</h1>
        <p className="text-sm text-muted-foreground">
          Switch between your verified children to view today&apos;s attendance,
          alerts, profile details, and private documents.
        </p>
      </div>

      {unackedEmergencies.map((em) => (
        <div
          key={em.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border-2 border-destructive bg-destructive/10 p-4 text-sm"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="destructive">EMERGENCY BROADCAST</Badge>
              <span className="font-bold text-destructive">{em.title}</span>
            </div>
            <p className="text-foreground">{em.body}</p>
          </div>
          <Button
            size="sm"
            variant="destructive"
            disabled={busyAckId === em.id}
            onClick={() => void handleAcknowledgeNotice(em.id)}
          >
            Acknowledge
          </Button>
        </div>
      ))}

      {(user?.pendingGuardianshipsCount ?? 0) > 0 && (
        <div className="rounded-md border bg-muted p-3 text-sm">
          You have{' '}
          <strong>{user?.pendingGuardianshipsCount}</strong> child link(s)
          awaiting Admin verification.
        </div>
      )}

      {childrenList.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No Verified Children Yet</CardTitle>
            <CardDescription>
              Please contact the school office to verify your guardianship link.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {childrenList.map((child) => (
              <Button
                key={child.id}
                variant={activeChildId === child.id ? 'default' : 'outline'}
                onClick={() => setSelectedChildId(child.id)}
              >
                {child.fullName} ({child.admissionNo})
              </Button>
            ))}
          </div>

          {error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-md border bg-muted p-3 text-sm">
              {notice}
            </div>
          )}

          {/* PROMINENT FEE DUES & COMBINED MULTI-CHILD CHECKOUT CARD */}
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Fee Dues &amp; Online Payments</CardTitle>
                <CardDescription>
                  Combined checkout across all your verified children in PKR.
                </CardDescription>
              </div>
              {invoices.some((i) => i.balancePaisa > 0) && (
                <Button
                  disabled={paying}
                  onClick={async () => {
                    const unpaidIds = invoices
                      .filter((i) => i.balancePaisa > 0)
                      .map((i) => i.id);
                    if (unpaidIds.length === 0) return;
                    setPaying(true);
                    setError(null);
                    setNotice(null);
                    try {
                      const session = await apiFetch<CheckoutSessionDto>(
                        '/fees/checkout',
                        {
                          method: 'POST',
                          body: JSON.stringify({ invoiceIds: unpaidIds }),
                        },
                      );
                      if (session.isMock) {
                        const rec = await apiFetch<{
                          receiptNumber: string | null;
                        }>('/fees/webhooks/mock-complete', {
                          method: 'POST',
                          body: JSON.stringify({ sessionId: session.sessionId }),
                        });
                        setNotice(
                          `Dev Mock payment reconciled! Receipt ${rec.receiptNumber ?? ''} issued.`,
                        );
                        const [newInvs, newPays] = await Promise.all([
                          apiFetch<FeeInvoiceDto[]>('/fees/invoices'),
                          apiFetch<FeePaymentDto[]>('/fees/payments'),
                        ]);
                        setInvoices(newInvs);
                        setPayments(newPays);
                      } else {
                        window.location.href = session.checkoutUrl;
                      }
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : 'Checkout failed',
                      );
                    } finally {
                      setPaying(false);
                    }
                  }}
                >
                  {paying
                    ? 'Processing...'
                    : `Pay All Dues (${formatPkrFromPaisa(
                        invoices.reduce((s, i) => s + i.balancePaisa, 0),
                      )})`}
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {invoices.length === 0 ? (
                <p className="text-muted-foreground">
                  No fee invoices issued yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border p-2.5 text-xs"
                    >
                      <div>
                        <p className="font-medium">
                          {inv.studentName} — {inv.invoiceNumber} (
                          {inv.billingPeriod})
                        </p>
                        <p className="text-muted-foreground">
                          Due: {inv.dueDate} · Total:{' '}
                          {formatPkrFromPaisa(inv.totalPaisa)} · Balance:{' '}
                          <strong>{formatPkrFromPaisa(inv.balancePaisa)}</strong>
                        </p>
                      </div>
                      <Badge
                        variant={
                          inv.status === 'PAID' ? 'default' : 'destructive'
                        }
                      >
                        {inv.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {payments.length > 0 && (
                <div className="space-y-1 pt-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Recent Receipts:
                  </p>
                  {payments.slice(0, 3).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs"
                    >
                      <span>
                        {p.receiptNumber ?? 'PENDING'} ·{' '}
                        {formatPkrFromPaisa(p.amountPaisa)} ({p.status})
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          try {
                            const blob = await apiDownloadBlob(
                              `/fees/payments/${p.id}/receipt.pdf`,
                            );
                            window.open(
                              URL.createObjectURL(blob),
                              '_blank',
                              'noopener',
                            );
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to open receipt PDF',
                            );
                          }
                        }}
                      >
                        Receipt PDF
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {student && (
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle>{student.fullName}</CardTitle>
                    <CardDescription>
                      Admission No: {student.admissionNo}
                    </CardDescription>
                  </div>
                  <Badge>{student.status}</Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div>
                    <span className="text-muted-foreground">Enrollment: </span>
                    <strong>
                      {student.currentEnrollment
                        ? `${student.currentEnrollment.gradeName} - ${student.currentEnrollment.sectionName} (Roll #${student.currentEnrollment.rollNumber}, ${student.currentEnrollment.academicYearName})`
                        : 'Not enrolled'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">
                      Medical / Allergy Alert:{' '}
                    </span>
                    {student.medicalFlags ? (
                      <Badge variant="destructive">{student.medicalFlags}</Badge>
                    ) : (
                      <span>None recorded</span>
                    )}
                  </div>
                  {student.emergencyContacts &&
                    student.emergencyContacts.length > 0 && (
                      <div>
                        <p className="text-muted-foreground">
                          Emergency Contacts:
                        </p>
                        <ul className="list-disc pl-5 text-xs">
                          {student.emergencyContacts.map((ec, i) => (
                            <li key={i}>
                              {ec.name} ({ec.relation}) — {ec.phone}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle>Attendance Summary</CardTitle>
                    <CardDescription>
                      Today:{' '}
                      <strong>{attendance?.todayStatus ?? 'Not marked yet'}</strong>
                    </CardDescription>
                  </div>
                  <Badge
                    variant={
                      (attendance?.attendancePercentage ?? 100) < 75
                        ? 'destructive'
                        : 'secondary'
                    }
                  >
                    {attendance?.attendancePercentage ?? 100}%
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>Present: {attendance?.presentDays ?? 0}</span>
                    <span>Absent: {attendance?.absentDays ?? 0}</span>
                    <span>Late: {attendance?.lateDays ?? 0}</span>
                    <span>Total: {attendance?.totalDays ?? 0}</span>
                  </div>
                  {(attendance?.recentRecords.length ?? 0) > 0 && (
                    <div className="space-y-1">
                      {attendance?.recentRecords.slice(0, 5).map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between rounded border px-2 py-1 text-xs"
                        >
                          <span className="font-mono">{r.date}</span>
                          <Badge
                            variant={
                              r.status === 'ABSENT' ? 'destructive' : 'outline'
                            }
                          >
                            {r.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Published Report Cards ({reportCards.length})</CardTitle>
                  <CardDescription>
                    Official results published by the school administration.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {reportCards.length === 0 ? (
                    <p className="text-muted-foreground">
                      No published report cards available yet.
                    </p>
                  ) : (
                    reportCards.map((card) => (
                      <div
                        key={card.examTermId}
                        className="rounded-md border p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-medium">{card.examTermName}</p>
                            <p className="text-xs text-muted-foreground">
                              {card.totalObtainedMarks}/{card.totalMaxMarks} (
                              {card.overallPercentage}%) · Grade{' '}
                              <strong>{card.overallGrade}</strong> (GPA{' '}
                              {card.overallGpa.toFixed(1)})
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={
                                card.result === 'PASS'
                                  ? 'default'
                                  : 'destructive'
                              }
                            >
                              {card.result}
                            </Badge>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                try {
                                  const blob = await apiDownloadBlob(
                                    `/exams/terms/${card.examTermId}/students/${card.student.id}/report-card.pdf`,
                                  );
                                  const url = URL.createObjectURL(blob);
                                  window.open(url, '_blank', 'noopener');
                                } catch (err) {
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Failed to download PDF',
                                  );
                                }
                              }}
                            >
                              Download PDF
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-1">
                          {card.subjects.map((sub) => (
                            <div
                              key={sub.subjectCode}
                              className="flex items-center justify-between text-xs text-muted-foreground"
                            >
                              <span>{sub.subjectName}</span>
                              <span>
                                {sub.isCoScholastic
                                  ? sub.coScholasticGrade
                                  : sub.markStatus === 'ABSENT'
                                    ? 'AB'
                                    : sub.markStatus === 'EXEMPT'
                                      ? 'EX'
                                      : `${sub.marksObtained}/${sub.maxMarks} (${sub.grade})`}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Daily Homework / Diary ({homework.length})</CardTitle>
                  <CardDescription>
                    Posted by your child&apos;s teachers for their current class.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {homework.length === 0 ? (
                    <p className="text-muted-foreground">
                      No homework posted yet.
                    </p>
                  ) : (
                    homework.slice(0, 6).map((hw) => (
                      <div key={hw.id} className="rounded-md border p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline">{hw.subject.name}</Badge>
                          <span className="text-xs text-muted-foreground">
                            Due: {hw.dueDate}
                          </span>
                        </div>
                        <p className="font-medium">{hw.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {hw.instructions}
                        </p>
                        {hw.attachment && (
                          <a
                            href={hw.attachment.signedDownloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block text-xs underline"
                          >
                            Download: {hw.attachment.name}
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Weekly Timetable ({timetable.length})</CardTitle>
                  <CardDescription>
                    Class schedule for{' '}
                    {student.currentEnrollment
                      ? `${student.currentEnrollment.gradeName} - ${student.currentEnrollment.sectionName}`
                      : 'current section'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {timetable.length === 0 ? (
                    <p className="text-muted-foreground">
                      No timetable slots published yet.
                    </p>
                  ) : (
                    timetable.map((slot) => (
                      <div
                        key={slot.id}
                        className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{slot.dayOfWeek.slice(0, 3)}</Badge>
                          <span className="font-mono">
                            {slot.startTime}–{slot.endTime}
                          </span>
                          <span className="font-medium">{slot.subject.name}</span>
                        </div>
                        <span className="text-muted-foreground">
                          {slot.roomNumber ?? slot.teacher.fullName}
                        </span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>School Notices &amp; Circulars ({notices.length})</CardTitle>
                  <CardDescription>
                    Official announcements scoped to your children&apos;s classes.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {notices.length === 0 ? (
                    <p className="text-muted-foreground">
                      No school notices posted yet.
                    </p>
                  ) : (
                    notices.map((n) => (
                      <div key={n.id} className="space-y-1 rounded-md border p-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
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
                            <span className="font-semibold">{n.title}</span>
                          </div>
                          {n.acknowledgedByMe ? (
                            <Badge variant="outline">Acknowledged</Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyAckId === n.id}
                              onClick={() => void handleAcknowledgeNotice(n.id)}
                            >
                              Acknowledge
                            </Button>
                          )}
                        </div>
                        <p className="text-muted-foreground">{n.body}</p>
                        {n.attachment && (
                          <a
                            href={n.attachment.signedDownloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block underline"
                          >
                            Attachment: {n.attachment.name}
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Absence &amp; School Alerts ({alerts.length})</CardTitle>
                  <CardDescription>
                    Delivered asynchronously via BullMQ.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {alerts.length === 0 ? (
                    <p className="text-muted-foreground">
                      No alerts for this child yet.
                    </p>
                  ) : (
                    alerts.map((al) => (
                      <div key={al.id} className="rounded-md border p-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">
                            {String(al.payload['subject'] ?? al.template)}
                          </span>
                          <Badge variant="outline">{al.status}</Badge>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {String(al.payload['body'] ?? '')}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Leave Applications ({leaves.length})</CardTitle>
                  <CardDescription>
                    Submit leave requests for {student.fullName} (approved by
                    Class Teacher).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <form
                    className="space-y-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!activeChildId) return;
                      setError(null);
                      setNotice(null);
                      try {
                        await apiFetch(`/leaves/students/${activeChildId}`, {
                          method: 'POST',
                          body: JSON.stringify({
                            fromDate: leaveFrom,
                            toDate: leaveTo,
                            reason: leaveReason,
                          }),
                        });
                        setLeaveReason('');
                        setNotice('Leave application submitted to Class Teacher.');
                        setLeaves(await apiFetch<StudentLeaveDto[]>('/leaves'));
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'Failed to submit leave',
                        );
                      }
                    }}
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="date"
                        value={leaveFrom}
                        onChange={(e) => setLeaveFrom(e.target.value)}
                        required
                      />
                      <Input
                        type="date"
                        value={leaveTo}
                        onChange={(e) => setLeaveTo(e.target.value)}
                        required
                      />
                    </div>
                    <Textarea
                      rows={2}
                      placeholder="Reason for leave (e.g., Medical appointment / fever)"
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      required
                    />
                    <Button size="sm" type="submit">
                      Submit Leave Request
                    </Button>
                  </form>
                  {leaves
                    .filter((l) => l.studentId === activeChildId)
                    .map((l) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs"
                      >
                        <span>
                          {l.fromDate} → {l.toDate}: {l.reason}
                        </span>
                        <Badge variant="outline">{l.status}</Badge>
                      </div>
                    ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Request Profile Correction</CardTitle>
                  <CardDescription>
                    Corrections enter the Admin approval queue before updating
                    official records.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <form
                    className="space-y-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!activeChildId) return;
                      setError(null);
                      setNotice(null);
                      try {
                        await apiFetch(
                          `/profile-corrections/students/${activeChildId}`,
                          {
                            method: 'POST',
                            body: JSON.stringify({
                              medicalFlags: corrMedical || null,
                              reason: corrReason,
                            }),
                          },
                        );
                        setCorrMedical('');
                        setCorrReason('');
                        setNotice('Profile correction sent for Admin review.');
                        setCorrections(
                          await apiFetch<ProfileCorrectionDto[]>(
                            '/profile-corrections',
                          ),
                        );
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'Failed to submit correction',
                        );
                      }
                    }}
                  >
                    <Input
                      placeholder="Updated medical / allergy note"
                      value={corrMedical}
                      onChange={(e) => setCorrMedical(e.target.value)}
                      required
                    />
                    <Input
                      placeholder="Reason for update"
                      value={corrReason}
                      onChange={(e) => setCorrReason(e.target.value)}
                      required
                    />
                    <Button size="sm" variant="outline" type="submit">
                      Submit Correction
                    </Button>
                  </form>
                  {corrections
                    .filter((c) => c.studentId === activeChildId)
                    .map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs"
                      >
                        <span>{c.reason}</span>
                        <Badge variant="outline">{c.status}</Badge>
                      </div>
                    ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>PTM Slot Booking ({ptmEvents.length})</CardTitle>
                  <CardDescription>
                    Select an upcoming Parent–Teacher Meeting to book a 15-minute
                    slot for {student.fullName}.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="flex flex-wrap gap-2">
                    {ptmEvents.map((ev) => (
                      <Button
                        key={ev.id}
                        size="sm"
                        variant={selectedPtmId === ev.id ? 'default' : 'outline'}
                        onClick={async () => {
                          setSelectedPtmId(ev.id);
                          try {
                            setPtmSlots(
                              await apiFetch<PtmSlotDto[]>(
                                `/ptm/events/${ev.id}/slots`,
                              ),
                            );
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to load PTM slots',
                            );
                          }
                        }}
                      >
                        {ev.title} ({ev.date})
                      </Button>
                    ))}
                  </div>
                  {ptmSlots.slice(0, 8).map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between rounded border px-2.5 py-1.5"
                    >
                      <span>
                        <strong>{slot.teacherName}</strong> · {slot.startTime}–
                        {slot.endTime}
                      </span>
                      {slot.status === 'OPEN' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            if (!activeChildId) return;
                            try {
                              await apiFetch(`/ptm/slots/${slot.id}/book`, {
                                method: 'POST',
                                body: JSON.stringify({
                                  studentId: activeChildId,
                                }),
                              });
                              setNotice(
                                `Booked PTM slot ${slot.startTime}–${slot.endTime} with ${slot.teacherName}.`,
                              );
                              setPtmSlots(
                                await apiFetch<PtmSlotDto[]>(
                                  `/ptm/events/${selectedPtmId}/slots`,
                                ),
                              );
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : 'Booking failed',
                              );
                            }
                          }}
                        >
                          Book
                        </Button>
                      ) : (
                        <Badge variant="secondary">{slot.status}</Badge>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Messages with Teachers ({threads.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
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
                                : 'Unable to load thread',
                            );
                          }
                        }}
                      >
                        {th.teacherName}: {th.subject}
                      </Button>
                    ))}
                  </div>
                  {activeThreadId && (
                    <div className="space-y-1.5 rounded border p-2.5">
                      {threadMessages.map((m) => (
                        <p key={m.id}>
                          <strong>{m.senderName}:</strong> {m.body}
                        </p>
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
                                : 'Reply failed',
                            );
                          }
                        }}
                      >
                        <Input
                          placeholder="Reply to teacher..."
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
                  <CardTitle>Private Documents ({documents.length})</CardTitle>
                  <CardDescription>
                    Protected by 5-minute HMAC signed download URLs.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {documents.length === 0 ? (
                    <p className="text-muted-foreground">
                      No documents uploaded for this student yet.
                    </p>
                  ) : (
                    documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between rounded-md border p-2"
                      >
                        <div>
                          <p className="font-medium">{doc.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {doc.category} · {(doc.sizeBytes / 1024).toFixed(1)}{' '}
                            KB
                          </p>
                        </div>
                        <a
                          href={doc.signedDownloadUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Button size="sm" variant="outline">
                            Open
                          </Button>
                        </a>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
