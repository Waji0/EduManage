import { z } from 'zod';

/**
 * Core user roles in EduManage v1.
 * Note: Student login is intentionally omitted in v1 — Parent is the primary mobile consumer.
 */
export const RoleSchema = z.enum(['ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT']);
export type Role = z.infer<typeof RoleSchema>;

export const GuardianshipStatusSchema = z.enum(['PENDING', 'VERIFIED', 'REVOKED']);
export type GuardianshipStatus = z.infer<typeof GuardianshipStatusSchema>;

export const CalendarEventTypeSchema = z.enum([
  'HOLIDAY',
  'HALF_DAY',
  'EXAM_DAY',
  'EVENT',
]);
export type CalendarEventType = z.infer<typeof CalendarEventTypeSchema>;

export const AssignmentRoleSchema = z.enum(['CLASS_TEACHER', 'SUBJECT_TEACHER']);
export type AssignmentRole = z.infer<typeof AssignmentRoleSchema>;

export const StudentStatusSchema = z.enum([
  'ACTIVE',
  'TRANSFERRED',
  'WITHDRAWN',
  'GRADUATED',
  'SUSPENDED',
]);
export type StudentStatus = z.infer<typeof StudentStatusSchema>;

export const AdmissionStatusSchema = z.enum([
  'ENQUIRY',
  'APPLIED',
  'VERIFIED',
  'ENROLLED',
  'REJECTED',
]);
export type AdmissionStatus = z.infer<typeof AdmissionStatusSchema>;

export const EnrollmentStatusSchema = z.enum([
  'ENROLLED',
  'PROMOTED',
  'DETAINED',
  'TRANSFERRED_OUT',
  'WITHDRAWN',
]);
export type EnrollmentStatus = z.infer<typeof EnrollmentStatusSchema>;

export const AttendanceStatusSchema = z.enum([
  'PRESENT',
  'ABSENT',
  'LATE',
  'EXCUSED',
]);
export type AttendanceStatus = z.infer<typeof AttendanceStatusSchema>;

export const AttendanceModeSchema = z.enum(['DAILY', 'PERIOD']);
export type AttendanceMode = z.infer<typeof AttendanceModeSchema>;

export const NotificationChannelSchema = z.enum([
  'IN_APP',
  'EMAIL',
  'SMS',
  'WHATSAPP',
]);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const NotificationStatusSchema = z.enum(['QUEUED', 'SENT', 'FAILED']);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

export const DayOfWeekSchema = z.enum([
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
]);
export type DayOfWeek = z.infer<typeof DayOfWeekSchema>;

export const ExamWorkflowStatusSchema = z.enum([
  'DRAFT',
  'SUBMITTED',
  'APPROVED',
  'PUBLISHED',
]);
export type ExamWorkflowStatus = z.infer<typeof ExamWorkflowStatusSchema>;

export const MarkStatusSchema = z.enum(['PRESENT', 'ABSENT', 'EXEMPT']);
export type MarkStatus = z.infer<typeof MarkStatusSchema>;

export const ApprovalStatusSchema = z.enum(['DRAFT', 'APPROVED', 'REJECTED']);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const FeeFrequencySchema = z.enum([
  'MONTHLY',
  'QUARTERLY',
  'TERM',
  'ONE_TIME',
]);
export type FeeFrequency = z.infer<typeof FeeFrequencySchema>;

export const InvoiceStatusSchema = z.enum(['UNPAID', 'PARTIAL', 'PAID', 'VOID']);
export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;

