# Phase 2 — School Setup, Academic Calendar & Student Information System (SIS)

> **Status:** Complete & Verified  
> **Scope:** Academic Years, Working-Day / Holiday Calendar, Classes & Sections (with capacity limits), Core/Elective/Co-Scholastic Subjects, Staff Directory, Class Teacher vs. Subject Teacher Assignments, Admissions Pipeline (`ENQUIRY → ENROLLED` atomic transaction), Immutable `StudentEnrollment` History, Field-Level Accountant Scoping, Dry-Run Validated CSV Bulk Import (`csv-parse@7.0.3`), Private Signed-URL Document Storage (`LocalPrivateStorageAdapter`), and upgraded Admin/Teacher/Parent/Accountant UIs.

---

## 1. End-to-End Flows

### A. Atomic Admission Enrollment Flow
```mermaid
sequenceDiagram
    actor Admin
    participant Web as Next.js (/admin)
    participant API as SisController / SisService
    participant DB as PostgreSQL 18 (Prisma $transaction)
    participant Audit as AuditService

    Admin->>Web: Click "Enroll Now" on Verified Applicant
    Web->>API: POST /api/sis/admissions/:id/enroll { classSectionId }
    API->>DB: Verify section enrolledCount < capacity
    API->>DB: BEGIN TRANSACTION
    DB->>DB: Generate admissionNo + next rollNumber
    DB->>DB: Create Student + StudentEnrollment(ENROLLED)
    DB->>DB: Find or create PARENT User (+92 phone)
    DB->>DB: Upsert Guardianship(status='VERIFIED')
    DB->>DB: Mark AdmissionApplication status='ENROLLED'
    DB-->>API: COMMIT
    API->>Audit: Record ADMISSION_ENROLLED
    API-->>Web: 201 Created { student, enrollment, parentId }
```

### B. Private Signed-URL Document Flow
```mermaid
sequenceDiagram
    actor Parent as Verified Parent
    participant API as SisController + ParentChildGuard
    participant Storage as LocalPrivateStorageAdapter
    participant DocCtrl as DocumentsController

    Parent->>API: GET /api/sis/students/:studentId/documents (Bearer JWT)
    API->>API: ParentChildGuard verifies Guardianship(VERIFIED)
    API->>Storage: createSignedDownloadUrl(docId, 300s) -> HMAC-SHA256
    API-->>Parent: 200 [{ title, signedDownloadUrl }]
    Parent->>DocCtrl: GET /api/documents/:id/download?exp=...&sig=...
    DocCtrl->>Storage: verifySignedDownload(id, exp, sig) (timingSafeEqual)
    Storage-->>DocCtrl: Valid -> Read file from .private-storage/<schoolId>/
    DocCtrl-->>Parent: 200 Stream (Cache-Control: private, no-store)
```

---

## 2. Feature → File → Class / Function Map

### Backend (`apps/api`)
| File | Class / Function | Feature It Powers |
|---|---|---|
| `apps/api/prisma/schema.prisma` | `AcademicYear`, `SchoolCalendarEvent`, `ClassSection`, `Subject`, `StaffProfile`, `TeacherAssignment`, `AdmissionApplication`, `StudentEnrollment`, `StudentDocument` | Multi-tenant academic & SIS relational schema (`schoolId` on every table). |
| `apps/api/src/prisma/prisma.service.ts` | `TENANT_MODELS` + `forSchool(schoolId)` | Automatically scopes every Phase 2 query/write to the authenticated user's `schoolId`. |
| `apps/api/src/common/storage/storage.adapter.ts` | `LocalPrivateStorageAdapter` (`putObject`, `readObject`, `createSignedDownloadUrl`, `verifySignedDownload`) | Stores uploaded files outside any public web directory and signs 5-minute HMAC-SHA256 download URLs (`timingSafeEqual`). |
| `apps/api/src/modules/school-setup/school-setup.service.ts` | `SchoolSetupService` (`createAcademicYear`, `setCurrentAcademicYear`, `createCalendarEvent`, `createClassSection`, `createSubject`, `createStaff`, `createTeacherAssignment`) | School configuration, holiday calendar, section capacity metadata, staff creation (Argon2id), and Class vs. Subject teacher assignments. |
| `apps/api/src/modules/sis/sis.service.ts` | `SisService` (`formatStudentForRole`, `enrollAdmission`, `listStudents`, `getStudent`, `updateStudentProfile`, `enrollStudent`, `importStudentsCsv`, `uploadDocument`, `downloadSignedDocument`) | Role-scoped student access (Accountant field stripping, Teacher class filtering, Parent verified-child guard), atomic admission enrollment, dry-run CSV validation/import, and private document handling. |
| `apps/api/src/modules/sis/sis.controller.ts` | `/api/sis/*` | REST endpoints including `FileInterceptor` + `ParseFilePipe` for CSV import (max 2MB) and private student documents (PDF/PNG/JPEG, max 5MB). |
| `apps/api/src/modules/sis/documents.controller.ts` | `GET /api/documents/:id/download` | Streams private documents after verifying HMAC signature & expiry. |

