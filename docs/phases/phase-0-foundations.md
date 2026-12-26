# Phase 0 — Foundations & CI (Complete Reference)

> **Status:** Complete & Verified  
> **Scope:** Monorepo workspace, NestJS 12 ESM API, Next.js 16 + Tailwind v4 + shadcn/ui Web App, Shared Zod Contracts (`@edumanage/shared`), Docker Compose (PostgreSQL 18 + Redis 8), Prisma 7 (`prisma.config.ts` + `@prisma/adapter-pg`), Swagger OpenAPI, Vitest + `oxlint` + ESLint, GitHub Actions CI.

---

## 1. End-to-End Request & Startup Flow

```mermaid
sequenceDiagram
    actor User as Browser (localhost:3000)
    participant Web as Next.js 16 (apps/web)
    participant Shared as @edumanage/shared (Zod)
    participant API as NestJS 12 (apps/api:4000)
    participant PG as PostgreSQL 18 (Docker:5432)
    participant Redis as Redis 8 (Docker:6379)

    User->>Web: Opens http://localhost:3000
    Web->>Web: HomePage mounts (useEffect)
    Web->>API: GET /api/health (CORS allowed for localhost:3000)
    API->>PG: PrismaService.$queryRaw`SELECT 1` (via @prisma/adapter-pg)
    PG-->>API: OK
    API->>Redis: RedisService.ping() (via ioredis)
    Redis-->>API: PONG
    API-->>Web: 200 JSON { status: "ok", db: true, redis: true, timestamp }
    Web->>Shared: HealthResponseSchema.parse(raw)
    Shared-->>Web: Validated HealthResponse
    Web-->>User: Renders green "Healthy" badges for API, PostgreSQL 18, Redis 8
```

---

## 2. Feature → File → Class / Function Map

### Root Monorepo & Infrastructure
| File | Purpose | Key Details |
|---|---|---|
| `pnpm-workspace.yaml` | Defines workspace packages | Globs `apps/*` and `packages/*` so pnpm links `@edumanage/shared` locally. |
| `package.json` | Root orchestration scripts | `dev` (concurrently runs API + Web), `typecheck`, `lint`, `test`, `build`, `db:up`, `db:down`, `db:migrate`, `db:generate`, plus `pnpm.onlyBuiltDependencies` for Prisma engines. |
| `docker-compose.yml` | Local database & cache containers | Runs `postgres:18-alpine` (mounted at `/var/lib/postgresql`) and `redis:8-alpine` with healthchecks and persistent volumes. |
| `.github/workflows/ci.yml` | Automated CI quality gate | Runs `pnpm install`, `prisma generate`, `pnpm typecheck`, `pnpm lint`, and `pnpm test` on every push/PR to `main`. |
| `docs/SRS.md` & `docs/ARCHITECTURE.md` | Requirements & living architecture docs | Stores SRS v1.2 (Pakistan + Stripe + 4 roles + Release 1 Daily Diary) and tech rationale. |

### Shared Contracts (`packages/shared`)
| File | Exported Symbols | Role |
|---|---|---|
| `packages/shared/src/index.ts` | `RoleSchema`, `Role`, `HealthResponseSchema`, `HealthResponse`, `ApiResponse<T>`, `DEFAULT_TIMEZONE`, `DEFAULT_CURRENCY`, `PAKISTAN_PHONE_REGEX` | Shared Zod runtime validators, TypeScript types, and Pakistan defaults (`Asia/Karachi`, `PKR`, `+92` regex) imported by both `apps/api` and `apps/web`. |

### Backend API (`apps/api` — NestJS 12 ESM + Prisma 7)
| File | Class / Function | Role |
|---|---|---|
| `apps/api/prisma.config.ts` | `defineConfig(...)` | Prisma 7 config specifying `schema`, `migrations.path`, and `datasource.url` via `env('DATABASE_URL')`. |
| `apps/api/prisma/schema.prisma` | `School` model | Initial multi-tenant root table (`id`, `name`, `code`, `currency` default `"PKR"`, `timezone` default `"Asia/Karachi"`). Generates TS client into `src/generated/prisma`. |
| `apps/api/src/prisma/prisma.service.ts` | `PrismaService` (`constructor`, `onModuleInit`, `onModuleDestroy`) | Extends generated `PrismaClient`, initializes `@prisma/adapter-pg` (`new PrismaPg({ connectionString })`), connects on boot, disconnects on shutdown. |
| `apps/api/src/prisma/prisma.module.ts` | `PrismaModule` (`@Global()`) | Makes `PrismaService` injectable across every future module without re-importing. |
| `apps/api/src/redis/redis.service.ts` | `RedisService` (`getClient`, `ping`, `onModuleDestroy`) | Manages the `ioredis` connection (`REDIS_URL`), provides `ping()` health checks, and closes cleanly on shutdown. |
| `apps/api/src/redis/redis.module.ts` | `RedisModule` (`@Global()`) | Exports `RedisService` globally (used in Phase 1 for Parent OTPs & rate limits, and Phase 3 for BullMQ queues). |
| `apps/api/src/app.controller.ts` | `AppController.health()` | Handles `GET /api/health`, executes `SELECT 1` on Postgres and `PING` on Redis, returns `HealthResponse` (`status: 'ok' | 'degraded'`). |
| `apps/api/src/app.module.ts` | `AppModule` | Root NestJS module wiring global `ConfigModule`, `PrismaModule`, `RedisModule`, and `AppController`. |
| `apps/api/src/main.ts` | `bootstrap()` | Boots NestJS on port `4000`, sets global prefix `/api`, enables CORS for `http://localhost:3000`, enables shutdown hooks, and mounts Swagger UI at `/api/docs` via deferred `documentFactory`. |
| `apps/api/src/app.controller.spec.ts` | Vitest unit tests | Verifies `AppController.health()` returns `'ok'` when Postgres + Redis respond and `'degraded'` when Redis fails. |

