# Phase 3 — Attendance & Async BullMQ Notifications

> **Status:** Code & Automated Tests Complete (Apply DB migration once Docker Desktop is started)  
> **Scope:** Daily/Period Attendance Engine, Non-Working Day / Holiday Guard, Same-Day Edit Window (`Asia/Karachi`) with Audited Admin Overrides, BullMQ (`@nestjs/bullmq@12.1.0` + `bullmq@6.9.2`) Async Notification Worker, Pluggable `NotificationAdapter`, Persistent `NotificationDeliveryLog`, Monthly & `<75%` Defaulter Reports, Parent Anti-IDOR Attendance View, and upgraded Teacher/Admin/Parent UIs.

---

## 1. End-to-End Async Absence Alert Flow

```mermaid
sequenceDiagram
    actor Teacher as Class Teacher (/teacher)
    participant API as AttendanceController / AttendanceService
    participant DB as PostgreSQL 18 (Prisma 7)
    participant Queue as BullMQ Queue (Redis 8)
    participant Worker as NotificationsProcessor (WorkerHost)
    participant Adapter as ConsoleNotificationAdapter (Dev)

    Teacher->>API: POST /api/attendance/mark
    API->>DB: Verify TeacherAssignment + Holiday Guard + Asia/Karachi Same-Day Window
    API->>DB: Upsert AttendanceSession & AttendanceRecords + AuditLog
    API->>DB: Query VERIFIED Guardians for newly ABSENT students
    API->>DB: Insert NotificationDeliveryLog (status = QUEUED)
    API->>Queue: Enqueue "send-notification" job (attempts=3, exponential backoff 2s)
    API-->>Teacher: 201 Created { markedCount, absentCount, queuedAlertsCount }
    Queue->>Worker: Dequeue job asynchronously
    Worker->>Adapter: send({ channel, destination, subject, body })
    Adapter-->>Worker: Delivered (logged to API console in dev)
    Worker->>DB: Update NotificationDeliveryLog (status = SENT, sentAt)
```

---

## 2. Feature → File → Class / Function Map

### Backend (`apps/api`)
| File | Class / Function | Feature It Powers |
|---|---|---|
| `apps/api/prisma/schema.prisma` | `AttendanceSession`, `AttendanceRecord`, `NotificationDeliveryLog` | Multi-tenant attendance & delivery tracking tables (`schoolId` on every table). |
| `apps/api/src/modules/notifications/notification.adapter.ts` | `NOTIFICATION_ADAPTER`, `ConsoleNotificationAdapter` | DI-injectable delivery adapter (logs `[DEV NOTIFICATION]` in local dev; swaps cleanly for Resend / WhatsApp Cloud / SMS in production). |
| `apps/api/src/modules/notifications/notifications.processor.ts` | `NotificationsProcessor` (`@Processor('notifications')` extending `WorkerHost`) | BullMQ background worker processing `send-notification` jobs with retry tracking and updating `NotificationDeliveryLog` (`SENT` / `FAILED`). |
| `apps/api/src/modules/notifications/notifications.service.ts` | `NotificationsService.queueAbsenceAlert()`, `listLogs()` | Creates `QUEUED` delivery logs for every verified guardian (`IN_APP`, `SMS`, `EMAIL`) and pushes jobs onto the Redis BullMQ queue. |
| `apps/api/src/modules/notifications/notifications.controller.ts` | `GET /api/notifications/logs` | Admin views school-wide delivery logs; Parent views own guardian alerts. |
| `apps/api/src/modules/attendance/attendance.service.ts` | `AttendanceService` (`getSheet`, `markAttendance`, `getMonthlyReport`, `getStudentHistory`), `getTodayInTimezone()` | Enforces Class/Subject Teacher authorization, Pakistan holiday/Sunday guard, `Asia/Karachi` same-day edit window, Admin audited overrides, monthly `<75%` defaulter calculations, and BullMQ absence alert triggers. |
| `apps/api/src/modules/attendance/attendance.controller.ts` | `/api/attendance/sheet`, `/mark`, `/reports/monthly`, `/students/:studentId` | REST endpoints protected by `JwtAuthGuard`, `RolesGuard`, and `ParentChildGuard` (anti-IDOR for parent child history). |

