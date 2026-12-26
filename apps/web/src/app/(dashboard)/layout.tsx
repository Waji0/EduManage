'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { getRoleHomePath, useAuth } from '@/lib/auth-context';

export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
      return;
    }
    if (!loading && user) {
      const expectedPrefix = getRoleHomePath(user.role);
      if (!pathname.startsWith(expectedPrefix)) {
        router.replace(expectedPrefix);
      }
    }
  }, [loading, user, pathname, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading your EduManage session...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight">EduManage</span>
            <Badge variant="outline">{user.schoolName}</Badge>
            <Badge variant="secondary">{user.role}</Badge>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {user.fullName}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
            >
              Sign Out
            </Button>
          </div>
        </div>
      </header>
      <Separator />
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
