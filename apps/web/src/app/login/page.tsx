'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  AuthTokenResponse,
  MfaSetupResponse,
  StaffLoginResponse,
} from '@edumanage/shared';
import { Badge } from '@/components/ui/badge';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiFetch } from '@/lib/api-client';
import { getRoleHomePath, useAuth } from '@/lib/auth-context';

export default function LoginPage() {
  const router = useRouter();
  const { applySession } = useAuth();

  // Parent OTP state
  const [parentSchoolCode, setParentSchoolCode] = useState('DEMO-PK');
  const [phone, setPhone] = useState('+923001112222');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [acceptConsent, setAcceptConsent] = useState(true);

  // Staff + MFA state
  const [staffSchoolCode, setStaffSchoolCode] = useState('DEMO-PK');
  const [email, setEmail] = useState('admin@demo.edu.pk');
  const [password, setPassword] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaSetupData, setMfaSetupData] = useState<MfaSetupResponse | null>(null);
  const [totpCode, setTotpCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setInfo(null);
    try {
      const res = await apiFetch<{ message: string; expiresInSeconds: number }>(
        '/auth/parent/otp/request',
        {
          method: 'POST',
          skipAuthRefresh: true,
          body: JSON.stringify({ schoolCode: parentSchoolCode, phone }),
        },
      );
      setOtpSent(true);
      setInfo(`${res.message} (In dev mode, check the API terminal for the 6-digit OTP.)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const session = await apiFetch<AuthTokenResponse>(
        '/auth/parent/otp/verify',
        {
          method: 'POST',
          skipAuthRefresh: true,
          body: JSON.stringify({
            schoolCode: parentSchoolCode,
            phone,
            code: otpCode,
            acceptConsent,
          }),
        },
      );
      applySession(session);
      router.push(getRoleHomePath(session.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setInfo(null);
    try {
      const res = await apiFetch<StaffLoginResponse>('/auth/staff/login', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          schoolCode: staffSchoolCode,
          email,
          password,
        }),
      });

      if (res.accessToken && res.user) {
        applySession({ accessToken: res.accessToken, user: res.user });
        router.push(getRoleHomePath(res.user.role));
        return;
      }

      if (res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        if (res.mfaSetupRequired) {
          const setup = await apiFetch<MfaSetupResponse>('/auth/mfa/setup', {
            method: 'POST',
            skipAuthRefresh: true,
            body: JSON.stringify({ mfaChallengeToken: res.mfaChallengeToken }),
          });
          setMfaSetupData(setup);
          setInfo(
            'Scan this QR code in Google Authenticator / Authy, then enter the 6-digit code.',
          );
        } else {
          setMfaSetupData(null);
          setInfo('Enter the 6-digit TOTP code from your authenticator app.');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setSubmitting(true);
    setError(null);
    try {
      const session = await apiFetch<AuthTokenResponse>('/auth/mfa/verify', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          mfaChallengeToken,
          code: totpCode,
        }),
      });
      applySession(session);
      router.push(getRoleHomePath(session.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid TOTP code');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-between">
            <CardTitle className="text-2xl">EduManage Sign In</CardTitle>
            <Badge variant="secondary">Phase 1</Badge>
          </div>
          <CardDescription>
            Role-based access for Parents, Teachers, Accountants, and Admins
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-md border bg-muted p-3 text-sm text-foreground">
              {info}
            </div>
          )}

          <Tabs defaultValue="parent" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="parent">Parent (OTP)</TabsTrigger>
              <TabsTrigger value="staff">Staff / Admin</TabsTrigger>
            </TabsList>

            <TabsContent value="parent" className="space-y-4 pt-4">
              {!otpSent ? (
                <form onSubmit={handleRequestOtp} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="p-school">School Code</Label>
                    <Input
                      id="p-school"
                      value={parentSchoolCode}
                      onChange={(e) => setParentSchoolCode(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="p-phone">Mobile Number (+92)</Label>
                    <Input
                      id="p-phone"
                      placeholder="+923001112222"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="p-otp">Enter 6-Digit OTP</Label>
                    <Input
                      id="p-otp"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      required
                    />
                  </div>
                  <label className="flex items-start gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={acceptConsent}
                      onChange={(e) => setAcceptConsent(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm I am the authorized guardian and consent to
                      school record processing for my verified child(ren).
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                      }}
                    >
                      Back
                    </Button>
                    <Button type="submit" className="flex-1" disabled={submitting}>
                      {submitting ? 'Verifying...' : 'Verify & Sign In'}
                    </Button>
                  </div>
                </form>
              )}
            </TabsContent>

            <TabsContent value="staff" className="space-y-4 pt-4">
              {!mfaChallengeToken ? (
                <form onSubmit={handleStaffLogin} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="s-school">School Code</Label>
                    <Input
                      id="s-school"
                      value={staffSchoolCode}
                      onChange={(e) => setStaffSchoolCode(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="s-email">Email</Label>
                    <Input
                      id="s-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="s-pass">Password</Label>
                    <Input
                      id="s-pass"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? 'Signing in...' : 'Continue'}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyMfa} className="space-y-4">
                  {mfaSetupData && (
                    <div className="space-y-2 rounded-lg border p-3 text-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={mfaSetupData.qrCodeDataUrl}
                        alt="TOTP MFA QR Code"
                        className="mx-auto h-44 w-44"
                      />
                      <p className="text-xs text-muted-foreground">
                        Manual key:{' '}
                        <code className="select-all font-mono">
                          {mfaSetupData.secret}
                        </code>
                      </p>
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="s-totp">Authenticator 6-Digit Code</Label>
                    <Input
                      id="s-totp"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      required
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setMfaChallengeToken(null);
                        setMfaSetupData(null);
                        setTotpCode('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" className="flex-1" disabled={submitting}>
                      {submitting ? 'Verifying...' : 'Verify TOTP'}
                    </Button>
                  </div>
                </form>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </main>
  );
}
