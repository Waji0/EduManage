import type { Role } from '@edumanage/shared';

export interface AuthenticatedUser {
  userId: string;
  schoolId: string;
  role: Role;
  mfaVerified: boolean;
  email: string | null;
  phone: string | null;
}

export interface JwtAccessPayload {
  sub: string;
  schoolId: string;
  role: Role;
  mfaVerified: boolean;
  email: string | null;
  phone: string | null;
  type: 'access';
}

export interface JwtMfaChallengePayload {
  sub: string;
  schoolId: string;
  role: Role;
  type: 'mfa_challenge';
}
