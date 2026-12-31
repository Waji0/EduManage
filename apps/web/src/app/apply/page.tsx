'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { PublicSchoolInfoDto } from '@edumanage/shared';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

export default function PublicAdmissionEnquiryPage() {
  const [schoolCode, setSchoolCode] = useState('EDUMANAGE-PK');
  const [school, setSchool] = useState<PublicSchoolInfoDto | null>(null);
  const [applicantName, setApplicantName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('+92300');
  const [targetClassSectionId, setTargetClassSectionId] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleLoadSchool = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/public/schools/${encodeURIComponent(schoolCode.trim())}`,
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          message?: string;
        };
        throw new Error(body.message ?? 'School not found');
      }
      const data = (await res.json()) as PublicSchoolInfoDto;
      setSchool(data);
      if (data.classSections[0]) {
        setTargetClassSectionId(data.classSections[0].id);
      }
    } catch (err) {
      setSchool(null);
      setError(err instanceof Error ? err.message : 'Unable to load school');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/public/enquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolCode: schoolCode.trim(),
          applicantName,
          guardianName,
          guardianPhone,
          targetClassSectionId: targetClassSectionId || null,
          previousSchool: previousSchool || null,
          notes: notes || null,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          message?: string | string[];
        };
        throw new Error(
          Array.isArray(body.message)
            ? body.message.join(', ')
            : (body.message ?? 'Enquiry submission failed'),
        );
      }
      const created = (await res.json()) as { id: string; schoolName: string };
      setSubmittedRef(
        `Enquiry submitted to ${created.schoolName}! Reference ID: ${created.id.slice(0, 8).toUpperCase()}`,
      );
      setApplicantName('');
      setGuardianName('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Online Admission Enquiry
          </h1>
          <p className="text-sm text-muted-foreground">
            Submit an admission enquiry directly to the school office.
          </p>
        </div>
        <Link href="/login">
          <Button variant="outline" size="sm">
            Back to Login
          </Button>
        </Link>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {submittedRef && (
        <div className="rounded-md border bg-muted p-4 text-sm font-medium">
          {submittedRef}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>1. Select School</CardTitle>
          <CardDescription>
            Enter the school code provided by the admissions office (demo:{' '}
            <code>EDUMANAGE-PK</code>).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Input
            value={schoolCode}
            onChange={(e) => setSchoolCode(e.target.value)}
            placeholder="EDUMANAGE-PK"
          />
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={() => void handleLoadSchool()}
          >
            Lookup School
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            2. Applicant &amp; Guardian Details
            {school ? ` — ${school.name}` : ''}
          </CardTitle>
          <CardDescription>
            {school?.motto ?? 'Fill out the details below to enter the admissions pipeline.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="app-name">Student Full Name</Label>
                <Input
                  id="app-name"
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="guard-name">Guardian Full Name</Label>
                <Input
                  id="guard-name"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="guard-phone">Guardian Phone (+92)</Label>
                <Input
                  id="guard-phone"
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="+923001234567"
                  required
                />
              </div>
              {school && school.classSections.length > 0 && (
                <div className="space-y-1">
                  <Label htmlFor="target-class">Preferred Class</Label>
                  <select
                    id="target-class"
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    value={targetClassSectionId}
                    onChange={(e) => setTargetClassSectionId(e.target.value)}
                  >
                    {school.classSections.map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        {cs.gradeName} - {cs.sectionName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="prev-school">Previous School (Optional)</Label>
              <Input
                id="prev-school"
                value={previousSchool}
                onChange={(e) => setPreviousSchool(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="notes">Additional Notes (Optional)</Label>
              <Textarea
                id="notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              Submit Admission Enquiry
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
