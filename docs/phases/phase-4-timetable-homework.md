# Phase 4 — Timetable (Clash Detection) & Daily Homework / Diary

> **Status:** Code, Unit Tests & Production Builds Complete  
> **Scope:** Mon–Sat Weekly Timetable Builder with 3-way server-side clash detection (`CLASS_OVERLAP`, `TEACHER_CLASH`, `ROOM_CLASH`), role-scoped schedules (Admin / Teacher / verified Parent), Release 1 Daily Homework / Diary feed with optional private HMAC signed-URL attachments, and upgraded Admin/Teacher/Parent UIs.

---

## 1. End-to-End Flows

### A. 3-Way Timetable Clash Detection Flow
```mermaid
sequenceDiagram
    actor Admin
    participant API as TimetableController / TimetableService
    participant DB as PostgreSQL 18 (Prisma 7)
    participant Audit as AuditService

    Admin->>API: POST /api/timetable/slots (classSection, teacher, subject, dayOfWeek, startTime, endTime, room)
    API->>API: Zod validation (HH:MM format & startTime < endTime)
    API->>DB: Query overlapping slots (existing.startTime < new.endTime AND existing.endTime > new.startTime)
    alt Same classSectionId OR same teacherUserId OR same normalized roomNumber
        API-->>Admin: 409 ConflictException { message, conflicts: [...] }
    else Zero Clashes
        API->>DB: Create TimetableSlot (scoped by schoolId)
        API->>Audit: Record TIMETABLE_SLOT_CREATED
        API-->>Admin: 201 Created TimetableSlotDto
    end
```

### B. Daily Homework / Diary & Private Attachment Flow
```mermaid
sequenceDiagram
    actor Teacher
    actor Parent
    participant API as HomeworkController / HomeworkService
    participant Storage as LocalPrivateStorageAdapter
    participant DB as PostgreSQL 18

    Teacher->>API: POST /api/homework (multipart: title, instructions, dueDate, optional PDF/PNG/JPEG)
    API->>DB: Verify TeacherAssignment for classSectionId (403 if unassigned)
    opt Attachment Provided
        API->>Storage: putObject() -> .private-storage/<schoolId>/<uuid>
    end
    API->>DB: Create HomeworkEntry + AuditLog(HOMEWORK_POSTED)
    Parent->>API: GET /api/homework/students/:studentId (guarded by ParentChildGuard anti-IDOR)
    API->>Storage: createSignedDownloadUrl(id, 300s, '/api/homework/:id/attachment')
    API-->>Parent: 200 [HomeworkEntryDto with 5-min signed attachment URL]
```

---

## 2. Feature → File → Class / Function Map

### Backend (`apps/api`)
| File | Class / Function | Feature It Powers |
|---|---|---|
| `apps/api/prisma/schema.prisma` | `DayOfWeek`, `TimetableSlot`, `HomeworkEntry` | Multi-tenant timetable & daily homework tables (`schoolId` + day/section/teacher indexes). |
| `apps/api/src/common/storage/storage.adapter.ts` | `createSignedDownloadUrl(id, ttl, routePattern)` | Generalized HMAC-SHA256 signed URL generator reused across Student Documents and Homework Attachments. |
| `apps/api/src/modules/timetable/timetable.service.ts` | `TimetableService` (`createSlot`, `deleteSlot`, `listSlots`, `getStudentTimetable`) | Enforces 3-way clash detection (`CLASS_OVERLAP`, `TEACHER_CLASH`, `ROOM_CLASH`), sorts Mon–Sat chronologically, and resolves a student's current section timetable. |
| `apps/api/src/modules/timetable/timetable.controller.ts` | `/api/timetable/slots`, `/my-schedule`, `/students/:studentId` | Role-scoped endpoints (`ADMIN` builder, `TEACHER` personal schedule, `PARENT` child schedule protected by `ParentChildGuard`). |
| `apps/api/src/modules/homework/homework.service.ts` | `HomeworkService` (`create`, `list`, `listForStudent`, `delete`, `downloadSignedAttachment`) | Verifies `TeacherAssignment`, stores private attachments, lists child-scoped homework, and streams signed attachments with `Cache-Control: private, no-store`. |
| `apps/api/src/modules/homework/homework.controller.ts` | `/api/homework`, `/students/:studentId`, `/:id/attachment` | Multipart upload (`FileInterceptor`, max 5MB PDF/PNG/JPEG) + signed attachment streaming. |

### Frontend (`apps/web`)
| File | Component / Feature | Purpose |
|---|---|---|
| `apps/web/src/app/(dashboard)/admin/page.tsx` | **Timetable** tab | Weekly Mon–Sat Timetable Builder with live clash feedback and slot removal. |
| `apps/web/src/app/(dashboard)/teacher/page.tsx` | **Daily Homework / Diary** & **My Timetable** tabs | Post homework with optional PDF/image attachment, delete own entries, and view personal Mon–Sat schedule. |
| `apps/web/src/app/(dashboard)/parent/page.tsx` | **Daily Homework / Diary** & **Weekly Timetable** cards | Surfaced directly on the mobile-first Parent Portal home screen for each verified child. |

---

## 3. Why Each Pattern Was Chosen (Phase 4)

- **Half-Open Interval Overlap (`existing.startTime < new.endTime && existing.endTime > new.startTime`)**: Allows back-to-back periods (`08:00–08:45` followed immediately by `08:45–09:30`) while catching every partial, identical, or nested overlap in a single indexed SQL query.
- **Daily Homework / Diary in Release 1**: Keeps parents opening EduManage daily instead of falling back to school WhatsApp groups, while reusing our private `STORAGE_ADAPTER` so worksheets are never publicly exposed.
- **Deterministic Clock Freezing in Unit Tests (`vi.useFakeTimers`)**: Prevents weekend/holiday calendar tests from failing when CI runs on Sundays.

---

## 4. How to Verify Phase 4 Manually

1. **Ensure Docker Desktop is running**, then apply pending migrations (Phase 3 + Phase 4) and re-seed:
   ```powershell
   cd "d:\Web Dev prac\SMS"
   docker compose up -d --wait
   pnpm.cmd --filter api exec prisma migrate dev --name phase_3_4_attendance_timetable_homework
   pnpm.cmd --filter api exec prisma db seed
   ```
2. **Start API + Web**: `pnpm.cmd dev`
3. **Admin Timetable Clash Test (`/admin` → Timetable tab)**:
   - See the seeded Monday/Tuesday/Wednesday slots for `Grade 5 - A`.
   - Try adding a slot for `Grade 5 - B` on `MONDAY` `08:15–09:00` with `Sana Farooq` or `Room 101` → *Expected*: red 409 clash banner explains the exact Teacher & Room conflict!
   - Change time to `08:45–09:30` in `Room 102` → *Expected*: succeeds cleanly (back-to-back allowed!).
4. **Teacher Homework & Schedule (`/teacher`)**:
   - Open **My Timetable** → see your personal weekly schedule.
   - Open **Daily Homework / Diary** → post a new homework entry (try attaching a PDF/PNG worksheet).
5. **Parent Portal (`/parent` — `+923001112222` + dev console OTP)**:
   - Confirm `Aarav Khan`'s home screen shows the **Daily Homework / Diary** card (with clickable signed attachment link) and his **Weekly Timetable** card!
6. **Automated Gates**:
   ```powershell
   pnpm.cmd typecheck
   pnpm.cmd lint
   pnpm.cmd test
   ```
   *Expected*: 0 TypeScript errors, 0 lint errors, and `20 passed` across 9 Vitest suites.
