'use client';

import { useEffect, useState } from 'react';
import type { StudentRecordDto } from '@edumanage/shared';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';

export default function AccountantDashboardPage() {
  const { user } = useAuth();
  const [students, setStudents] = useState<StudentRecordDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<StudentRecordDto[]>('/sis/students')
      .then((list) => {
        if (active) setStudents(list);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load billing roster');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Accountant Workspace (MFA Protected)
        </h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {user?.fullName} ({user?.email}) · Billing-only field
          allowlist active (medical flags &amp; pickup records are stripped
          server-side).
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Student Billing Directory ({students.length})</CardTitle>
          <CardDescription>
            Ready for Phase 6 itemized fee structures, Stripe checkout, and
            receipts.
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
                  <TableCell className="font-medium">{st.fullName}</TableCell>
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
    </div>
  );
}
