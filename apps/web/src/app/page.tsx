'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { HealthResponseSchema, type HealthResponse } from '@edumanage/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/health`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`API returned HTTP ${response.status}`);
  }
  const raw: unknown = await response.json();
  return HealthResponseSchema.parse(raw);
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const handleRecheck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const parsed = await fetchHealth();
      setHealth(parsed);
    } catch (err) {
      setHealth(null);
      setError(err instanceof Error ? err.message : 'Unable to reach API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((parsed) => {
        if (active) {
          setHealth(parsed);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setHealth(null);
          setError(err instanceof Error ? err.message : 'Unable to reach API');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-background px-4 py-12 text-foreground">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge variant="secondary">Phase 1 — Auth & RBAC</Badge>
              <Badge variant="outline">Pakistan (PKR / Asia/Karachi)</Badge>
            </div>
            <h1 className="text-3xl font-bold tracking-tight">EduManage SMS</h1>
            <p className="text-muted-foreground">
              Multi-tenant K-12 School Management System — live infrastructure
              health check.
            </p>
          </div>
          <Link href="/login">
            <Button>Sign In</Button>
          </Link>
        </header>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>System Health</CardTitle>
              <CardDescription>
                Live probe against <code>{API_BASE_URL}/health</code>
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleRecheck()}
              disabled={loading}
            >
              {loading ? 'Checking...' : 'Re-check'}
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {error ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                Connection error: {error}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <StatusTile
                  label="NestJS 12 API"
                  ok={health !== null}
                  loading={loading}
                />
                <StatusTile
                  label="PostgreSQL 18"
                  ok={health?.db ?? false}
                  loading={loading}
                />
                <StatusTile
                  label="Redis 8"
                  ok={health?.redis ?? false}
                  loading={loading}
                />
              </div>
            )}

            {health && (
              <p className="text-xs text-muted-foreground">
                Overall status:{' '}
                <strong className="uppercase">{health.status}</strong> · Last
                checked: {new Date(health.timestamp).toLocaleString()}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

function StatusTile({
  label,
  ok,
  loading,
}: {
  label: string;
  ok: boolean;
  loading: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border p-3">
      <span className="text-sm font-medium">{label}</span>
      <Badge variant={loading ? 'secondary' : ok ? 'default' : 'destructive'}>
        {loading ? '...' : ok ? 'Healthy' : 'Down'}
      </Badge>
    </div>
  );
}
