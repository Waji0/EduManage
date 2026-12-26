'use client';

import { useEffect, useState } from 'react';
import type { StudentRecordDto, TeacherAssignmentDto } from '@edumanage/shared';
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

export default function TeacherDashboardPage() {
  const { user } = useAuth();
  const [assignments, setAssignments] = useState<TeacherAssignmentDto[]>([]);
  const [students, setStudents] = useState<StudentRecordDto[]>([]);
  const [error, setError] = useState<string | null>(null);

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
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load roster');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Teacher Workspace</h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {user?.fullName} ({user?.email}) — scoped strictly to
          your assigned classes.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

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
                  <TableCell className="font-medium">{st.fullName}</TableCell>
                  <TableCell>
                    {st.currentEnrollment
                      ? `${st.currentEnrollment.gradeName} - ${st.currentEnrollment.sectionName}`
                      : '—'}
                  </TableCell>
                  <TableCell>
                    {st.medicalFlags ? (
                      <Badge variant="destructive">{st.medicalFlags}</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">None</span>
                    )}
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
