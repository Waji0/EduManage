import { z } from 'zod';

/**
 * Core user roles in EduManage v1.
 * Note: Student login is intentionally omitted in v1 — Parent is the primary mobile consumer.
 */
export const RoleSchema = z.enum(['ADMIN', 'TEACHER', 'ACCOUNTANT', 'PARENT']);
export type Role = z.infer<typeof RoleSchema>;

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
 * Standard API envelope for consistent frontend/backend responses
 */
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

/**
 * Default regional constants for Pakistan-first deployment
 */
export const DEFAULT_TIMEZONE = 'Asia/Karachi';
export const DEFAULT_CURRENCY = 'PKR';
export const PAKISTAN_PHONE_REGEX = /^\+92[0-9]{10}$/;
