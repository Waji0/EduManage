# Phase 9 (Release 2A) — Promotions, Official Certificates/ID Cards, Student Leaves & Profile Corrections

> **Status:** Complete (Verified via `typecheck`, `lint`, 19/19 Vitest suites / 40 tests, `api build`, `web build`)
> **SRS Coverage:** FR-SI-05, FR-SI-06, FR-AT-05, FR-SI-08

---

## 1. End-to-End Architecture & Workflow

```mermaid
flowchart TD
    Admin["School Admin"] -->|"POST /api/promotions/execute"| Promo["PromotionsService (Atomic $transaction)"]
    Promo -->|"Capacity check + Auto roll # + AuditLog"| DB[("PostgreSQL (StudentEnrollment, Student)")]

    Admin -->|"POST /api/certificates (BONAFIDE / TRANSFER / ID_CARD)"| Cert["CertificatesService"]
    Cert -->|"If TC + markAsTransferred"| DB
    Cert -->|"GET /api/certificates/:id/pdf (QRCode + Playwright)"| PDF["School-Branded A4 PDF / QR ID Card"]

    Parent["Verified Parent"] -->|"POST /api/leaves/students/:id (ParentChildGuard)"| Leave["LeavesService"]
    Leave -->|"PATCH /api/leaves/:id/review (Class Teacher / Admin)"| Notif["BullMQ Parent Decision Alert"]

    Parent -->|"POST /api/profile-corrections/students/:id (ParentChildGuard)"| Corr["ProfileCorrectionsService"]
    Corr -->|"PATCH /api/profile-corrections/:id/review (Admin)"| DB
```

---

## 2. Feature → File → Class / Function Map

| Feature | File | Key Classes / Functions |
|---|---|---|
| **Shared Phase 9 Contracts** | `packages/shared/src/index.ts` | `ExecutePromotionSchema`, `IssueCertificateSchema`, `CreateLeaveRequestSchema`, `CreateProfileCorrectionSchema`, `ReviewRequestSchema`, DTOs |
| **Database Schema & Tenant Scoping** | `apps/api/prisma/schema.prisma`, `apps/api/src/prisma/prisma.service.ts` | Added `StudentCertificate`, `StudentLeaveRequest`, `ProfileCorrectionRequest` and registered all three in `TENANT_MODELS` |
| **Academic Rollover & Promotion Engine** | `apps/api/src/modules/promotions/promotions.service.ts`, `promotions.controller.ts` | `PromotionsService.listCandidates`, `executePromotion` (atomic `$transaction`: capacity check, `PROMOTED | DETAINED | GRADUATED`, auto sequential roll numbers, `STUDENTS_PROMOTED` audit log) |
| **Official Certificates & QR ID Cards** | `apps/api/src/modules/certificates/certificates.service.ts`, `certificates.controller.ts` | `CertificatesService.issue` (auto serial `BON/TC/ID-YYYY-NNNN`, optional atomic `TRANSFERRED` transition), `list`, `renderPdf` (Playwright A4 PDF + `qrcode` data URI for Student ID Cards) |
| **Student Leave Applications** | `apps/api/src/modules/leaves/leaves.service.ts`, `leaves.controller.ts` | `LeavesService.create` (protected by `ParentChildGuard`), `list` (role/homeroom-scoped), `review` (enforces assigned `CLASS_TEACHER` or `ADMIN`, notifies parent via BullMQ) |
| **Parent Profile Correction Queue** | `apps/api/src/modules/profile-corrections/profile-corrections.service.ts`, `profile-corrections.controller.ts` | `ProfileCorrectionsService.create` (`ParentChildGuard`), `list`, `review` (Admin-only atomic `Student` update with before/after `AuditLog` diff) |
| **Frontend Dashboards** | `apps/web/src/app/(dashboard)/admin/page.tsx`, `teacher/page.tsx`, `parent/page.tsx` | Admin: **Certificates & IDs** + **Leaves & Corrections** tabs; Teacher: **Leave Requests** tab; Parent: **Leave Applications** + **Request Profile Correction** cards |
| **Unit Tests** | `promotions.service.spec.ts`, `certificates.service.spec.ts`, `leaves.service.spec.ts`, `profile-corrections.service.spec.ts` | Capacity guard, graduation audit, TC status transition, homeroom teacher `403` isolation, atomic correction before/after diff |

---

## 3. Why These Patterns Were Chosen

1. **Atomic `$transaction` for Promotions & Transfer Certificates**: Rollover touches dozens of enrollment rows at once and TC issuance changes both `Student.status` and `StudentEnrollment.status`. Wrapping them in `prisma.$transaction` guarantees partial failures never leave a student enrolled in two years or half-transferred.
2. **Reusing `PlaywrightPdfRenderer` + `qrcode`**: Zero new runtime dependencies — the same Chromium PDF pipeline that renders Report Cards (Phase 5) and Fee Receipts (Phase 6) now renders school-branded Bonafide/TC certificates and scannable QR Student ID Cards.
3. **Homeroom-Only Leave Approval (`CLASS_TEACHER`)**: Enforces real school governance — a Math subject teacher cannot approve full-day medical leave for another teacher's homeroom student (`403 Forbidden`), while Admin retains full school-wide oversight.
4. **Approval Queue for Parent Corrections**: Parents never mutate `Student` directly; every requested change is queued, inspected by Admin, and applied with an immutable before/after `AuditLog` snapshot.

---

## 4. Manual Verification Checklist

### Step 1 — Apply Migration & Run Dev Servers
```powershell
Set-Location 'd:\Web Dev prac\SMS'
docker compose up -d
pnpm.cmd --filter api exec prisma migrate dev --name phase9_release2a
pnpm.cmd dev
```

### Step 2 — Verify Leave Workflow & Profile Correction Queue
1. Log in as **Parent** (`/parent`) → submit a **Leave Application** and a **Profile Correction** (e.g., medical/allergy note) for your verified child.
2. Log in as **Teacher** (`/teacher`) → open **Leave Requests** tab and click **Approve**. Confirm the Parent portal now shows `APPROVED`.
3. Log in as **Admin** (`/admin`) → open **Leaves & Corrections** tab and click **Approve** on the profile correction. Verify the Student record updates and `PROFILE_CORRECTION_APPROVED` appears in **Audit Log**.

### Step 3 — Verify Certificates & QR Student ID Cards
1. In **Admin Console** → open **Certificates & IDs** tab.
2. Issue a **Bonafide Certificate** and a **Student ID Card (with QR)**, then click **Download PDF** on each to confirm school branding, serial number (`BON-...`, `ID-...`), and scannable QR code.
3. Test `POST /api/promotions/execute` via Swagger (`/api/docs`) to promote a test student into a new academic year section.
