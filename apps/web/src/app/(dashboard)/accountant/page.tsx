'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  formatPkrFromPaisa,
  type ClassSectionDto,
  type DuesAgingReportDto,
  type FeeInvoiceDto,
  type FeePaymentDto,
  type FeeStructureDto,
  type StudentConcessionDto,
  type StudentRecordDto,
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
import { apiDownloadBlob, apiFetch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';

export default function AccountantDashboardPage() {
  const { user } = useAuth();
  const [students, setStudents] = useState<StudentRecordDto[]>([]);
  const [classes, setClasses] = useState<ClassSectionDto[]>([]);
  const [structures, setStructures] = useState<FeeStructureDto[]>([]);
  const [concessions, setConcessions] = useState<StudentConcessionDto[]>([]);
  const [invoices, setInvoices] = useState<FeeInvoiceDto[]>([]);
  const [payments, setPayments] = useState<FeePaymentDto[]>([]);
  const [aging, setAging] = useState<DuesAgingReportDto | null>(null);

  // Batch invoice generator state
  const [genStructureId, setGenStructureId] = useState('');
  const [genClassId, setGenClassId] = useState('');
  const [genPeriod, setGenPeriod] = useState('2027-01');
  const [genDueDate, setGenDueDate] = useState('2027-01-15');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [stu, cls, str, con, inv, pay, ag] = await Promise.all([
        apiFetch<StudentRecordDto[]>('/sis/students'),
        apiFetch<ClassSectionDto[]>('/school-setup/classes'),
        apiFetch<FeeStructureDto[]>('/fees/structures'),
        apiFetch<StudentConcessionDto[]>('/fees/concessions'),
        apiFetch<FeeInvoiceDto[]>('/fees/invoices'),
        apiFetch<FeePaymentDto[]>('/fees/payments'),
        apiFetch<DuesAgingReportDto>('/fees/reports/dues-aging'),
      ]);
      setStudents(stu);
      setClasses(cls);
      setStructures(str);
      setConcessions(con);
      setInvoices(inv);
      setPayments(pay);
      setAging(ag);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load finance data',
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<StudentRecordDto[]>('/sis/students'),
      apiFetch<ClassSectionDto[]>('/school-setup/classes'),
      apiFetch<FeeStructureDto[]>('/fees/structures'),
      apiFetch<StudentConcessionDto[]>('/fees/concessions'),
      apiFetch<FeeInvoiceDto[]>('/fees/invoices'),
      apiFetch<FeePaymentDto[]>('/fees/payments'),
      apiFetch<DuesAgingReportDto>('/fees/reports/dues-aging'),
    ])
      .then(([stu, cls, str, con, inv, pay, ag]) => {
        if (!active) return;
        setStudents(stu);
        setClasses(cls);
        setStructures(str);
        setConcessions(con);
        setInvoices(inv);
        setPayments(pay);
        setAging(ag);
        const approvedStr = str.find((s) => s.approvalStatus === 'APPROVED');
        if (approvedStr) setGenStructureId((prev) => prev || approvedStr.id);
        if (cls[0]) setGenClassId((prev) => prev || cls[0].id);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load finance data',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleGenerateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genStructureId || !genClassId) return;
    setBusyId('gen');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ createdCount: number }>(
        '/fees/invoices/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            feeStructureId: genStructureId,
            classSectionId: genClassId,
            billingPeriod: genPeriod,
            dueDate: genDueDate,
          }),
        },
      );
      setNotice(`Generated ${res.createdCount} new PKR invoice(s) for ${genPeriod}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invoice generation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordCashReceipt = async (inv: FeeInvoiceDto) => {
    setBusyId(inv.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/fees/payments/offline', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: inv.id,
          amountPaisa: inv.balancePaisa,
          method: 'CASH',
          referenceNo: `CASH-${inv.invoiceNumber}`,
        }),
      });
      setNotice(`Recorded Cash receipt for ${inv.invoiceNumber}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record receipt');
    } finally {
      setBusyId(null);
    }
  };

  const handleReversePayment = async (paymentId: string) => {
    setBusyId(paymentId);
    setError(null);
    try {
      await apiFetch(`/fees/payments/${paymentId}/reverse`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Cheque bounced / office adjustment reversal',
        }),
      });
      setNotice('Payment reversed via immutable ledger entry.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reversal failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReminders = async () => {
    setBusyId('reminders');
    setError(null);
    try {
      const res = await apiFetch<{
        overdueInvoiceCount: number;
        queuedNotifications: number;
      }>('/fees/reminders/send', { method: 'POST' });
      setNotice(
        `Queued ${res.queuedNotifications} BullMQ reminder(s) across ${res.overdueInvoiceCount} overdue invoice(s).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue reminders');
    } finally {
      setBusyId(null);
    }
  };

  const handleExport = async (path: string, filename: string) => {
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Accountant Finance Console (MFA Protected)
          </h1>
          <p className="text-sm text-muted-foreground">
            {user?.fullName} · Outstanding:{' '}
            <strong>
              {formatPkrFromPaisa(aging?.totalOutstandingPaisa ?? 0)}
            </strong>{' '}
            ({aging?.totalOverdueInvoices ?? 0} overdue)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busyId !== null}
            onClick={() =>
              void handleExport(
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
              void handleExport(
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
              void handleExport(
                '/reports/export/students.xlsx',
                'EduManage-Billing-Roster.xlsx',
              )
            }
          >
            Billing Roster .xlsx
          </Button>
          <Button size="sm" variant="outline" onClick={() => void loadAll()}>
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border bg-muted p-3 text-sm">{notice}</div>
      )}

      <Tabs defaultValue="invoices" className="w-full">
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="invoices">Invoices &amp; Receipts</TabsTrigger>
          <TabsTrigger value="aging">Dues Aging &amp; Reminders</TabsTrigger>
          <TabsTrigger value="structures">Structures &amp; Concessions</TabsTrigger>
          <TabsTrigger value="billing">Billing Directory</TabsTrigger>
        </TabsList>

        <TabsContent value="invoices" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Generate Batch Invoices</CardTitle>
              <CardDescription>
                Uses an Admin-approved fee structure to issue itemized PKR
                invoices for all enrolled students in a class section.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleGenerateBatch}
                className="grid gap-3 sm:grid-cols-5"
              >
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={genStructureId}
                  onChange={(e) => setGenStructureId(e.target.value)}
                  required
                >
                  {structures
                    .filter((s) => s.approvalStatus === 'APPROVED')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({formatPkrFromPaisa(s.totalAmountPaisa)})
                      </option>
                    ))}
                </select>
                <select
                  className="rounded-md border bg-background px-3 py-2 text-sm"
                  value={genClassId}
                  onChange={(e) => setGenClassId(e.target.value)}
                  required
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.gradeName} - {c.sectionName}
                    </option>
                  ))}
                </select>
                <Input
                  value={genPeriod}
                  onChange={(e) => setGenPeriod(e.target.value)}
                  placeholder="2027-01"
                  required
                />
                <Input
                  type="date"
                  value={genDueDate}
                  onChange={(e) => setGenDueDate(e.target.value)}
                  required
                />
                <Button type="submit" disabled={busyId === 'gen'}>
                  Generate
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Fee Invoices ({invoices.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice #</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Period / Due</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="font-mono text-xs">
                        {inv.invoiceNumber}
                      </TableCell>
                      <TableCell className="font-medium">
                        {inv.studentName} ({inv.admissionNo})
                      </TableCell>
                      <TableCell className="text-xs">
                        {inv.billingPeriod} · Due {inv.dueDate}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatPkrFromPaisa(inv.totalPaisa)}
                      </TableCell>
                      <TableCell className="text-right font-medium text-xs">
                        {formatPkrFromPaisa(inv.balancePaisa)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            inv.status === 'PAID'
                              ? 'default'
                              : inv.status === 'PARTIAL'
                                ? 'secondary'
                                : 'destructive'
                          }
                        >
                          {inv.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {inv.balancePaisa > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === inv.id}
                            onClick={() => void handleRecordCashReceipt(inv)}
                          >
                            Mark Cash Paid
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
              <CardTitle>Payment Receipts ({payments.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt #</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">
                        {p.receiptNumber ?? 'PENDING'}
                      </TableCell>
                      <TableCell>
                        {p.method} ({p.gatewayProvider})
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium">
                        {formatPkrFromPaisa(p.amountPaisa)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.status === 'SUCCEEDED'
                              ? 'default'
                              : p.status === 'REVERSED'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="space-x-2 text-right">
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
                                  : 'Receipt PDF failed',
                              );
                            }
                          }}
                        >
                          PDF
                        </Button>
                        {p.status === 'SUCCEEDED' && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busyId === p.id}
                            onClick={() => void handleReversePayment(p.id)}
                          >
                            Reverse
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

        <TabsContent value="aging" className="space-y-4 pt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Dues Aging Report (As of {aging?.asOfDate})</CardTitle>
                <CardDescription>
                  Total Outstanding:{' '}
                  {formatPkrFromPaisa(aging?.totalOutstandingPaisa ?? 0)}
                </CardDescription>
              </div>
              <Button
                disabled={busyId === 'reminders'}
                onClick={() => void handleSendReminders()}
              >
                Send BullMQ Overdue Reminders
              </Button>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-4">
              {(aging?.buckets ?? []).map((b) => (
                <div key={b.bucket} className="rounded-lg border p-4">
                  <p className="text-xs text-muted-foreground">{b.label}</p>
                  <p className="mt-1 text-lg font-bold">
                    {formatPkrFromPaisa(b.totalBalancePaisa)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {b.invoiceCount} invoice(s)
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="structures" className="space-y-6 pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Fee Structures ({structures.length})</CardTitle>
              <CardDescription>
                Accountant drafts → Admin approves before invoicing.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Grade</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Governance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {structures.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.name}</TableCell>
                      <TableCell>{s.gradeName}</TableCell>
                      <TableCell>{formatPkrFromPaisa(s.totalAmountPaisa)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            s.approvalStatus === 'APPROVED'
                              ? 'default'
                              : 'secondary'
                          }
                        >
                          {s.approvalStatus}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Student Concessions ({concessions.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {concessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No concessions drafted yet.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Status</TableHead>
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
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="billing" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Student Billing Directory ({students.length})</CardTitle>
              <CardDescription>
                Medical flags and pickup details are stripped server-side for
                Accountant accounts.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Adm No</TableHead>
                    <TableHead>Student Name</TableHead>
                    <TableHead>Class / Section</TableHead>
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
                          ? `${st.currentEnrollment.gradeName} - ${st.currentEnrollment.sectionName}`
                          : 'Unassigned'}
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
        </TabsContent>
      </Tabs>
    </div>
  );
}
