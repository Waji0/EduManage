# Phase 7 — Notices, Emergency Broadcast, Role Dashboards & Excel/PDF Exports

> **Status:** Complete (Verified via `typecheck`, `lint`, 13/13 Vitest suites / 30 tests, `api build`, `web build`)
> **SRS Coverage:** FR-CO-01, FR-CO-02, FR-RP-01, FR-RP-02, FR-SY-03

---

## 1. End-to-End Architecture & Data Flow

```mermaid
flowchart TD
    A["Admin / Teacher / Accountant"] -->|"POST /api/notices (optional PDF/image)"| B["NoticesController + NoticesService"]
    B -->|"Enforce EMERGENCY = ADMIN only"| C[("PostgreSQL (Notice, NoticeAcknowledgement)")]
    B -->|"If HIGH or EMERGENCY"| D["NotificationsService.queueNoticeBroadcast()"]
    D -->|"BullMQ Fan-Out Jobs"| E[("Redis 8 Queue")]
    E -->|"NotificationProcessor WorkerHost"| F["IN_APP + SMS (+92) + Email Logs"]
    F --> G["Parent Portal: Red Emergency Banner + 1-Tap Acknowledge"]
    G -->|"POST /api/notices/:id/acknowledge"| C

    H["Admin / Accountant / Teacher"] -->|"GET /api/reports/export/*.xlsx or .pdf"| I["ReportsController + ReportsService"]
    I -->|"ExcelJS Workbook"| J["Downloadable .xlsx (Accountant strips Medical Flags)"]
    I -->|"PlaywrightPdfRenderer"| K["Printable A4 .pdf Summary"]
    H -->|"GET /api/reports/dashboard"| I
    I -->|"Live SQL Aggregations"| L["Executive & Role KPI Cards"]
    A -->|"PATCH /api/school-settings"| M["School Branding & Thresholds (Audited)"]
```

---

## 2. Feature → File → Class / Function Map

| Feature | File | Key Classes / Functions |
|---|---|---|
| **Shared Phase 7 Contracts** | `packages/shared/src/index.ts` | `NoticePrioritySchema`, `NoticeAudienceSchema`, `CreateNoticeSchema`, `UpdateSchoolSettingsSchema`, `NoticeDto`, `SchoolSettingsDto`, `RoleDashboardDto` |
| **Database Schema & Tenant Isolation** | `apps/api/prisma/schema.prisma`, `apps/api/src/prisma/prisma.service.ts` | Extended `School` (`address`, `phone`, `email`, `motto`, `attendanceDefaulterThreshold`, `primaryColor`); added `Notice`, `NoticeAcknowledgement` to `TENANT_MODELS` |
| **Notices & Emergency Broadcast API** | `apps/api/src/modules/notices/notices.service.ts`, `notices.controller.ts` | `NoticesService.create` (RBAC: `EMERGENCY` is Admin-only; Teachers restricted to assigned `CLASS_SECTION`; triggers BullMQ fan-out for `HIGH`/`EMERGENCY`), `listForUser` (role/class-scoped), `acknowledge`, `delete`, `downloadSignedAttachment` |
| **BullMQ Broadcast Fan-Out** | `apps/api/src/modules/notifications/notifications.service.ts` | `NotificationsService.queueNoticeBroadcast(...)` — enqueues `IN_APP`, `SMS` (if phone present), and `EMAIL` (if email present) jobs per recipient |
| **Role Dashboards, Exports & Settings API** | `apps/api/src/modules/reports/reports.service.ts`, `reports.controller.ts` | `ReportsService.getDashboard` (Admin/Accountant/Teacher/Parent KPIs), `exportFeesExcel`, `exportFeesPdf`, `exportAttendanceExcel`, `exportStudentsExcel` (field-level stripping of `Medical Flags` for Accountant), `getSchoolSettings`, `updateSchoolSettings` |
| **Admin Console Upgrades** | `apps/web/src/app/(dashboard)/admin/page.tsx` | Executive KPI Banner, 1-click `.xlsx`/`.pdf` Export buttons, **Notices & Broadcast** tab, **School Settings** tab |
| **Parent Portal Upgrades** | `apps/web/src/app/(dashboard)/parent/page.tsx` | Top red **Emergency Broadcast Banner** with 1-tap `Acknowledge`, **School Notices & Circulars** card with signed attachment links |
| **Teacher & Accountant Upgrades** | `apps/web/src/app/(dashboard)/teacher/page.tsx`, `accountant/page.tsx` | Teacher: 1-click Attendance `.xlsx` export + **Notices** tab (post class notice); Accountant: 1-click `Fees .xlsx`, `Fees .pdf`, and `Billing Roster .xlsx` exports |
| **Unit Tests** | `apps/api/src/modules/notices/notices.service.spec.ts`, `apps/api/src/modules/reports/reports.service.spec.ts` | Verifies Teacher blocked from `EMERGENCY` (`403`), Admin `EMERGENCY` triggers BullMQ fan-out, `.xlsx` ZIP magic bytes & PKR conversion, and Accountant `Medical Flags` column stripping |