### Frontend (`apps/web`)
| File | Component / Function | Feature It Powers |
|---|---|---|
| `apps/web/src/lib/api-client.ts` | `apiUpload()` | Multipart `FormData` upload helper with automatic JWT refresh. |
| `apps/web/src/app/(dashboard)/admin/page.tsx` | 5-tab Admin Console | Admissions Pipeline (1-click Enroll), Student Directory (medical badges), Dry-Run/Commit CSV Importer, Classes/Calendar/Subjects Setup, Staff & Teacher Assignments, Guardianships, Audit Log. |
| `apps/web/src/app/(dashboard)/teacher/page.tsx` | `TeacherDashboardPage` | Displays assigned Class/Subject badges and strictly scoped class roster with medical alerts. |
| `apps/web/src/app/(dashboard)/parent/page.tsx` | `ParentDashboardPage` | Multi-child switcher displaying Grade/Section/Roll #, medical flags, emergency contacts, and clickable 5-minute signed document links. |
| `apps/web/src/app/(dashboard)/accountant/page.tsx` | `AccountantDashboardPage` | Billing-only student directory proving `medicalFlags` and `authorizedPickups` are stripped server-side. |

---

## 3. Why Each Pattern & Tool Was Chosen (Phase 2)

- **Immutable `StudentEnrollment` Table (instead of `classSectionId` on `Student`)**: Preserves every student's class, section, and roll number per academic year. When Phase 9 promotes students to `2027-2028`, all `2026-2027` attendance, report cards, and fee receipts remain historically accurate.
- **Explicit `CLASS_TEACHER` vs. `SUBJECT_TEACHER` (`TeacherAssignment`)**: Enforces real school boundaries — only the Class Teacher takes daily homeroom attendance (Phase 3), while Subject Teachers enter marks for their specific subject (Phase 5).
- **Field-Level Allowlist for `ACCOUNTANT`**: Prevents finance staff from viewing sensitive minors' medical conditions or authorized pickup CNICs while still giving them class/section info needed for fee billing.
- **`csv-parse@7.0.3` + Dry-Run Mode (`?dryRun=true`)**: Schools almost always have typos in legacy spreadsheets (duplicate admission numbers, bad phone formats, misspelled sections). Dry-run mode reports every row/field error before touching PostgreSQL, then commits atomically when clean.
- **Pluggable `STORAGE_ADAPTER` + HMAC Signed URLs**: Keeps minors' birth certificates and marksheets out of public folders with zero cloud credentials required in local dev, while allowing a 1-file swap to Cloudflare R2 / AWS S3 in production.

---

## 4. How to Verify Phase 2 Manually

Run `pnpm.cmd dev` from `d:\Web Dev prac\SMS`:

1. **Admin Console (`/admin` — `admin@demo.edu.pk` / `Admin@12345!` + TOTP MFA)**:
   - **Admissions & SIS tab**: Click **Enroll Now** on `Hamza Raza` → verify he moves to `ENROLLED`, appears in the Student Directory as `ADM-004` (`Grade 5 - A`, Roll #3), and his guardian appears in the **Guardianships** tab as `VERIFIED`.
   - **CSV Bulk Import**: Create a small `.csv` file with header `admissionNo,fullName,gradeName,sectionName,guardianName,guardianPhone` and 2 rows (1 valid, 1 with bad phone `03001234567`). Click **Validate (Dry Run)** → confirm exact row error is shown and `Imported: 0`. Fix the phone to `+923001234567` → Dry Run shows `Errors: 0` → click **Commit Import**!
   - **School Setup & Calendar tab**: Add a new class (e.g. `Grade 6 - A`) and a new holiday (e.g. `2026-12-25 Quaid-e-Azam Day`) and verify both persist after refresh.
2. **Teacher Workspace (`/teacher` — `teacher@demo.edu.pk` / `Teacher@12345!`)**:
   - Confirm you see **only** `Grade 5 - A` students (`Aarav Khan`, `Zoya Ahmed`, plus newly enrolled `Hamza Raza` — NOT `Hina Khan` in `Grade 5 - B`) and see `Aarav Khan`'s red `Peanut Allergy (carry EpiPen)` badge.
3. **Accountant Workspace (`/accountant` — `accountant@demo.edu.pk` / `Accountant@12345!` + TOTP MFA)**:
   - Confirm you see the Student Billing Directory and verify in browser DevTools Network tab (`GET /api/sis/students`) that `medicalFlags` and `authorizedPickups` are **not present** in the JSON payload.
4. **Parent Portal (`/parent` — `+923001112222` + dev console OTP)**:
   - Confirm `Aarav Khan` displays `Grade 5 - A (Roll #1, 2026-2027)`, `Peanut Allergy` alert, and emergency contact details.
5. **Run Automated Quality Gates**:
   ```powershell
   pnpm.cmd typecheck
   pnpm.cmd lint
   pnpm.cmd test
   ```
   *Expected*: 0 TypeScript errors, 0 lint errors, and `12 passed` across 6 Vitest suites.
