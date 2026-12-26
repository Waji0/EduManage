'use client';

import { useEffect, useState } from 'react';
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

interface StudentSummary {
  id: string;
  admissionNo: string;
  fullName: string;
  status: string;
  createdAt: string;
}

export default function ParentDashboardPage() {
  const { user } = useAuth();
  const childrenList = user?.children ?? [];
  const [selectedChildId, setSelectedChildId] = useState<string | null>(
    childrenList[0]?.id ?? null,
  );
  const [summary, setSummary] = useState<StudentSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeChildId = selectedChildId ?? childrenList[0]?.id ?? null;

  useEffect(() => {
    if (!activeChildId) return;
    let active = true;
    apiFetch<StudentSummary>(`/students/${activeChildId}/summary`)
      .then((data) => {
        if (active) {
          setSummary(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setSummary(null);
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
          Switch between your verified children below. Attendance, homework,
          report cards, and fees will appear here in upcoming phases.
        </p>
      </div>

      {(user?.pendingGuardianshipsCount ?? 0) > 0 && (
        <div className="rounded-md border bg-muted p-3 text-sm">
          You have{' '}
          <strong>{user?.pendingGuardianshipsCount}</strong> child link(s)
          awaiting Admin verification. Data becomes visible once verified by the
          school office.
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

          {summary && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>{summary.fullName}</CardTitle>
                  <CardDescription>
                    Admission No: {summary.admissionNo}
                  </CardDescription>
                </div>
                <Badge>{summary.status}</Badge>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Verified via relationship-scoped anti-IDOR guard (
                <code>GET /api/students/{summary.id}/summary</code>).
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