### Frontend (`apps/web`)
| File | Component / Feature | Purpose |
|---|---|---|
| `apps/web/src/app/(dashboard)/teacher/page.tsx` | **Mark Attendance** & **Monthly & Defaulters** tabs | Fast ≤3-tap attendance sheet (defaults all students to `PRESENT`), holiday/edit-window banner, and live `<75%` monthly defaulter report. |
| `apps/web/src/app/(dashboard)/admin/page.tsx` | **Alert Delivery Logs** tab | Live BullMQ `NotificationDeliveryLog` table (`QUEUED / SENT / FAILED` badges across `IN_APP`, `SMS`, `EMAIL`). |
| `apps/web/src/app/(dashboard)/parent/page.tsx` | **Attendance Summary** & **Absence Alerts** cards | Shows today's status, overall attendance %, recent daily records, and in-app absence alerts for the selected verified child. |

---

## 3. Why Each Pattern & Tool Was Chosen (Phase 3)

- **BullMQ (`@nestjs/bullmq@12.1.0` + `bullmq@6.9.2`) over Synchronous HTTP or RabbitMQ**:
  - Calling SMS/WhatsApp/Email APIs synchronously during `POST /api/attendance/mark` would make attendance submission slow and fail the whole save if an SMS provider hiccups.
  - BullMQ runs directly on the **Redis 8** container we already run for Parent OTPs, giving retries with exponential backoff, concurrency control, and persistent job tracking without operating a separate RabbitMQ cluster.
- **Persistent `NotificationDeliveryLog` (Outbox-Style Audit)**: Every alert is recorded in PostgreSQL before queuing (`QUEUED`) and updated by the worker (`SENT` / `FAILED` + `attempts` + `lastError`), giving school admins full proof of when guardians were notified.
- **Timezone-Aware Same-Day Window (`Asia/Karachi`)**: Using `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' })` prevents UTC midnight bugs in Pakistan (`UTC+5`) where a teacher marking attendance at 8:00 AM PKT might otherwise hit the wrong date boundary.

---

## 4. How to Verify Phase 3 Manually

1. **Start Docker Desktop**, then apply the Phase 3 migration:
   ```powershell
   cd "d:\Web Dev prac\SMS"
   docker compose up -d --wait
   pnpm.cmd --filter api exec prisma migrate dev --name phase_3_attendance_notifications
   ```
2. **Start API + Web**: `pnpm.cmd dev`
3. **Teacher Marking & BullMQ Alert Flow (`/teacher` — `teacher@demo.edu.pk` / `Teacher@12345!`)**:
   - Open **Mark Attendance** tab → `Grade 5 - A` loads with all students defaulted to `P` (Present).
   - Tap **A** (Absent) on `Aarav Khan` (`ADM-001`) → click **Submit Attendance**.
   - *Expected*: Toast shows `Queued 2 async guardian alert(s) via BullMQ` (`IN_APP` + `SMS`), and your blue `[api]` terminal prints `[DEV NOTIFICATION][SMS] To=+923001112222 Subject="Absence Alert: Aarav Khan (...)"` asynchronously!
   - Change the date picker to `2026-08-14` (Independence Day) or a Sunday → *Expected*: Holiday Guard banner blocks marking and disables the submit button.
   - Open **Monthly & Defaulters** tab → confirm `Aarav Khan` is flagged `<75% (Defaulter)`.
4. **Admin Delivery Logs (`/admin` — `admin@demo.edu.pk` + TOTP)**:
   - Open **Alert Delivery Logs** tab → confirm `IN_APP` and `SMS` rows for `Aarav Khan` show status **`SENT`**.
5. **Parent Portal (`/parent` — `+923001112222` + dev console OTP)**:
   - Confirm `Aarav Khan` shows **Today: ABSENT**, updated attendance percentage, and the **Absence Alert** card!
6. **Automated Gates**:
   ```powershell
   pnpm.cmd typecheck
   pnpm.cmd lint
   pnpm.cmd test
   ```
   *Expected*: 0 TypeScript errors, 0 lint errors, and `16 passed` across 7 Vitest suites.
