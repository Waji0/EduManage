'use client';

import { useEffect, useState } from 'react';
import type { StudentDocumentDto, StudentRecordDto } from '@edumanage/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';

export default function ParentDashboardPage() {
  const { user } = useAuth();
  const childrenList = user?.children ?? [];
  const [selectedChildId, setSelectedChildId] = useState<string | null>(
    childrenList[0]?.id ?? null,
  );
  const [student, setStudent] = useState<StudentRecordDto | null>(null);
  const [documents, setDocuments] = useState<StudentDocumentDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  const activeChildId = selectedChildId ?? childrenList[0]?.id ?? null;

  useEffect(() => {
    if (!activeChildId) return;
    let active = true;
    Promise.all([
      apiFetch<StudentRecordDto>(`/sis/students/${activeChildId}`),
      apiFetch<StudentDocumentDto[]>(`/sis/students/${activeChildId}/documents`),
    ])
      .then(([profile, docs]) => {
        if (!active) return;
        setStudent(profile);
        setDocuments(docs);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) {
          setStudent(null);
          setDocuments([]);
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
          Switch between your verified children to view enrollment, medical
          flags, and private signed-URL documents.
        </p>
      </div>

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
