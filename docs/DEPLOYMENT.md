# EduManage — Production Deployment & Operations Runbook

This runbook covers deploying **EduManage v1.0 (MVP)** to production and running quarterly disaster-recovery (backup/restore) drills per **SRS FR-SY-02** and **NFR-04 (RPO ≤ 24h, RTO ≤ 4h)**.

---

## 1. Recommended Cloud Topology (Low-Ops Start)

| Component | Recommended Provider | Notes |
|---|---|---|
| **Web (`apps/web`)** | **Vercel** | Connect GitHub repo, root directory `apps/web`, build command `pnpm --filter web build`, set `NEXT_PUBLIC_API_URL=https://api.yourdomain.pk/api` |
| **API (`apps/api`)** | **Railway / Render / Fly.io** | Deploy via [apps/api/Dockerfile](../apps/api/Dockerfile) (includes Playwright Chromium for A4 PDF report cards & fee receipts) |
| **PostgreSQL 18** | **Railway Postgres / Neon / Supabase** | Enable automated daily snapshots + Point-in-Time Recovery (PITR) |
| **Redis 8** | **Upstash Redis / Railway Redis** | Powers BullMQ queues (absence alerts, emergency broadcasts, fee reminders) + Parent OTP store |
| **Private File Storage** | **Cloudflare R2 / AWS S3** | Swap `LocalPrivateStorageAdapter` for an S3/R2 adapter so student documents & notice attachments persist across container restarts |
| **Payments** | **Stripe** (Live Mode) | Configure webhook endpoint `https://api.yourdomain.pk/api/fees/webhooks/stripe` listening to `checkout.session.completed` |

---

## 2. Required Production Environment Variables (`apps/api`)

`validateEnv()` in `apps/api/src/common/config/env.validation.ts` enforces these at startup and **refuses to boot** if JWT secrets are weak or identical in `NODE_ENV=production`:

```env
NODE_ENV=production
PORT=4000
DATABASE_URL="postgresql://<user>:<password>@<host>:5432/edumanage?sslmode=require"
REDIS_HOST="<redis-host>"
REDIS_PORT=6379
JWT_ACCESS_SECRET="<random 64-char hex secret #1>"
JWT_REFRESH_SECRET="<random 64-char hex secret #2 — MUST differ from access secret>"
WEB_ORIGIN="https://app.yourdomain.pk"
COOKIE_SECURE=true
ENABLE_SWAGGER=false
STRIPE_SECRET_KEY="sk_live_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
```

Generate strong secrets locally with Node.js:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## 3. First-Time Production Database Migration

Run migrations against the production database before starting the API container:
```bash
pnpm --filter api exec prisma migrate deploy
```
*(Never run `prisma migrate dev` or `prisma db push` against production.)*

---

## 4. Self-Hosting via Docker Compose

A complete production stack template is provided in [docker-compose.prod.yml](../docker-compose.prod.yml):
```powershell
docker compose -f docker-compose.prod.yml up -d --build
```
Place a TLS-terminating reverse proxy (**Caddy** or **Nginx + Certbot**) in front of ports `3000` and `4000` so all traffic uses HTTPS/TLS 1.2+ (required for `COOKIE_SECURE=true` and HSTS).

---

## 5. Automated Daily Backups & Quarterly Restore Drill

- **Linux / Cloud Cron**: Schedule [scripts/backup-db.sh](../scripts/backup-db.sh) daily at `02:00 PKT` (`21:00 UTC`) and sync `backups/` to encrypted object storage (Cloudflare R2 / S3).
- **Local / Windows Drill**:
  1. Take a compressed custom-format dump with SHA-256 sidecar:
     ```powershell
     .\scripts\backup-db.ps1
     ```
  2. Verify checksum integrity and restore into an isolated temporary database (`edumanage_restore_test`):
     ```powershell
     .\scripts\restore-db.ps1 -DumpFile .\backups\edumanage-YYYYMMDD-HHMMSS.dump
     ```
  3. Record the drill date and restore duration (RTO target: ≤ 4 hours) in your operations log.
