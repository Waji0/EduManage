# Phase 8 — Security Hardening, E2E Suite, Backup/Restore Drill & Production Deployment

> **Status:** Complete (Verified via `typecheck`, `lint`, 15/15 Vitest suites / 35 tests, `api build`, `web build`)
> **SRS Coverage:** FR-SY-02, NFR-01 through NFR-10, Section 6 (Deployment Runbook)

---

## 1. Security & Request Lifecycle Architecture

```mermaid
flowchart LR
    Client["Parent / Staff Browser (PWA)"] -->|"HTTPS"| Web["Next.js 16 + Security Headers + manifest.webmanifest"]
    Web -->|"REST / Cookies"| ReqId["requestIdMiddleware (X-Request-Id)"]
    ReqId --> Helmet["Helmet v9 (CSP, HSTS, X-Frame-Options, nosniff)"]
    Helmet --> Throttle["ThrottlerGuard (Global 30/10s, 200/60s; Auth 5-10/60s)"]
    Throttle -->|"SkipThrottle on /health & /webhooks/stripe"| Guards["JwtAuthGuard + RolesGuard + ParentChildGuard"]
    Guards --> Service["NestJS Domain Modules + Prisma forSchool(schoolId)"]
    Service -->|"Any Exception"| Filter["AllExceptionsFilter (JSON log + prod 500 sanitization)"]
```

---

## 2. Feature → File → Class / Function Map

| Feature | File | Key Classes / Functions |
|---|---|---|
| **Fail-Fast Env Validation** | `apps/api/src/common/config/env.validation.ts` | `validateEnv()` — Zod validation rejecting missing, `<32`-char, or identical JWT secrets in `NODE_ENV=production` |
| **Request-ID Correlation** | `apps/api/src/common/middleware/request-id.middleware.ts` | `requestIdMiddleware()` — propagates or generates UUIDv4 `X-Request-Id` on every request/response |
| **Sanitized Exception Filter** | `apps/api/src/common/filters/all-exceptions.filter.ts` | `AllExceptionsFilter.catch()` — structured JSON logging, includes `requestId`, hides raw 500 stack/SQL errors in production |
| **Helmet & Rate Limiting** | `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `app.controller.ts`, `auth.controller.ts`, `fees.controller.ts` | `helmet()`, `ThrottlerModule.forRoot`, `APP_GUARD: ThrottlerGuard`, strict `@Throttle` on login/MFA/OTP, `@SkipThrottle()` on `/health` and Stripe webhooks |
| **PWA Manifest & Web Headers** | `apps/web/src/app/manifest.ts`, `apps/web/next.config.ts` | `manifest()` (`/manifest.webmanifest`), `headers()` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`) |
| **Playwright E2E Smoke Suite** | `apps/web/playwright.config.ts`, `apps/web/e2e/smoke.spec.ts` | Verifies `/login` rendering, unauthenticated redirects for `/admin`, `/teacher`, `/accountant`, `/parent`, `/manifest.webmanifest`, and security headers |
| **Backup & Restore Drill Scripts** | `scripts/backup-db.ps1`, `scripts/restore-db.ps1`, `scripts/backup-db.sh` | `pg_dump --format=custom`, SHA-256 integrity verification, isolated `edumanage_restore_test` restore drill |
| **Production Containers & CI** | `apps/api/Dockerfile`, `apps/web/Dockerfile`, `docker-compose.prod.yml`, `.github/workflows/ci.yml` | Multi-stage Node 24 pnpm builds (with Playwright Chromium in `api`), CI `Build API` gate |
| **Deployment Runbook** | `docs/DEPLOYMENT.md` | Cloud topology, env checklist, `prisma migrate deploy`, TLS reverse proxy, backup/restore schedule |
| **Phase 8 Unit Tests** | `apps/api/src/common/filters/all-exceptions.filter.spec.ts`, `apps/api/src/common/config/env.validation.spec.ts` | Verifies 500 sanitization in prod, `X-Request-Id` output, and fail-fast secret checks |

---

## 3. Why These Technologies & Patterns Were Chosen

1. **`helmet` + Next.js `headers()`**: Protects against clickjacking (`X-Frame-Options: DENY`), MIME-type sniffing (`nosniff`), and referrer leakage on both the API and web surfaces with zero runtime overhead.
2. **`@nestjs/throttler` with Tiered Limits + `@SkipThrottle()`**: Stops automated credential stuffing and OTP spam at the NestJS guard layer before Argon2id hashing consumes CPU, while exempting `/api/health` (load balancer probes) and `/api/fees/webhooks/stripe` (Stripe retries).
3. **`AllExceptionsFilter` + `X-Request-Id`**: Ensures a parent or admin reporting an error can share the `requestId` so engineers can grep the exact JSON log entry without ever exposing database schema or stack traces to the browser.
4. **Custom-format `pg_dump` + Isolated Restore Drill**: Plain SQL dumps are slower and harder to selectively restore; `--format=custom` is compressed, paired with `.sha256` checksums, and `restore-db.ps1` proves restorability into a throwaway database without risking production data.
5. **Next.js Native `manifest.ts`**: Generates `/manifest.webmanifest` statically at build time with full TypeScript validation so parents on Android/iOS can install EduManage directly from Chrome/Safari without waiting for app store review.

---

## 4. Manual Verification Checklist

### Step 1 — Verify Security Headers & Rate Limiting
Start Docker Compose (`docker compose up -d`) and run `pnpm.cmd dev`, then in another PowerShell terminal:
```powershell
# 1. Confirm Helmet + X-Request-Id headers on /api/health
curl.exe -i http://localhost:4000/api/health

# 2. Confirm Next.js security headers & PWA manifest
curl.exe -i http://localhost:3000/login | Select-Object -First 20
curl.exe http://localhost:3000/manifest.webmanifest
```

### Step 2 — Run Playwright E2E Smoke Suite
With `pnpm.cmd dev` running (and Playwright Chromium installed via `pnpm.cmd --filter web exec playwright install chromium` if not already present):
```powershell
Set-Location 'd:\Web Dev prac\SMS'
$env:E2E_LIVE = "1"
pnpm.cmd test:e2e
```
Verify all 7 E2E tests pass (login UI, 4 protected-route redirects, PWA manifest, and live API security headers).

### Step 3 — Execute the PostgreSQL Backup & Restore Drill
With `edumanage-db` running in Docker Desktop:
```powershell
Set-Location 'd:\Web Dev prac\SMS'
.\scripts\backup-db.ps1
# Replace filename with the newly generated dump in .\backups\
.\scripts\restore-db.ps1 -DumpFile (Get-ChildItem .\backups\*.dump | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
```
Confirm `[Restore Drill] PASSED — Backup is valid and restorable.`
