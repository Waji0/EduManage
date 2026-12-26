# EduManage — Software Requirements Specification (SRS v1.2)

> **Project:** EduManage — Multi-Tenant K-12 School Management System  
> **Version:** 1.2 (Locked Baseline)  
> **Target Region:** Pakistan (`Asia/Karachi`, `PKR`, `+92` E.164 phone format) — globally extensible  
> **Payment Gateway:** Stripe (v1) via pluggable `PaymentGatewayAdapter`  
> **Standard:** IEEE Std 830-1998 (adapted) | **Prioritization:** MoSCoW (M / S / C / W)

---

## 1. Introduction

**1.1 Purpose.** Defines functional and non-functional requirements for EduManage v1.0 (MVP) through Release 3 (AI).  
**1.2 Scope.** Automates school setup, admissions, student records, attendance, timetable, daily homework/diary, examinations, fee collection, and parent communication for K-12 schools with Day-1 multi-tenant `schoolId` isolation.  
**1.3 Exclusions (Won't Have).** Full double-entry corporate accounting ERP, built-in video conferencing, proprietary payment gateway, biometric/face-recognition attendance in v1, autonomous AI grading without teacher review, exam proctoring, social feeds, blockchain certificates.

---

## 2. User Classes & Authorization Model

### 2.1 Four Core Roles (No Student Login in v1)
| Role | Acts On Behalf Of | Authentication | Data Scope |
|---|---|---|---|
| **ADMIN** | School leadership / office | Email + Password (Argon2id) + **TOTP MFA** | Entire school (`schoolId`) |
| **TEACHER** | Assigned classes / subjects | Email + Password (Argon2id) | Assigned classes (Class Teacher) / subjects (Subject Teacher) |
| **ACCOUNTANT** | Fee & billing office | Email + Password (Argon2id) + **TOTP MFA** | Finance + student billing fields only (no marks/medical flags) |
| **PARENT** | Verified children | **Passwordless Phone (`+92`) + Redis OTP** | Strictly verified children only |

### 2.2 Three-Layer Server-Side Authorization
Every API request is validated server-side across three layers:
1. **Tenant Isolation (`schoolId`)**: Automatically enforced via Prisma Client Extension + JWT tenant claim.
2. **Role Guard (RBAC)**: Verifies whether the user's role may invoke the action at all.
3. **Relationship Guard (Anti-IDOR)**:
   - `PARENT` queries MUST join through `guardianships` where `status = 'VERIFIED'`. Cross-parent requests return `404` (never leaking record existence) and are audit-logged.
   - `TEACHER` queries MUST verify `teacher_assignments` (distinguishing Class Teacher vs. Subject Teacher).
   - `ACCOUNTANT` responses apply field-level allowlists (excluding medical flags, grades, and disciplinary notes).

---

## 3. Functional Requirements Summary

### 3.1 Authentication, Guardianships & Audit (`AUTH` / `SYS`)
- **FR-AU-01 (M)**: 4-role authentication (`ADMIN`, `TEACHER`, `ACCOUNTANT`, `PARENT`); short-lived JWT access tokens (≤15 min) + rotating HttpOnly refresh cookies.
- **FR-AU-02 (M)**: TOTP MFA required for `ADMIN` and `ACCOUNTANT`.
- **FR-AU-03 (M)**: Passwordless `+92` Phone + OTP login for `PARENT` backed by Redis TTL with rate limiting & lockout.
- **FR-AU-04 (M)**: Multi-child `guardianships` verified/granted/revoked by Admin; unverified parents see pending state only.
- **FR-AU-05 (M)**: Admin-assisted parent phone-number recovery flow with immutable audit trail.
- **FR-AU-06 (M)**: Timestamped parental consent log (privacy compliance).
- **FR-SY-01 (M)**: Immutable `AuditLog` recording actor, role, `schoolId`, entity, action, before/after JSON diff, IP, and timestamp.

### 3.2 School Setup, Calendar & SIS (`SIS`)
- **FR-SI-01 (M)**: Academic years, classes/sections (capacity limits), subjects (core & elective), and working-day/holiday/half-day calendar.
- **FR-SI-02 (M)**: Staff directory and explicit **Class Teacher (Homeroom)** vs. **Subject Teacher** assignments.
- **FR-SI-03 (M)**: Admissions workflow (`ENQUIRY → APPLIED → VERIFIED → ENROLLED`) with auto roll-number generation.
- **FR-SI-04 (M)**: Immutable `StudentEnrollment(studentId, academicYearId, classSectionId, rollNo, status)` preserving historical records across promotions and transfers.
- **FR-SI-05 (M)**: Student profile with emergency contacts, authorized pickup list, medical/allergy alert badges (hidden from Accountant), and private signed-URL document uploads.
- **FR-SI-06 (M)**: Dry-run validated CSV bulk import for students/staff with row-level error reporting.

### 3.3 Attendance & Notifications (`ATT` / `COM`)
- **FR-AT-01 (M)**: Daily & period-wise attendance marking (≤3 taps for a full class) guarded against non-working days/holidays.
- **FR-AT-02 (M)**: Same-day edit window for assigned teacher; later edits or substitute overrides audited.
- **FR-AT-03 (M)**: Async guardian absence alerts via BullMQ worker (<15 min) with per-delivery logs.
- **FR-AT-04 (M)**: Monthly attendance percentage & configurable defaulter (<75%) reports.

### 3.4 Timetable & Daily Homework / Diary (`TT` / `HW`)
- **FR-TT-01 (M)**: Class, teacher, and room timetable builder with server-side clash detection.
- **FR-HW-01 (M — Added in v1.2)**: Lightweight **Daily Homework / Diary** feed posted by teachers per class/subject (with due date & optional private attachment) and displayed on the Parent PWA home screen.

### 3.5 Examinations & Gradebook (`EXAM`)
- **FR-EX-01 (M)**: Exam schedules, terms, cumulative term weightages, configurable grading bands, elective & co-scholastic subjects.
- **FR-EX-02 (M)**: Subject-teacher-only marks entry with max-marks validation and `AB` (Absent) / `EX` (Exempt) flags distinct from `0`.
- **FR-EX-03 (M)**: Marks lock workflow (`DRAFT → SUBMITTED → APPROVED → PUBLISHED`).
- **FR-EX-04 (M)**: Playwright HTML→PDF report-card generation published exclusively to verified parents.

### 3.6 Fees, Immutable Ledger & Payments (`FEE`)
- **FR-FE-01 (M)**: Itemized fee heads (Tuition, Exam, Lab, Transport, Late Fine), class/term structures, sibling discounts, late-fee rules, and concessions (`ACCOUNTANT` drafts → `ADMIN` approves).
- **FR-FE-02 (M)**: Immutable financial ledger with sequential tamper-evident receipt numbers, credit notes/reversals, and dues aging.
- **FR-FE-03 (M)**: Pluggable `PaymentGatewayAdapter` (Stripe in v1) with webhook signature verification, idempotent reconciliation, and combined multi-child parent checkout.
- **FR-FE-04 (M)**: Offline cash/cheque/bank receipt recording and BullMQ scheduled fee reminders.

### 3.7 Communication, Dashboards & Exports (`COM` / `RPT`)
- **FR-CO-01 (M)**: Role/class-scoped notices with attachments + high-priority **Emergency Broadcast** mode.
- **FR-RP-01 (M)**: Role-specific dashboards (including mobile-first Parent PWA home with multi-child switcher) + PDF & ExcelJS exports.

### 3.8 Release 2 (Should Have) & Release 3 (AI)
- **R2**: Academic year rollover & promotion engine, TC/bonafide/ID card PDFs, parent leave applications, behavioral/merit log, staff HR/substitutions, transport/library, moderated 1:1 messaging, local Pakistan gateways (PayFast/JazzCash/EasyPaisa), SaaS usage metering.
- **R3 (AI)**: PII-redacted LLM proxy (mandatory), Early-Warning At-Risk Predictor, `pgvector` RAG Parent Chatbot, Report-Card Remark Drafter, Weekly Parent Digest, Voice-to-Action Teacher Assistant, AI Substitute Suggester, OCR Admission Intake, Multilingual Notice Translator (English/Urdu RTL), Safe NL Analytics.

---

## 4. Non-Functional Requirements
- **Performance**: p95 API latency < 500 ms; mobile dashboards < 2.5 s on 4G.
- **Security**: Argon2id hashing, TLS 1.2+, signed URLs, Helmet headers, Redis rate limiting, immutable audit logs, zero PII sent raw to third-party LLMs.
- **Reliability**: Automated daily Postgres backups, RPO ≤ 24 h, RTO ≤ 4 h, quarterly restore drill.
- **Quality**: TypeScript `strict: true` (zero TS errors gate), automated anti-IDOR & financial ledger tests, CI on every push.
