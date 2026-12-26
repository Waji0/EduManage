'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AuditLogEntry, GuardianshipRecord } from '@edumanage/shared';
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
import { apiFetch } from '@/lib/api-client';

export default function AdminDashboardPage() {
  const [guardianships, setGuardianships] = useState<GuardianshipRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Parent phone recovery modal state
  const [recoveryParent, setRecoveryParent] = useState<{
    id: string;
    fullName: string;
    phone: string | null;
  } | null>(null);
  const [newPhone, setNewPhone] = useState('+92');
  const [reason, setReason] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [gList, aList] = await Promise.all([
        apiFetch<GuardianshipRecord[]>('/guardianships'),
        apiFetch<AuditLogEntry[]>('/audit-logs?limit=25'),
      ]);
      setGuardianships(gList);
      setAuditLogs(aList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<GuardianshipRecord[]>('/guardianships'),
      apiFetch<AuditLogEntry[]>('/audit-logs?limit=25'),
    ])
      .then(([gList, aList]) => {
        if (active) {
          setGuardianships(gList);
          setAuditLogs(aList);
        }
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

  const handleAction = async (id: string, action: 'verify' | 'revoke') => {
    setBusyId(id);
    try {
      await apiFetch(`/guardianships/${id}/${action}`, { method: 'PATCH' });
      await loadData();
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
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phone recovery failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Console</h1>
          <p className="text-sm text-muted-foreground">
            Manage parent guardianship verifications, phone recovery, and
            immutable security audit logs.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void loadData()}>
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Guardianship Verification Queue</CardTitle>
          <CardDescription>
            Parents can only view a child&apos;s data after an Admin marks the
            guardianship as VERIFIED.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Parent</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Student</TableHead>
                <TableHead>Relation</TableHead>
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
                  <TableCell>{g.relation}</TableCell>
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
                        onClick={() => void handleAction(g.id, 'verify')}
                      >
                        Verify
                      </Button>
                    )}
                    {g.status !== 'REVOKED' && (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busyId === g.id}
                        onClick={() => void handleAction(g.id, 'revoke')}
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

      <Card>
        <CardHeader>
          <CardTitle>Immutable Audit Log (Latest 25)</CardTitle>
          <CardDescription>
            Append-only security trail for logins, MFA, IDOR blocks, and
            guardianship changes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>IP</TableHead>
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
                    {log.entityId ? ` (${log.entityId.slice(0, 8)}...)` : ''}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {log.ipAddress ?? '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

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
              Update Phone & Revoke Old Sessions
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