export const PaymentMethodSchema = z.enum([
  'ONLINE_STRIPE',
  'CASH',
  'CHEQUE',
  'BANK_TRANSFER',
]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const PaymentStatusSchema = z.enum([
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'REVERSED',
]);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const LedgerEntryTypeSchema = z.enum([
  'INVOICE_CHARGE',
  'PAYMENT_CREDIT',
  'CONCESSION_CREDIT',
  'CREDIT_NOTE',
  'PAYMENT_REVERSAL',
  'LATE_FINE',
]);
export type LedgerEntryType = z.infer<typeof LedgerEntryTypeSchema>;

export const NoticePrioritySchema = z.enum(['NORMAL', 'HIGH', 'EMERGENCY']);
export type NoticePriority = z.infer<typeof NoticePrioritySchema>;

export const NoticeAudienceSchema = z.enum([
  'ALL',
  'PARENTS',
  'TEACHERS',
  'ACCOUNTANTS',
  'CLASS_SECTION',
]);
export type NoticeAudience = z.infer<typeof NoticeAudienceSchema>;

export function formatPkrFromPaisa(amountPaisa: number): string {
  const rupees = amountPaisa / 100;
  return `PKR ${rupees.toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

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
 * Phase 1: Auth & Guardianship request schemas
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
 * Phase 2: School Setup & Calendar schemas
 */
export const CreateAcademicYearSchema = z.object({
  name: z.string().trim().min(4).max(32),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  isCurrent: z.boolean().optional().default(false),
});
export type CreateAcademicYearInput = z.infer<typeof CreateAcademicYearSchema>;

export const CreateCalendarEventSchema = z.object({
  academicYearId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  title: z.string().trim().min(2).max(120),
  type: CalendarEventTypeSchema.default('HOLIDAY'),
  isNonWorkingDay: z.boolean().optional().default(true),
});
export type CreateCalendarEventInput = z.infer<typeof CreateCalendarEventSchema>;

export const CreateClassSectionSchema = z.object({
  academicYearId: z.string().uuid(),
  gradeName: z.string().trim().min(1).max(40),
  sectionName: z.string().trim().min(1).max(20),
  capacity: z.coerce.number().int().min(1).max(200).default(35),
  roomNumber: z.string().trim().max(30).optional(),
});
export type CreateClassSectionInput = z.infer<typeof CreateClassSectionSchema>;

export const CreateSubjectSchema = z.object({
  code: z.string().trim().min(2).max(16).toUpperCase(),
  name: z.string().trim().min(2).max(80),
  isElective: z.boolean().optional().default(false),
  isCoScholastic: z.boolean().optional().default(false),
});
export type CreateSubjectInput = z.infer<typeof CreateSubjectSchema>;

export const CreateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  role: z.enum(['ADMIN', 'TEACHER', 'ACCOUNTANT']).default('TEACHER'),
  employeeCode: z.string().trim().min(2).max(32),
  designation: z.string().trim().min(2).max(80),
  qualification: z.string().trim().max(120).optional(),
  phone: z
    .string()
    .trim()
    .regex(PAKISTAN_PHONE_REGEX, 'Phone must be in +92XXXXXXXXXX format')
    .optional(),
});
export type CreateStaffInput = z.infer<typeof CreateStaffSchema>;

export const CreateTeacherAssignmentSchema = z.object({
  academicYearId: z.string().uuid(),
  teacherUserId: z.string().uuid(),
  classSectionId: z.string().uuid(),
  assignmentRole: AssignmentRoleSchema,
  subjectId: z.string().uuid().optional().nullable(),
});
export type CreateTeacherAssignmentInput = z.infer<
  typeof CreateTeacherAssignmentSchema
>;

/**
 * Phase 2: SIS, Admissions, Student Profile & CSV Import schemas
 */
export const EmergencyContactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  relation: z.string().trim().min(2).max(40),
  phone: z.string().trim().min(7).max(20),
});
export type EmergencyContact = z.infer<typeof EmergencyContactSchema>;

export const AuthorizedPickupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  relation: z.string().trim().min(2).max(40),
  phone: z.string().trim().min(7).max(20),
  cnicLast4: z.string().trim().max(4).optional(),
});
export type AuthorizedPickup = z.infer<typeof AuthorizedPickupSchema>;

export const CreateAdmissionSchema = z.object({
  academicYearId: z.string().uuid(),
  targetClassSectionId: z.string().uuid().optional().nullable(),
  applicantName: z.string().trim().min(2).max(100),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional().nullable(),
  guardianName: z.string().trim().min(2).max(100),
  guardianPhone: z
    .string()
    .trim()
    .regex(PAKISTAN_PHONE_REGEX, 'Phone must be in +92XXXXXXXXXX format'),
  guardianRelation: z.enum(['FATHER', 'MOTHER', 'GUARDIAN']).default('FATHER'),
  previousSchool: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});
export type CreateAdmissionInput = z.infer<typeof CreateAdmissionSchema>;

export const UpdateAdmissionStatusSchema = z.object({
  status: AdmissionStatusSchema,
  notes: z.string().trim().max(500).optional(),
});
export type UpdateAdmissionStatusInput = z.infer<
  typeof UpdateAdmissionStatusSchema
>;

export const EnrollAdmissionSchema = z.object({
  classSectionId: z.string().uuid(),
  admissionNo: z.string().trim().min(3).max(32).optional(),
});
export type EnrollAdmissionInput = z.infer<typeof EnrollAdmissionSchema>;

export const UpdateStudentProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional().nullable(),
  bloodGroup: z.string().trim().max(8).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  medicalFlags: z.string().trim().max(300).optional().nullable(),
  emergencyContacts: z.array(EmergencyContactSchema).max(5).optional(),
  authorizedPickups: z.array(AuthorizedPickupSchema).max(5).optional(),
  status: StudentStatusSchema.optional(),
});
export type UpdateStudentProfileInput = z.infer<
  typeof UpdateStudentProfileSchema
>;

export const EnrollStudentSchema = z.object({
  academicYearId: z.string().uuid(),
  classSectionId: z.string().uuid(),
});
export type EnrollStudentInput = z.infer<typeof EnrollStudentSchema>;

export const CsvStudentRowSchema = z.object({
  admissionNo: z.string().trim().min(2).max(32),
  fullName: z.string().trim().min(2).max(100),
  gradeName: z.string().trim().min(1).max(40),
  sectionName: z.string().trim().min(1).max(20),
  guardianName: z.string().trim().min(2).max(100),
  guardianPhone: z
    .string()
    .trim()
    .regex(PAKISTAN_PHONE_REGEX, 'Phone must be in +92XXXXXXXXXX format'),
  guardianRelation: z
    .enum(['FATHER', 'MOTHER', 'GUARDIAN'])
    .optional()
    .default('FATHER'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  medicalFlags: z.string().trim().max(300).optional(),
});
export type CsvStudentRow = z.infer<typeof CsvStudentRowSchema>;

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

export interface AcademicYearDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface CalendarEventDto {
  id: string;
  academicYearId: string;
  date: string;
  title: string;
  type: CalendarEventType;
  isNonWorkingDay: boolean;
}

export interface ClassSectionDto {
  id: string;
  academicYearId: string;
  gradeName: string;
  sectionName: string;
  capacity: number;
  roomNumber: string | null;
  enrolledCount: number;
}

export interface SubjectDto {
  id: string;
  code: string;
  name: string;
  isElective: boolean;
  isCoScholastic: boolean;
}

export interface StaffMemberDto {
  id: string;
  userId: string;
  employeeCode: string;
  designation: string;
  qualification: string | null;
  phone: string | null;
  isActive: boolean;
  user: {
    id: string;
    fullName: string;
    email: string | null;
    role: Role;
  };
}

export interface TeacherAssignmentDto {
  id: string;
  academicYearId: string;
  assignmentRole: AssignmentRole;
  teacher: { id: string; fullName: string; email: string | null };
  classSection: { id: string; gradeName: string; sectionName: string };
  subject: { id: string; code: string; name: string } | null;
}

export interface AdmissionDto {
  id: string;
  academicYearId: string;
  targetClassSectionId: string | null;
  applicantName: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  previousSchool: string | null;
  status: AdmissionStatus;
  notes: string | null;
  enrolledStudentId: string | null;
  createdAt: string;
}

export interface StudentEnrollmentDto {
  id: string;
  academicYearId: string;
  academicYearName: string;
  classSectionId: string;
  gradeName: string;
  sectionName: string;
  rollNumber: number;
  status: EnrollmentStatus;
}

export interface StudentRecordDto {
  id: string;
  admissionNo: string;
  fullName: string;
  status: StudentStatus;
  gender?: string | null;
  dateOfBirth?: string | null;
  bloodGroup?: string | null;
  address?: string | null;
  medicalFlags?: string | null;
  emergencyContacts?: EmergencyContact[] | null;
  authorizedPickups?: AuthorizedPickup[] | null;
  currentEnrollment: StudentEnrollmentDto | null;
  enrollments?: StudentEnrollmentDto[];
}

export interface StudentDocumentDto {
  id: string;
  studentId: string;
  title: string;
  category: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  signedDownloadUrl: string;
}

export interface CsvImportError {
  row: number;
  field: string;
  message: string;
}

export interface CsvImportResult {
  dryRun: boolean;
  totalRows: number;
  validCount: number;
  errorCount: number;
  importedCount: number;
  errors: CsvImportError[];
}

/**
 * Phase 3: Attendance & Async Notification schemas and DTOs
 */
export const AttendanceEntrySchema = z.object({
  studentId: z.string().uuid(),
  status: AttendanceStatusSchema,
  remarks: z.string().trim().max(200).optional().nullable(),
});
export type AttendanceEntryInput = z.infer<typeof AttendanceEntrySchema>;

export const MarkAttendanceSchema = z.object({
  classSectionId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  mode: AttendanceModeSchema.optional().default('DAILY'),
  subjectId: z.string().uuid().optional().nullable(),
  periodLabel: z.string().trim().max(40).optional().nullable(),
  overrideReason: z.string().trim().min(5).max(300).optional(),
  allowHolidayOverride: z.boolean().optional().default(false),
  records: z.array(AttendanceEntrySchema).min(1),
});
export type MarkAttendanceInput = z.infer<typeof MarkAttendanceSchema>;

export interface AttendanceSheetRowDto {
  studentId: string;
  admissionNo: string;
  fullName: string;
  rollNumber: number;
  status: AttendanceStatus;
  remarks: string | null;
}

export interface AttendanceSheetDto {
  classSectionId: string;
  gradeName: string;
  sectionName: string;
  date: string;
  mode: AttendanceMode;
  sessionId: string | null;
  alreadyMarked: boolean;
  isNonWorkingDay: boolean;
  nonWorkingReason: string | null;
  canEdit: boolean;
  requiresAdminOverride: boolean;
  editWindowMessage: string;
  rows: AttendanceSheetRowDto[];
}

export interface MarkAttendanceResultDto {
  sessionId: string;
  date: string;
  markedCount: number;
  absentCount: number;
  queuedAlertsCount: number;
  isUpdate: boolean;
}

export interface MonthlyAttendanceStudentRowDto {
  studentId: string;
  admissionNo: string;
  fullName: string;
  rollNumber: number;
  totalDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  excusedDays: number;
  attendancePercentage: number;
  isDefaulter: boolean;
}

export interface MonthlyAttendanceReportDto {
  classSectionId: string;
  gradeName: string;
  sectionName: string;
  month: string;
  threshold: number;
  totalSessions: number;
  defaulterCount: number;
  students: MonthlyAttendanceStudentRowDto[];
}

export interface StudentAttendanceHistoryDto {
  studentId: string;
  totalDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  excusedDays: number;
  attendancePercentage: number;
  todayStatus: AttendanceStatus | null;
  recentRecords: Array<{
    id: string;
    date: string;
    mode: AttendanceMode;
    status: AttendanceStatus;
    remarks: string | null;
  }>;
}

export interface NotificationLogDto {
  id: string;
  channel: NotificationChannel;
  destination: string;
  template: string;
  status: NotificationStatus;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
  payload: Record<string, unknown>;
}

/**
 * Phase 4: Timetable (3-Way Clash Detection) & Daily Homework / Diary schemas and DTOs
 */
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const CreateTimetableSlotSchema = z
  .object({
    academicYearId: z.string().uuid(),
    classSectionId: z.string().uuid(),
    subjectId: z.string().uuid(),
    teacherUserId: z.string().uuid(),
    dayOfWeek: DayOfWeekSchema,
    startTime: z
      .string()
      .regex(TIME_HHMM_REGEX, 'startTime must be in HH:MM 24-hour format'),
    endTime: z
      .string()
      .regex(TIME_HHMM_REGEX, 'endTime must be in HH:MM 24-hour format'),
    roomNumber: z.string().trim().max(30).optional().nullable(),
  })
  .refine((data) => data.startTime < data.endTime, {
    message: 'endTime must be strictly after startTime',
    path: ['endTime'],
  });
export type CreateTimetableSlotInput = z.infer<typeof CreateTimetableSlotSchema>;

export type TimetableClashType = 'CLASS_OVERLAP' | 'TEACHER_CLASH' | 'ROOM_CLASH';

export interface TimetableClashDetail {
  type: TimetableClashType;
  conflictingSlotId: string;
  detail: string;
}

export interface TimetableSlotDto {
  id: string;
  academicYearId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  roomNumber: string | null;
  classSection: { id: string; gradeName: string; sectionName: string };
  subject: { id: string; code: string; name: string };
  teacher: { id: string; fullName: string; email: string | null };
}

export const CreateHomeworkSchema = z
  .object({
    classSectionId: z.string().uuid(),
    subjectId: z.string().uuid(),
    assignedDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
      .optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
    title: z.string().trim().min(3).max(160),
    instructions: z.string().trim().min(5).max(3000),
  })
  .refine(
    (data) => !data.assignedDate || data.dueDate >= data.assignedDate,
    {
      message: 'dueDate must be on or after assignedDate',
      path: ['dueDate'],
    },
  );
export type CreateHomeworkInput = z.infer<typeof CreateHomeworkSchema>;

export interface HomeworkEntryDto {
  id: string;
  academicYearId: string;
  assignedDate: string;
  dueDate: string;
  title: string;
  instructions: string;
  classSection: { id: string; gradeName: string; sectionName: string };
  subject: { id: string; code: string; name: string };
  teacher: { id: string; fullName: string };
  attachment: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    signedDownloadUrl: string;
  } | null;
  createdAt: string;
}

/**
 * Phase 5: Examinations, Gradebook & Report Cards schemas and DTOs
 */
export const GradeBandSchema = z.object({
  minPercent: z.number().min(0).max(100),
  maxPercent: z.number().min(0).max(100),
  grade: z.string().trim().min(1).max(8),
  gpa: z.number().min(0).max(4),
  remark: z.string().trim().min(1).max(80),
});
export type GradeBand = z.infer<typeof GradeBandSchema>;

export const CreateGradingSchemeSchema = z.object({
  name: z.string().trim().min(3).max(80),
  isDefault: z.boolean().optional().default(false),
  bands: z.array(GradeBandSchema).min(2).max(12),
});
export type CreateGradingSchemeInput = z.infer<typeof CreateGradingSchemeSchema>;

export const CreateExamTermSchema = z
  .object({
    academicYearId: z.string().uuid(),
    gradingSchemeId: z.string().uuid(),
    name: z.string().trim().min(3).max(100),
    weightagePercent: z.coerce.number().int().min(1).max(100).default(100),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });
export type CreateExamTermInput = z.infer<typeof CreateExamTermSchema>;

export const CreateExamPaperSchema = z
  .object({
    classSectionId: z.string().uuid(),
    subjectId: z.string().uuid(),
    maxMarks: z.coerce.number().int().min(1).max(1000).default(100),
    passingMarks: z.coerce.number().int().min(0).max(1000).default(40),
    examDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable(),
  })
  .refine((d) => d.passingMarks <= d.maxMarks, {
    message: 'passingMarks cannot exceed maxMarks',
    path: ['passingMarks'],
  });
export type CreateExamPaperInput = z.infer<typeof CreateExamPaperSchema>;

export const StudentMarkEntrySchema = z.object({
  studentId: z.string().uuid(),
  markStatus: MarkStatusSchema.default('PRESENT'),
  marksObtained: z.number().min(0).max(1000).optional().nullable(),
  coScholasticGrade: z.string().trim().max(12).optional().nullable(),
  remarks: z.string().trim().max(200).optional().nullable(),
});
export type StudentMarkEntryInput = z.infer<typeof StudentMarkEntrySchema>;

export const UpsertMarksSchema = z.object({
  entries: z.array(StudentMarkEntrySchema).min(1),
  overrideReason: z.string().trim().min(5).max(300).optional(),
});
export type UpsertMarksInput = z.infer<typeof UpsertMarksSchema>;

export interface GradingSchemeDto {
  id: string;
  name: string;
  isDefault: boolean;
  bands: GradeBand[];
}

export interface ExamTermDto {
  id: string;
  academicYearId: string;
  gradingSchemeId: string;
  name: string;
  weightagePercent: number;
  startDate: string;
  endDate: string;
  status: ExamWorkflowStatus;
  publishedAt: string | null;
  paperCount: number;
}

export interface ExamPaperDto {
  id: string;
  examTermId: string;
  examTermName: string;
  examTermStatus: ExamWorkflowStatus;
  classSection: { id: string; gradeName: string; sectionName: string };
  subject: {
    id: string;
    code: string;
    name: string;
    isCoScholastic: boolean;
  };
  maxMarks: number;
  passingMarks: number;
  examDate: string | null;
  workflowStatus: ExamWorkflowStatus;
  enteredCount: number;
}

export interface MarkSheetRowDto {
  studentId: string;
  admissionNo: string;
  fullName: string;
  rollNumber: number;
  markStatus: MarkStatus;
  marksObtained: number | null;
  coScholasticGrade: string | null;
  remarks: string | null;
}

export interface MarkSheetDto {
  paper: ExamPaperDto;
  canEdit: boolean;
  rows: MarkSheetRowDto[];
}

export interface ReportCardSubjectRowDto {
  subjectCode: string;
  subjectName: string;
  isCoScholastic: boolean;
  maxMarks: number;
  passingMarks: number;
  markStatus: MarkStatus;
  marksObtained: number | null;
  coScholasticGrade: string | null;
  percentage: number | null;
  grade: string;
  passed: boolean;
  remarks: string | null;
}

export interface StudentReportCardDto {
  schoolName: string;
  academicYearName: string;
  examTermId: string;
  examTermName: string;
  examTermStatus: ExamWorkflowStatus;
  publishedAt: string | null;
  student: {
    id: string;
    admissionNo: string;
    fullName: string;
    gradeName: string;
    sectionName: string;
    rollNumber: number;
  };
  subjects: ReportCardSubjectRowDto[];
  totalMaxMarks: number;
  totalObtainedMarks: number;
  overallPercentage: number;
  overallGrade: string;
  overallGpa: number;
  overallRemark: string;
  result: 'PASS' | 'FAIL';
  attendanceSummary: {
    totalDays: number;
    presentDays: number;
    percentage: number;
  };
}

/**
 * Phase 6: Fees, Immutable Financial Ledger & Stripe Payment schemas/DTOs
 */
export const CreateFeeHeadSchema = z.object({
  code: z.string().trim().min(2).max(24).toUpperCase(),
  name: z.string().trim().min(2).max(80),
  isRecurring: z.boolean().optional().default(true),
});
export type CreateFeeHeadInput = z.infer<typeof CreateFeeHeadSchema>;

export const CreateFeeStructureSchema = z.object({
  academicYearId: z.string().uuid(),
  gradeName: z.string().trim().min(1).max(40),
  name: z.string().trim().min(3).max(100),
  frequency: FeeFrequencySchema.default('MONTHLY'),
  lateFinePerDayPaisa: z.coerce.number().int().min(0).default(0),
  siblingDiscountPercent: z.coerce.number().int().min(0).max(100).default(0),
  items: z
    .array(
      z.object({
        feeHeadId: z.string().uuid(),
        amountPaisa: z.coerce.number().int().min(1),
      }),
    )
    .min(1),
});
export type CreateFeeStructureInput = z.infer<typeof CreateFeeStructureSchema>;

export const CreateConcessionSchema = z
  .object({
    academicYearId: z.string().uuid(),
    studentId: z.string().uuid(),
    title: z.string().trim().min(3).max(100),
    discountPercent: z.coerce.number().int().min(1).max(100).optional(),
    flatAmountPaisa: z.coerce.number().int().min(1).optional(),
    reason: z.string().trim().min(5).max(300),
  })
  .refine(
    (d) => d.discountPercent !== undefined || d.flatAmountPaisa !== undefined,
    { message: 'Provide either discountPercent or flatAmountPaisa' },
  );
export type CreateConcessionInput = z.infer<typeof CreateConcessionSchema>;

export const GenerateInvoicesSchema = z.object({
  feeStructureId: z.string().uuid(),
  classSectionId: z.string().uuid(),
  billingPeriod: z.string().trim().min(2).max(40),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
});
export type GenerateInvoicesInput = z.infer<typeof GenerateInvoicesSchema>;

export const CreateCheckoutSchema = z.object({
  invoiceIds: z.array(z.string().uuid()).min(1).max(20),
});
export type CreateCheckoutInput = z.infer<typeof CreateCheckoutSchema>;

export const RecordOfflinePaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  amountPaisa: z.coerce.number().int().min(1),
  method: z.enum(['CASH', 'CHEQUE', 'BANK_TRANSFER']),
  referenceNo: z.string().trim().max(80).optional().nullable(),
});
export type RecordOfflinePaymentInput = z.infer<
  typeof RecordOfflinePaymentSchema
>;

export const ReversePaymentSchema = z.object({
  reason: z.string().trim().min(5).max(300),
});
export type ReversePaymentInput = z.infer<typeof ReversePaymentSchema>;

export const IssueCreditNoteSchema = z.object({
  amountPaisa: z.coerce.number().int().min(1),
  reason: z.string().trim().min(5).max(300),
});
export type IssueCreditNoteInput = z.infer<typeof IssueCreditNoteSchema>;

export interface FeeHeadDto {
  id: string;
  code: string;
  name: string;
  isRecurring: boolean;
}

export interface FeeStructureDto {
  id: string;
  academicYearId: string;
  gradeName: string;
  name: string;
  frequency: FeeFrequency;
  lateFinePerDayPaisa: number;
  siblingDiscountPercent: number;
  approvalStatus: ApprovalStatus;
  totalAmountPaisa: number;
  items: Array<{
    feeHeadId: string;
    headCode: string;
    headName: string;
    amountPaisa: number;
  }>;
}

export interface StudentConcessionDto {
  id: string;
  academicYearId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  title: string;
  discountPercent: number | null;
  flatAmountPaisa: number | null;
  approvalStatus: ApprovalStatus;
  reason: string;
}

export interface InvoiceLineItem {
  headCode: string;
  headName: string;
  amountPaisa: number;
}

export interface FeeInvoiceDto {
  id: string;
  invoiceNumber: string;
  billingPeriod: string;
  dueDate: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  subtotalPaisa: number;
  discountPaisa: number;
  lateFinePaisa: number;
  totalPaisa: number;
  paidPaisa: number;
  balancePaisa: number;
  status: InvoiceStatus;
  lineItems: InvoiceLineItem[];
}

export interface FeePaymentDto {
  id: string;
  receiptNumber: string | null;
  gatewayProvider: string;
  gatewaySessionId: string | null;
  method: PaymentMethod;
  status: PaymentStatus;
  amountPaisa: number;
  referenceNo: string | null;
  paidAt: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  allocations: Array<{
    invoiceId: string;
    invoiceNumber: string;
    studentName: string;
    amountPaisa: number;
  }>;
}

export interface CheckoutSessionDto {
  paymentId: string;
  sessionId: string;
  provider: string;
  checkoutUrl: string;
  amountPaisa: number;
  isMock: boolean;
}

export interface DuesAgingBucketDto {
  bucket: 'CURRENT' | '1_30_DAYS' | '31_60_DAYS' | '60_PLUS_DAYS';
  label: string;
  invoiceCount: number;
  totalBalancePaisa: number;
}

export interface DuesAgingReportDto {
  asOfDate: string;
  totalOutstandingPaisa: number;
  totalOverdueInvoices: number;
  buckets: DuesAgingBucketDto[];
}

/**
 * Phase 7: Notices, Emergency Broadcast, School Settings & Role Dashboards
 */
export const CreateNoticeSchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    body: z.string().trim().min(5).max(4000),
    priority: NoticePrioritySchema.default('NORMAL'),
    audience: NoticeAudienceSchema.default('ALL'),
    classSectionId: z.string().uuid().optional().nullable(),
    expiresAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable(),
  })
  .refine((d) => d.audience !== 'CLASS_SECTION' || Boolean(d.classSectionId), {
    message: 'classSectionId is required when audience is CLASS_SECTION',
    path: ['classSectionId'],
  });
export type CreateNoticeInput = z.infer<typeof CreateNoticeSchema>;

export const UpdateSchoolSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  address: z.string().trim().max(300).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  motto: z.string().trim().max(160).optional().nullable(),
  attendanceDefaulterThreshold: z.coerce.number().int().min(1).max(100).optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use #RRGGBB hex color')
    .optional(),
});
export type UpdateSchoolSettingsInput = z.infer<
  typeof UpdateSchoolSettingsSchema
>;

export interface NoticeDto {
  id: string;
  title: string;
  body: string;
  priority: NoticePriority;
  audience: NoticeAudience;
  classSection: { id: string; gradeName: string; sectionName: string } | null;
  author: { id: string; fullName: string; role: Role };
  attachment: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    signedDownloadUrl: string;
  } | null;
  publishedAt: string;
  expiresAt: string | null;
  acknowledgedByMe: boolean;
  acknowledgementCount: number;
}

export interface SchoolSettingsDto {
  id: string;
  code: string;
  name: string;
  currency: string;
  timezone: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  motto: string | null;
  attendanceDefaulterThreshold: number;
  primaryColor: string;
}

export interface RoleDashboardDto {
  role: Role;
  asOfDate: string;
  metrics: Record<string, number | string>;
}

/**
 * Phase 9 (Release 2A): Promotions, Certificates/ID Cards, Student Leaves & Profile Corrections
 */
export const PromotionDecisionSchema = z.enum([
  'PROMOTED',
  'DETAINED',
  'GRADUATED',
]);
export type PromotionDecision = z.infer<typeof PromotionDecisionSchema>;

export const ExecutePromotionSchema = z.object({
  sourceClassSectionId: z.string().uuid(),
  targetAcademicYearId: z.string().uuid(),
  targetClassSectionId: z.string().uuid().optional().nullable(),
  items: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        decision: PromotionDecisionSchema,
        targetClassSectionId: z.string().uuid().optional().nullable(),
      }),
    )
    .min(1),
});
export type ExecutePromotionInput = z.infer<typeof ExecutePromotionSchema>;

export interface PromotionCandidateDto {
  enrollmentId: string;
  studentId: string;
  admissionNo: string;
  fullName: string;
  rollNumber: number;
  status: string;
}

export interface PromotionResultDto {
  promotedCount: number;
  detainedCount: number;
  graduatedCount: number;
}

export const CertificateTypeSchema = z.enum([
  'BONAFIDE',
  'TRANSFER',
  'ID_CARD',
]);
export type CertificateType = z.infer<typeof CertificateTypeSchema>;

export const IssueCertificateSchema = z.object({
  studentId: z.string().uuid(),
  type: CertificateTypeSchema,
  reason: z.string().trim().max(240).optional().nullable(),
  conductRemark: z.string().trim().max(160).optional().nullable(),
  markAsTransferred: z.boolean().optional().default(true),
});
export type IssueCertificateInput = z.infer<typeof IssueCertificateSchema>;

export interface StudentCertificateDto {
  id: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  type: CertificateType;
  serialNumber: string;
  reason: string | null;
  conductRemark: string | null;
  issuedByName: string;
  issuedAt: string;
}

export const RequestStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED']);
export type RequestStatus = z.infer<typeof RequestStatusSchema>;

export const CreateLeaveRequestSchema = z
  .object({
    fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
    toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
    reason: z.string().trim().min(5).max(500),
  })
  .refine((d) => d.toDate >= d.fromDate, {
    message: 'toDate must be on or after fromDate',
    path: ['toDate'],
  });
export type CreateLeaveRequestInput = z.infer<typeof CreateLeaveRequestSchema>;

export const ReviewRequestSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(300).optional().nullable(),
});
export type ReviewRequestInput = z.infer<typeof ReviewRequestSchema>;

export interface StudentLeaveDto {
  id: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string | null;
  parentName: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: RequestStatus;
  reviewedByName: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export const CreateProfileCorrectionSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    medicalFlags: z.string().trim().max(500).optional().nullable(),
    authorizedPickups: z.string().trim().max(500).optional().nullable(),
    reason: z.string().trim().min(5).max(500),
  })
  .refine(
    (d) =>
      d.fullName !== undefined ||
      d.medicalFlags !== undefined ||
      d.authorizedPickups !== undefined,
    {
      message: 'Provide at least one field to correct',
    },
  );
export type CreateProfileCorrectionInput = z.infer<
  typeof CreateProfileCorrectionSchema
>;

export interface ProfileCorrectionDto {
  id: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  parentName: string;
  requestedChanges: Record<string, string | null>;
  reason: string;
  status: RequestStatus;
  reviewedByName: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

/**
 * Phase 10 (Release 2B): Messaging, PTM Booking, Public Enquiries & Substitutions
 */
export const StartMessageThreadSchema = z.object({
  studentId: z.string().uuid(),
  teacherUserId: z.string().uuid().optional(),
  parentUserId: z.string().uuid().optional(),
  subject: z.string().trim().min(2).max(160),
  initialMessage: z.string().trim().min(1).max(2000),
});
export type StartMessageThreadInput = z.infer<typeof StartMessageThreadSchema>;

export const SendMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});
export type SendMessageInput = z.infer<typeof SendMessageSchema>;

export const LockThreadSchema = z.object({
  isLocked: z.boolean(),
});
export type LockThreadInput = z.infer<typeof LockThreadSchema>;

export interface MessageThreadDto {
  id: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  parentId: string;
  parentName: string;
  teacherId: string;
  teacherName: string;
  subject: string;
  isLocked: boolean;
  messageCount: number;
  lastMessageAt: string;
}

export interface ThreadMessageDto {
  id: string;
  threadId: string;
  senderUserId: string;
  senderName: string;
  senderRole: Role;
  body: string;
  isModeratedHidden: boolean;
  createdAt: string;
}

export const PtmSlotStatusSchema = z.enum(['OPEN', 'BOOKED', 'CANCELLED']);
export type PtmSlotStatus = z.infer<typeof PtmSlotStatusSchema>;

export const CreatePtmEventSchema = z
  .object({
    academicYearId: z.string().uuid(),
    title: z.string().trim().min(3).max(140),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
    slotDurationMin: z.coerce.number().int().min(5).max(60).default(15),
    teacherUserIds: z.array(z.string().uuid()).optional(),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: 'endTime must be after startTime',
    path: ['endTime'],
  });
export type CreatePtmEventInput = z.infer<typeof CreatePtmEventSchema>;

export const BookPtmSlotSchema = z.object({
  studentId: z.string().uuid(),
  parentNote: z.string().trim().max(300).optional().nullable(),
});
export type BookPtmSlotInput = z.infer<typeof BookPtmSlotSchema>;

export interface PtmEventDto {
  id: string;
  academicYearId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  slotDurationMin: number;
  isActive: boolean;
  totalSlots: number;
  bookedSlots: number;
}

export interface PtmSlotDto {
  id: string;
  ptmEventId: string;
  teacherUserId: string;
  teacherName: string;
  startTime: string;
  endTime: string;
  status: PtmSlotStatus;
  studentId: string | null;
  studentName: string | null;
  bookedByParentId: string | null;
  parentName: string | null;
  parentNote: string | null;
}

export const PublicEnquirySchema = z.object({
  schoolCode: z.string().trim().min(2).max(40),
  applicantName: z.string().trim().min(2).max(120),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional().nullable(),
  guardianName: z.string().trim().min(2).max(120),
  guardianPhone: z
    .string()
    .regex(/^\+92\d{10}$/, 'Use Pakistan format +92XXXXXXXXXX'),
  guardianRelation: z.string().trim().min(2).max(40).default('FATHER'),
  targetClassSectionId: z.string().uuid().optional().nullable(),
  previousSchool: z.string().trim().max(160).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});
export type PublicEnquiryInput = z.infer<typeof PublicEnquirySchema>;

export interface PublicSchoolInfoDto {
  code: string;
  name: string;
  motto: string | null;
  address: string | null;
  phone: string | null;
  activeAcademicYear: string | null;
  classSections: Array<{ id: string; gradeName: string; sectionName: string }>;
}

export const CreateSubstitutionSchema = z.object({
  timetableSlotId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  substituteTeacherId: z.string().uuid(),
  reason: z.string().trim().max(240).optional().nullable(),
});
export type CreateSubstitutionInput = z.infer<typeof CreateSubstitutionSchema>;

export interface TimetableSubstitutionDto {
  id: string;
  timetableSlotId: string;
  date: string;
  startTime: string;
  endTime: string;
  className: string;
  subjectName: string;
  originalTeacherName: string;
  substituteTeacherId: string;
  substituteTeacherName: string;
  reason: string | null;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}