---

## 3. Why These Technologies & Patterns Were Chosen

1. **ExcelJS (`exceljs@4.4.0`) for `.xlsx` Exports**: Pure-TypeScript workbook builder with zero native C++ bindings (runs reliably on Windows and Linux Docker containers), supports styled header rows and numeric currency columns so school accountants can immediately run `=SUM(...)` in Excel without parsing `"PKR 12,000"` strings.
2. **Reusing BullMQ (`NotificationProcessor`) for Emergency Broadcasts**: Sending SMS/Email alerts to 500+ parents synchronously inside `POST /api/notices` would time out HTTP requests. Fanning out via `queueNoticeBroadcast()` returns the HTTP response in milliseconds while BullMQ retries failed deliveries in the background and logs every attempt to `NotificationDeliveryLog`.
3. **Playwright HTML→PDF Reuse for Financial Summaries**: Using the existing `PlaywrightPdfRenderer` guarantees pixel-perfect A4 printable reports with school branding, consistent with Report Cards (Phase 5) and Fee Receipts (Phase 6).
4. **Field-Level Privacy in Exports (`exportStudentsExcel`)**: Enforces the SRS v1.1 rule that Accountants only see billing-relevant columns (`Adm No`, `Full Name`, `Class`, `Roll #`, `Status`) and never receive `Medical Flags`, matching `SisService.listStudents` privacy boundaries.
5. **Explicit Acknowledgement Tracking (`NoticeAcknowledgement`)**: Composite unique key `(noticeId, userId)` allows idempotent 1-tap acknowledgements on the Parent Portal and gives the Principal real-time proof of how many parents read an emergency circular.

---

## 4. Manual Verification Checklist

### Step 1 — Start Docker Desktop & Apply Combined Migrations (Phases 3–7)
If Docker Desktop was paused during Phases 3–7, start Docker Desktop and run:
```powershell
Set-Location 'd:\Web Dev prac\SMS'
docker compose up -d
pnpm.cmd --filter api exec prisma migrate dev --name phase3_to_7_mvp_complete
pnpm.cmd --filter api exec prisma db seed
pnpm.cmd dev
```

### Step 2 — Verify Admin Console (`http://localhost:3000/admin`)
1. Log in as Admin (`admin@edumanage.pk` + TOTP MFA).
2. Confirm the **Executive KPI Strip** displays live Active Students, Today's Attendance %, Fees Collected (PKR), Outstanding Dues (PKR), and Pending Guardianships.
3. Click **Fees .xlsx**, **Fees .pdf**, **Attendance .xlsx**, and **Students .xlsx** — verify each file downloads cleanly and opens in Excel / PDF viewer.
4. Open the **Notices & Broadcast** tab, publish an `EMERGENCY` notice to `ALL` (e.g., *"Rain Holiday Tomorrow"*), and verify the success banner reports queued BullMQ alerts.
5. Open **School Settings**, update the school motto or defaulter threshold, click **Save School Settings**, and verify the update persists after reload and appears in **Audit Log**.

### Step 3 — Verify Parent Portal (`http://localhost:3000/parent`)
1. Log in as Parent via `+92` Phone OTP.
2. Verify the red **EMERGENCY BROADCAST** banner appears immediately at the top of the screen.
3. Click **Acknowledge** — verify the banner clears and the notice shows **Acknowledged** in the **School Notices & Circulars** card (and the Admin's acknowledgement counter increments).

### Step 4 — Verify Teacher & Accountant Dashboards
1. Log in as Teacher (`/teacher`) → open **Monthly & Defaulters** and click **Export .xlsx**; open **Notices** and post a class-scoped notice.
2. Log in as Accountant (`/accountant`) → click **Billing Roster .xlsx** and open it in Excel to confirm the `Medical Flags` column is **omitted**.
