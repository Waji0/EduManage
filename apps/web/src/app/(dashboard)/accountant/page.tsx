'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/lib/auth-context';

export default function AccountantDashboardPage() {
  const { user } = useAuth();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Accountant Workspace (MFA Protected)</CardTitle>
        <CardDescription>
          Signed in as {user?.fullName} ({user?.email}) · TOTP MFA Active
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Itemized fee structures, Stripe reconciliation, offline receipts, and
        dues aging will be enabled in Phase 6.
      </CardContent>
    </Card>
  );
}
