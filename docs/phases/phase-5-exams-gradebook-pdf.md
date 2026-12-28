# Phase 5 — Examinations, Gradebook & Playwright PDF Report Cards

> **Status:** Code, Unit Tests & Production Builds Complete  
> **Scope:** Configurable Grading Schemes (`GradingScheme`), Exam Terms & Subject Papers (`ExamTerm`, `ExamSubjectPaper`), Assigned-Subject-Teacher Marks Entry (`StudentMark`) with `PRESENT` / `ABSENT (AB)` / `EXEMPT (EX)` & Co-Scholastic support, Marks Lock State Machine (`DRAFT → SUBMITTED → APPROVED → PUBLISHED`), Playwright `1.66.1` HTML → A4 PDF Report Card Generator, Parent-Only Published Results with Anti-IDOR Guard, and upgraded Admin/Teacher/Parent UIs.

---

## 1. End-to-End Marks & Report Card Flow

```mermaid
sequenceDiagram
    actor Teacher as Assigned Teacher (/teacher)
    actor Admin as School Admin (/admin)
    actor Parent as Verified Parent (/parent)
    participant API as ExamsController / ExamsService
    participant PDF as PlaywrightPdfRenderer (Chromium)
    participant DB as PostgreSQL 18 (Prisma 7)

    Teacher->>API: POST /api/exams/papers/:id/marks (validated <= maxMarks, AB/EX)
    API->>DB: Verify TeacherAssignment + workflowStatus === DRAFT -> Upsert StudentMark
    Teacher->>API: PATCH /api/exams/papers/:id/submit
    API->>DB: workflowStatus = SUBMITTED (locks teacher edits) + AuditLog
    Admin->>API: PATCH /api/exams/papers/:id/approve
    Admin->>API: PATCH /api/exams/terms/:termId/publish
    API->>DB: ExamTerm.status = PUBLISHED + lock all papers + AuditLog
    Parent->>API: GET /api/exams/students/:studentId/report-cards (ParentChildGuard)
    API-->>Parent: 200 [Published StudentReportCardDto]
    Parent->>API: GET /api/exams/terms/:termId/students/:studentId/report-card.pdf
    API->>PDF: renderHtmlToPdf(buildReportCardHtml(card))
    PDF-->>Parent: 200 application/pdf (A4 printable report card)
```

---

## 2. Feature → File → Class / Function Map

### Backend (`apps/api`)
| File | Class / Function | Feature It Powers |
|---|---|---|
| `apps/api/prisma/schema.prisma` | `GradingScheme`, `ExamTerm`, `ExamSubjectPaper`, `StudentMark`, `ExamWorkflowStatus`, `MarkStatus` | Multi-tenant exams & gradebook schema (`schoolId` on every table). |
| `apps/api/src/common/pdf/pdf-renderer.adapter.ts` | `PDF_RENDERER`, `PlaywrightPdfRenderer.renderHtmlToPdf()` | Renders HTML/CSS templates to A4 PDFs via headless Chromium (`playwright@1.66.1`), injectable/mockable for fast CI tests. |
| `apps/api/src/modules/exams/report-card.template.ts` | `buildReportCardHtml(card)` | Generates clean, XSS-escaped printable A4 report card HTML (school header, student enrollment, scholastic table with `AB`/`EX` badges, co-scholastic grades, GPA, attendance summary, signature lines). |
| `apps/api/src/modules/exams/exams.service.ts` | `ExamsService`, `resolveGradeBand()` | Grading schemes, exam terms/papers, assigned-teacher verification (`403` + `EXAM_MARKS_UNAUTHORIZED_ATTEMPT`), max-marks validation, `DRAFT → SUBMITTED → APPROVED → PUBLISHED` lock workflow, `EX` denominator exclusion, and Playwright PDF streaming. |
| `apps/api/src/modules/exams/exams.controller.ts` | `/api/exams/*` | Role-scoped endpoints (`ADMIN`, `TEACHER`, and `PARENT` protected by `ParentChildGuard` anti-IDOR). |

### Frontend (`apps/web`)
| File | Component / Feature | Purpose |
|---|---|---|
| `apps/web/src/lib/api-client.ts` | `apiDownloadBlob()` | Authenticated binary/PDF download helper with automatic JWT refresh. |
| `apps/web/src/app/(dashboard)/teacher/page.tsx` | **Gradebook / Marks** tab | Assigned paper selector, numeric + `OK / AB / EX` toggles, Save Draft, and Save & Submit for Approval (locks edits). |
| `apps/web/src/app/(dashboard)/admin/page.tsx` | **Exams & Results** tab | Review Exam Terms & Subject Papers, Approve/Reopen papers, and 1-click Publish Term to Parents. |
| `apps/web/src/app/(dashboard)/parent/page.tsx` | **Published Report Cards** card | Displays published term grades/GPA and 1-tap **Download PDF** button. |

---

## 3. Why Each Pattern & Tool Was Chosen (Phase 5)

- **Playwright HTML → PDF (`playwright@1.66.1`)**: Designing report cards in standard HTML/CSS is dramatically faster and cleaner than imperative coordinate PDF libraries (`pdfkit`), and gives full Unicode/RTL support when Urdu remarks are added in Release 3.
- **Explicit `MarkStatus` (`PRESENT | ABSENT | EXEMPT`)**: In real schools, `EX` (medical exemption) must be excluded from the student's maximum-marks denominator, while `AB` (absent) counts as `0` and displays `AB` rather than a confusing `0`.
- **Marks Lock State Machine (`DRAFT → SUBMITTED → APPROVED → PUBLISHED`)**: Prevents silent grade tampering after teachers submit marks or after report cards are published to parents.

---

## 4. How to Verify Phase 5 Manually

1. **Start Docker Desktop**, apply pending migrations (Phases 3–5), re-seed, and install Playwright Chromium (one-time for PDF rendering):
   ```powershell
   cd "d:\Web Dev prac\SMS"
   docker compose up -d --wait
   pnpm.cmd --filter api exec prisma migrate dev --name phase_3_4_5_attendance_timetable_exams
   pnpm.cmd --filter api exec prisma db seed
   pnpm.cmd --filter api exec playwright install chromium
   pnpm.cmd dev
   ```
2. **Teacher Gradebook (`/teacher` → Gradebook / Marks tab)**:
   - Select `Mid-Term Examination 2026 — Grade 5-A Mathematics`.
   - Enter `92` for `Aarav Khan`, toggle `AB` for `Zoya Ahmed`, click **Save & Submit for Approval** → verify inputs lock in `SUBMITTED` state!
3. **Admin Approval & Publish (`/admin` → Exams & Results tab)**:
   - Click **Approve** on the submitted Mathematics paper, then click **Publish to Parents** on `Mid-Term Examination 2026`.
4. **Parent Report Card & PDF (`/parent` — `+923001112222` + dev console OTP)**:
   - Confirm `Aarav Khan` shows **Published Report Cards (1)** with `92% · Grade A+ (GPA 4.0) · PASS`, and click **Download PDF** to open the A4 Playwright-rendered PDF!
5. **Automated Gates**:
   ```powershell
   pnpm.cmd typecheck
   pnpm.cmd lint
   pnpm.cmd test
   ```
   *Expected*: 0 TypeScript errors, 0 lint errors, and `23 passed` across 10 Vitest suites.
