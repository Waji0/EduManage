# Phase 10 (Release 2B) — Moderated Messaging, PTM Booking, Public Admission Enquiries & Substitutions

> **Status:** Complete (Verified via `typecheck`, `lint`, 23/23 Vitest suites / 46 tests, `api build`, `web build`)
> **SRS Coverage:** FR-CO-04, FR-CO-05, FR-SI-07, FR-TT-02

---

## 1. End-to-End Architecture & Workflow

```mermaid
flowchart TD
    Guest["Prospective Parent (Public)"] -->|"GET /apply -> POST /api/public/enquiries (5/min Throttle)"| Pub["PublicAdmissionsService"]
    Pub -->|"Creates ENQUIRY"| CRM[("AdmissionApplication CRM Pipeline")]

    Parent["Verified Parent"] -->|"POST /api/messaging/threads (Relationship Verified)"| Msg["MessagingService"]
    Teacher["Assigned Teacher"] -->|"POST /api/messaging/threads/:id/messages"| Msg
    Admin["School Admin"] -->|"PATCH /lock or /hide (AuditLog)"| Msg

    Admin -->|"POST /api/ptm/events (Auto-generates slots)"| Ptm["PtmService"]
    Parent -->|"POST /api/ptm/slots/:id/book (Atomic updateMany OPEN->BOOKED)"| Ptm

    Admin -->|"POST /api/timetable/substitutions (2-way clash check)"| Sub["TimetableService"]
    Sub -->|"BullMQ Alert"| Teacher
```

---

## 2. Feature → File → Class / Function Map

| Feature | File | Key Classes / Functions |
|---|---|---|
| **Shared Phase 10 Contracts** | `packages/shared/src/index.ts` | `StartMessageThreadSchema`, `SendMessageSchema`, `LockThreadSchema`, `CreatePtmEventSchema`, `BookPtmSlotSchema`, `PublicEnquirySchema`, `CreateSubstitutionSchema`, DTOs |
| **Database Schema & Tenant Scoping** | `apps/api/prisma/schema.prisma`, `apps/api/src/prisma/prisma.service.ts` | Added `MessageThread`, `ThreadMessage`, `PtmEvent`, `PtmSlot`, `TimetableSubstitution` and registered all five in `TENANT_MODELS` |
| **Parent–Teacher Moderated Messaging** | `apps/api/src/modules/messaging/messaging.service.ts`, `messaging.controller.ts` | `MessagingService.startThread` (verifies `Guardianship` + `TeacherAssignment`), `listThreads`, `listMessages` (masks hidden messages for non-Admins), `sendMessage` (blocks locked threads), `setThreadLock`, `hideMessage` |
| **PTM Slot Booking** | `apps/api/src/modules/ptm/ptm.service.ts`, `ptm.controller.ts` | `PtmService.createEvent` (auto-generates time intervals per teacher), `listEvents`, `listSlots` (strips other parents' PII), `bookSlot` (race-safe atomic `updateMany` where `status = 'OPEN'`), `cancelSlot` |
| **Public Admission Enquiry CRM** | `apps/api/src/modules/public-admissions/public-admissions.service.ts`, `public-admissions.controller.ts`, `apps/web/src/app/apply/page.tsx` | `@Public()` `GET /api/public/schools/:code` and `@Throttle(5/min)` `POST /api/public/enquiries` feeding directly into `AdmissionApplication` (`status: 'ENQUIRY'`) |
| **Timetable Substitutions** | `apps/api/src/modules/timetable/timetable.service.ts`, `timetable.controller.ts` | `TimetableService.createSubstitution` (checks regular weekday timetable clashes AND same-date substitution clashes; notifies substitute teacher via BullMQ), `listSubstitutions`, `deleteSubstitution` |
| **Frontend Dashboards** | `apps/web/src/app/apply/page.tsx`, `admin/page.tsx`, `teacher/page.tsx`, `parent/page.tsx` | Public `/apply` page; Admin **PTM & Moderation** tab; Teacher **Messages & Substitutions** tab; Parent **PTM Slot Booking** & **Messages with Teachers** cards |
| **Unit Tests** | `messaging.service.spec.ts`, `ptm.service.spec.ts`, `public-admissions.service.spec.ts`, `timetable-substitution.spec.ts` | Relationship `403`, locked thread `403`, PTM double-book `409`, unknown school `404`, substitution clash `409` |

---

## 3. Why These Patterns Were Chosen

1. **Atomic Conditional `updateMany` for PTM Booking**: Two parents clicking "Book" on the same 10:00 AM slot at the exact same millisecond would both pass a naive `findFirst` check. Using `updateMany({ where: { id, status: 'OPEN' }, data: { status: 'BOOKED', ... } })` lets PostgreSQL serialize the lock at the row level and cleanly returns `409 Conflict` to the losing request.
2. **PII Masking on Shared PTM Schedules**: When a Parent views `GET /api/ptm/events/:id/slots`, slots booked by *other* parents show `status: 'BOOKED'` with `studentName: null` and `parentName: null`, protecting other families' privacy while still showing availability.
3. **Rate-Limited Public Enquiry Portal (`/apply`)**: Reusing the existing `AdmissionApplication` CRM table means zero data duplication — prospective parents submit enquiries online without an account (throttled to 5/min per IP), and Admin enrolls them through the exact same Phase 2 pipeline.
4. **Two-Way Substitution Clash Detection**: Checks both the substitute teacher's standing weekly `TimetableSlot` schedule AND any other `TimetableSubstitution` already assigned on that exact date before committing.

---

## 4. Manual Verification Checklist

### Step 1 — Apply Migration & Start Servers
```powershell
Set-Location 'd:\Web Dev prac\SMS'
docker compose up -d
pnpm.cmd --filter api exec prisma migrate dev --name phase10_release2b
pnpm.cmd dev
```

### Step 2 — Verify Public Admission Enquiry (`/apply`)
1. Open `http://localhost:3000/apply` in an incognito window (logged out).
2. Enter school code `EDUMANAGE-PK`, click **Lookup School**, fill in applicant & guardian `+92` details, and submit.
3. Log in as **Admin** (`/admin`) → open **Admissions & SIS** and confirm the new applicant appears with status `ENQUIRY`.

### Step 3 — Verify PTM Booking & Moderated Messaging
1. In **Admin Console** → open **PTM & Moderation**, create a PTM Event (`09:00`–`12:00`), and verify slots are auto-generated.
2. Log in as **Parent** (`/parent`) → select the PTM Event and click **Book** on an open slot.
3. Start/reply to a teacher message thread, then in **Admin Console** click **Lock Thread** and confirm further replies are blocked (`403`).