### Frontend Web (`apps/web` — Next.js 16 + Tailwind v4 + shadcn/ui)
| File | Component / Function | Role |
|---|---|---|
| `apps/web/src/app/layout.tsx` | `RootLayout`, `metadata` | Root HTML shell, Geist fonts, and EduManage page metadata. |
| `apps/web/src/app/page.tsx` | `HomePage`, `fetchHealth()`, `StatusTile` | Client status dashboard that calls `GET /api/health`, validates response with `HealthResponseSchema.parse()`, and displays live badges for API, PostgreSQL 18, and Redis 8 with a manual "Re-check" button. |
| `apps/web/src/components/ui/*` | `Button`, `Card`, `Badge` | Owned shadcn/ui components styled with Tailwind CSS v4. |

---

## 3. Why Each Technology & Pattern Was Used (Phase 0)

- **Next.js 16 (App Router + Turbopack)**: Gives fast mobile-first rendering (critical for parents on phones over 3G/4G), built-in route groups for our 4 roles (`/admin`, `/teacher`, `/accountant`, `/parent`), and `proxy.ts` for network-boundary auth checks in Phase 1.
- **NestJS 12 (Native ESM + Strict TS)**: Enforces a clean modular monolith architecture where each school domain (`auth`, `sis`, `attendance`, `exams`, `fees`) lives in its own isolated module with Dependency Injection, Guards, and built-in Swagger docs.
- **Prisma 7 + `@prisma/adapter-pg`**: Provides strict compile-time SQL type safety and repeatable migrations without legacy Rust binary overhead; `prisma.config.ts` cleanly separates connection URLs from schema models.
- **PostgreSQL 18**: Relational integrity (foreign keys, ACID transactions) is non-negotiable for student enrollments, marks, and fee ledgers — and `pgvector` supports Release 3 AI RAG without adding another database.
- **Redis 8 (and BullMQ in Phase 3)**: Handles expiring Parent OTP codes and rate limits in sub-milliseconds (Phase 1) and backs BullMQ job queues (Phase 3+) for async absence alerts, fee reminders, and PDF generation — avoiding the extra operational overhead of running a separate RabbitMQ cluster.
- **`packages/shared` (Zod)**: Guarantees API responses and frontend parsers share the exact same TypeScript types and runtime validation rules.

### Real-World 2026 Gotchas Solved in Phase 0 (Good to Know)
1. **PostgreSQL 18 Docker Volume Path**: Postgres 18 requires mounting `/var/lib/postgresql` (not the legacy `/var/lib/postgresql/data`) to support `pg_upgrade --link`.
2. **NestJS 12 ESM Peer Alignment**: NestJS 12 requires `@nestjs/swagger@^12.2.0` and `@nestjs/config@^12.1.2` (v11 packages fail under native ESM), and relative TypeScript imports use explicit `.js` extensions (`moduleResolution: "nodenext"`).
3. **Next.js 16 `typecheck` in CI**: Running `next typegen && tsc --noEmit` ensures generated route types exist before TypeScript checks `apps/web`.
4. **Windows PowerShell `pnpm`**: On Windows with default PowerShell execution policy, use `pnpm.cmd` (or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once).

---

## 4. How to Verify Phase 0 Manually

Run these commands from `d:\Web Dev prac\SMS` in PowerShell:

1. **Confirm Docker containers are healthy**:
   ```powershell
   docker compose ps
   ```
   *Expected*: Both `edumanage-db` (`postgres:18-alpine`) and `edumanage-redis` (`redis:8-alpine`) show `(healthy)`.

2. **Start both API and Web apps**:
   ```powershell
   pnpm.cmd dev
   ```
   *Expected*: Blue `[api]` logs `Nest application successfully started` on port `4000`; Green `[web]` logs `Ready` on `http://localhost:3000`.

3. **Check the Live Web Status Dashboard**:
   - Open `http://localhost:3000` in your browser.
   - *Expected*: You see **EduManage SMS** with green **Healthy** badges for **NestJS 12 API**, **PostgreSQL 18**, and **Redis 8**, plus a working **Re-check** button.

4. **Check Interactive Swagger API Docs**:
   - Open `http://localhost:4000/api/docs` in your browser.
   - Expand `GET /api/health` → click **Try it out** → **Execute**.
   - *Expected*: HTTP `200` with JSON `{"status":"ok","db":true,"redis":true,"timestamp":"..."}`.

5. **Run All Automated Quality Gates**:
   ```powershell
   pnpm.cmd typecheck
   pnpm.cmd lint
   pnpm.cmd test
   ```
   *Expected*: Zero TypeScript errors, zero lint errors, and `2 passed` in Vitest.
