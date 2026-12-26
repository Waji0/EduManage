import { z } from 'zod';

/**
 * Core user roles in EduManage v1.
 * Note: Student login is intentionally omitted in v1 — Parent is the primary mobile consumer.
 */
export const RoleSchema = z.enum(['ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT']);
export type Role = z.infer<typeof RoleSchema>;

export const GuardianshipStatusSchema = z.enum(['PENDING', 'VERIFIED', 'REVOKED']);
export type GuardianshipStatus = z.infer<typeof GuardianshipStatusSchema>;

/**
 * Default regional constants for Pakistan-first deployment
 */
export const DEFAULT_TIMEZONE = 'Asia/Karachi';
export const DEFAULT_CURRENCY = 'PKR';
export const PAKISTAN_PHONE_REGEX = /^\+92[0-9]{10}$/;

/**
 * Standard health check payload returned by GET /api/health
 */
export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  db: z.boolean(),
  redis: z.boolean(),
  timestamp: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/**
 * Auth request schemas
 */
export const StaffLoginSchema = z.object({
  schoolCode: z.string().trim().min(2).max(32),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});
export type StaffLoginInput = z.infer<typeof StaffLoginSchema>;

export const MfaSetupSchema = z.object({
  mfaChallengeToken: z.string().min(10),
});
export type MfaSetupInput = z.infer<typeof MfaSetupSchema>;

export const MfaVerifySchema = z.object({
  mfaChallengeToken: z.string().min(10),
  code: z.string().trim().regex(/^[0-9]{6}$/, 'TOTP code must be 6 digits'),
});
export type MfaVerifyInput = z.infer<typeof MfaVerifySchema>;

export const ParentOtpRequestSchema = z.object({
  schoolCode: z.string().trim().min(2).max(32),
  phone: z
    .string()
    .trim()
    .regex(PAKISTAN_PHONE_REGEX, 'Phone must be in +92XXXXXXXXXX format'),
});
export type ParentOtpRequestInput = z.infer<typeof ParentOtpRequestSchema>;

export const ParentOtpVerifySchema = z.object({
  schoolCode: z.string().trim().min(2).max(32),
  phone: z
    .string()
    .trim()
    .regex(PAKISTAN_PHONE_REGEX, 'Phone must be in +92XXXXXXXXXX format'),
  code: z.string().trim().regex(/^[0-9]{6}$/, 'OTP code must be 6 digits'),
  acceptConsent: z.boolean().optional(),
});
export type ParentOtpVerifyInput = z.infer<typeof ParentOtpVerifySchema>;

/**
 * Guardianship & Parent Recovery schemas
 */
export const CreateGuardianshipSchema = z.object({
  parentUserId: z.string().uuid().optional(),
  studentId: z.string().uuid(),
  relation: z.enum(['FATHER', 'MOTHER', 'GUARDIAN']).default('GUARDIAN'),
});
export type CreateGuardianshipInput = z.infer<typeof CreateGuardianshipSchema>;

export const RecoverParentPhoneSchema = z.object({
  newPhone: z
    .string()
    .trim()
    .regex(PAKISTAN_PHONE_REGEX, 'Phone must be in +92XXXXXXXXXX format'),
  reason: z.string().trim().min(5).max(300),
});
export type RecoverParentPhoneInput = z.infer<typeof RecoverParentPhoneSchema>;

/**
 * Shared response DTOs
 */
export interface AuthChildSummary {
  id: string;
  admissionNo: string;
  fullName: string;
  status: string;
  relation: string;
}

export interface AuthUser {
  id: string;
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  role: Role;
  fullName: string;
  email: string | null;
  phone: string | null;
  totpEnabled: boolean;
  consentAcceptedAt: string | null;
  children?: AuthChildSummary[];
  pendingGuardianshipsCount?: number;
}

export interface AuthTokenResponse {
  accessToken: string;
  user: AuthUser;
}

export interface StaffLoginResponse {
  mfaRequired?: boolean;
  mfaSetupRequired?: boolean;
  mfaChallengeToken?: string;
  accessToken?: string;
  user?: AuthUser;
}

export interface MfaSetupResponse {
  secret: string;
  otpauthUri: string;
  qrCodeDataUrl: string;
}

export interface GuardianshipRecord {
  id: string;
  schoolId: string;
  parentUserId: string;
  studentId: string;
  relation: string;
  status: GuardianshipStatus;
  verifiedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  parent: {
    id: string;
    fullName: string;
    phone: string | null;
  };
  student: {
    id: string;
    admissionNo: string;
    fullName: string;
    status: string;
  };
}

export interface AuditLogEntry {
  id: string;
  schoolId: string;
  actorUserId: string | null;
  actorRole: Role | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ipAddress: string | null;
  createdAt: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}
