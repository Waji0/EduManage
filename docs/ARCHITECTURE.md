# EduManage — Living Architecture Guide

> This document explains **what** technologies and patterns power EduManage, **why** each was chosen over alternatives, and **how** the pieces fit together. It is updated at the end of every development phase alongside detailed phase docs in `docs/phases/`.

---

## 1. System Topology

```mermaid
flowchart LR
    subgraph Client["Frontend (Port 3000)"]
        Web["Next.js 16 (App Router, React 19)<br/>Tailwind v4 + shadcn/ui"]
    end

    subgraph Shared["Workspace Contracts"]
        Pkg["@edumanage/shared<br/>Zod Schemas + Role Types"]
    end

    subgraph Backend["Modular Monolith API (Port 4000)"]
        API["NestJS 12 (ESM, Strict TS)<br/>Swagger /api/docs + Guards"]
        Queue["BullMQ Workers (Phase 3+)<br/>Async Alerts, Reminders, PDFs"]
    end

    subgraph Infra["Local Docker / Cloud Infra"]
        PG["PostgreSQL 18 + pgvector<br/>(Prisma 7 + @prisma/adapter-pg)"]
        Redis["Redis 8<br/>(OTP TTL, Rate Limits, Queues)"]
    end

    Web <-->|REST JSON| API
    Pkg -.-> Web
    Pkg -.-> API
    API <--> PG
    API <--> Redis
    API --> Queue
    Queue <--> Redis
    Queue <--> PG
```

---

## 2. Why Each Technology Is Used

### Monorepo & Tooling
- **pnpm Workspaces (`pnpm-workspace.yaml`)**: Keeps `apps/api`, `apps/web`, and `packages/shared` in a single repository with fast, disk-efficient hard-linked installs and strict dependency boundaries.
- **`packages/shared` (`@edumanage/shared` + Zod)**: Single source of truth for validation schemas, `Role` enums, and response contracts shared by NestJS and Next.js so frontend and backend types never drift.
- **GitHub Actions CI (`.github/workflows/ci.yml`)**: Automatically runs `prisma generate`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` on every push/PR so regressions are caught immediately.

### Frontend (`apps/web`)
- **Next.js 16 (App Router, Turbopack, React 19, `proxy.ts`)**:
  - **Why**: Parents primarily access EduManage on budget Android smartphones over mobile networks. Next.js Server Components & SSR minimize client JavaScript, App Router cleanly isolates role-based layouts (`/admin`, `/teacher`, `/accountant`, `/parent`), `proxy.ts` handles network-boundary route checks, and Turbopack provides near-instant local builds.
- **Tailwind CSS v4 + shadcn/ui**:
  - **Why**: Utility-first CSS with zero runtime overhead, paired with accessible Radix-based components copied directly into `src/components/ui` so we own 100% of the markup and styling.

### Backend (`apps/api`)
- **NestJS 12 (Native ESM, TypeScript `strict: true`, Vitest)**:
  - **Why**: A School ERP has 10+ distinct domains (Auth, SIS, Attendance, Timetable, Homework, Exams, Fees, Notices, Reports, Audit). NestJS enforces clean modular boundaries, Dependency Injection (making security guards and payment/SMS adapters easy to test and swap), and built-in OpenAPI/Swagger generation (`@nestjs/swagger`). A **modular monolith** gives clean architecture without the deployment complexity of microservices.
- **@nestjs/swagger (`/api/docs`)**:
  - **Why**: Gives live, interactive API documentation out of the box so every endpoint can be inspected and manually tested in the browser without external tools.

### Data & Async Infrastructure
- **PostgreSQL 18 (Docker `postgres:18-alpine`)**:
  - **Why**: Student enrollments, guardianships, exam marks, and fee ledgers are strictly relational and require ACID transactions, foreign keys, and unique constraints. Postgres also supports `pgvector` for Release 3 AI RAG without adding a second database.
- **Prisma 7 (`prisma.config.ts` + `@prisma/adapter-pg` + `pg`)**:
  - **Why**: Generates end-to-end type-safe database queries from `schema.prisma`, tracks schema changes via SQL migrations, supports Prisma Client Extensions for automatic Day-1 `schoolId` multi-tenant isolation, and Prisma 7's pure-TS client with `@prisma/adapter-pg` removes legacy Rust binary overhead.
- **Redis 8 (Docker `redis:8-alpine`) + BullMQ (Phase 3+)**:
  - **Why**:
    - **Redis** stores short-lived Parent OTP codes with automatic TTL expiration and handles sub-millisecond rate-limiting/lockout counters.
    - **BullMQ** (built on Redis) processes slow/external jobs asynchronously (absence SMS/WhatsApp alerts, bulk report-card PDFs, scheduled fee reminders) with automatic retries and backoff. We chose **BullMQ over RabbitMQ** because it runs on the Redis instance we already need for OTPs and rate limits — avoiding an extra message-broker cluster to operate — while easily handling thousands of jobs per second.

### Pluggable External Adapters (Upcoming Phases)
- **Payments (Phase 6 — Stripe via `PaymentGatewayAdapter`)**: Isolates Stripe behind an interface so Pakistan local gateways (PayFast, JazzCash, EasyPaisa, Raast) can be added later with zero changes to fee/ledger logic.
- **Notifications (Phase 3 — `NotificationAdapter`)**: Uses a zero-cost Console Adapter in local dev and plugs into Resend (email) + WhatsApp/SMS providers in production.
- **Private Storage (Phase 2 — Cloudflare R2 / S3 Presigned URLs)**: Ensures minors' documents are never publicly accessible via static URLs.

---

## 3. Phase Documentation Index

- [Phase 0 — Foundations & CI](./phases/phase-0-foundations.md) ✅ Complete
- [Phase 1 — Auth, RBAC, Guardianships, Tenant Scoping & Audit Log](./phases/phase-1-auth-rbac-audit.md) ✅ Complete
- [Phase 2 — School Setup, Academic Calendar & SIS](./phases/phase-2-school-setup-sis.md) ✅ Complete
- [Phase 3 — Attendance & Async BullMQ Notifications](./phases/phase-3-attendance-notifications.md) ✅ Complete
- [Phase 4 — Timetable & Daily Homework / Diary](./phases/phase-4-timetable-homework.md) ✅ Complete
- [Phase 5 — Examinations, Gradebook & Playwright PDF Report Cards](./phases/phase-5-exams-gradebook-pdf.md) ✅ Complete
- [Phase 6 — Fees, Immutable Financial Ledger & Stripe Payments](./phases/phase-6-fees-ledger-stripe.md) ✅ Complete
- [Phase 7 — Notices, Emergency Broadcast, Role Dashboards & Excel/PDF Exports](./phases/phase-7-notices-dashboards-exports.md) ✅ Complete
- [Phase 8 — Security Hardening, E2E Suite, Backup/Restore Drill & Production Deployment](./phases/phase-8-hardening-deployment.md) ✅ Complete
- [Phase 9 (Release 2A) — Promotions, Certificates/ID Cards, Student Leaves & Profile Corrections](./phases/phase-9-release2a-promotions-certificates-leaves.md) ✅ Complete
- [Phase 10 (Release 2B) — Moderated Messaging, PTM Booking, Public Admission Enquiries & Substitutions](./phases/phase-10-release2b-messaging-ptm-enquiries-substitutions.md) ✅ Complete
