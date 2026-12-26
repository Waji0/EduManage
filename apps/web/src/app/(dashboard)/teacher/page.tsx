'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/lib/auth-context';

export default function TeacherDashboardPage() {
  const { user } = useAuth();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Teacher Workspace</CardTitle>
        <CardDescription>
          Signed in as {user?.fullName} ({user?.email})
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Assigned classes, daily attendance marking, homework diary, and subject
        gradebook will be enabled in Phases 2–5.
      </CardContent>
    </Card>
  );
}
