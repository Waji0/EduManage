# Phase 1 — Auth, RBAC, Guardianships, Tenant Scoping & Audit Log

> **Status:** Complete & Verified  
> **Scope:** Day-1 `schoolId` multi-tenant Prisma 7 extension, 4-role authentication (Argon2id + TOTP MFA for Admin/Accountant, Argon2id for Teacher, Redis-backed `+92` Phone-OTP for Parent), rotating HttpOnly refresh tokens with replay-attack family revocation, Admin-verified multi-child guardianships & audited phone recovery, 3-layer anti-IDOR authorization guards, immutable `AuditLog`, Prisma 7 seed script, Next.js 16 `proxy.ts`, Login/MFA/OTP UI, and role dashboard shells.

---

## 1. End-to-End Flows

### A. Staff Login + TOTP MFA Flow (`ADMIN` / `ACCOUNTANT` / `TEACHER`)
```mermaid
sequenceDiagram
    actor Staff as Admin / Accountant / Teacher
    participant Web as Next.js 16 (/login)
    participant API as AuthController / AuthService
    participant DB as PostgreSQL 18 (Prisma 7)
    participant TOTP as TotpService (otpauth + qrcode)

    Staff->>Web: Submit schoolCode + email + password
    Web->>API: POST /api/auth/staff/login
    API->>DB: Lookup School & User (forSchool)
    API->>API: argon2.verify(passwordHash, password)
    alt 5 Failed Attempts
        API->>DB: Set lockedUntil = now + 15m + AuditLog(AUTH_ACCOUNT_LOCKED)
        API-->>Web: 401 / 403 Locked
    else Valid Password & Role === TEACHER
        API->>DB: Create RefreshSession + AuditLog(AUTH_LOGIN_SUCCESS)
        API-->>Web: 200 { accessToken, user } + HttpOnly refresh_token cookie
    else Valid Password & Role === ADMIN or ACCOUNTANT
        API-->>Web: 200 { mfaSetupRequired | mfaRequired, mfaChallengeToken }
        opt First Login (totpEnabled === false)
            Web->>API: POST /api/auth/mfa/setup
            API->>TOTP: generateSetup() -> secret + QR PNG Data URL
            API->>DB: Save totpSecret
            API-->>Web: 200 { secret, qrCodeDataUrl }
        end
        Staff->>Web: Enter 6-digit Authenticator code
        Web->>API: POST /api/auth/mfa/verify
        API->>TOTP: verifyCode(code, totpSecret, window=1)
        API->>DB: totpEnabled=true + Create RefreshSession + AuditLog
        API-->>Web: 200 { accessToken, user } + HttpOnly refresh_token cookie
    end
```

### B. Parent Passwordless `+92` Phone-OTP & Anti-IDOR Flow
```mermaid
sequenceDiagram
    actor Parent as Parent (Mobile PWA)
    participant Web as Next.js 16 (/login & /parent)
    participant API as NestJS 12 API
    participant Redis as Redis 8
    participant Guard as ParentChildGuard (Anti-IDOR)
    participant Audit as AuditService

    Parent->>Web: Enter schoolCode + +92 Phone
    Web->>API: POST /api/auth/parent/otp/request
    API->>Redis: INCR otp:rate:<schoolId>:<phone> (max 3/hr)
    API->>Redis: SET otp:code:<schoolId>:<phone> (SHA-256 hash, TTL 300s)
    API->>API: ConsoleOtpDeliveryAdapter.sendOtp() -> logs 6-digit OTP
    Parent->>Web: Submit 6-digit OTP + Consent Checkbox
    Web->>API: POST /api/auth/parent/otp/verify
    API->>Redis: Verify hash (max 5 attempts) & DEL key
    API-->>Web: 200 { accessToken, user (verified children only) } + HttpOnly cookie

    Parent->>Web: View Child Summary
    Web->>API: GET /api/students/:studentId/summary (Bearer JWT)
    API->>Guard: Check Guardianship(schoolId, parentUserId, studentId, status='VERIFIED')
    alt Cross-Parent or Pending Child
        Guard->>Audit: Record AUTH_IDOR_BLOCKED
        Guard-->>Web: 404 Not Found (never leaks existence)
    else Verified Child
        Guard-->>API: Allow -> Return Student Summary
    end
```

---

## 2. Feature → File → Class / Function Map

### Shared Contracts (`packages/shared`)
| File | Exports | Purpose |
|---|---|---|
| `packages/shared/src/index.ts` | `StaffLoginSchema`, `MfaSetupSchema`, `MfaVerifySchema`, `ParentOtpRequestSchema`, `ParentOtpVerifySchema`, `CreateGuardianshipSchema`, `RecoverParentPhoneSchema`, `AuthUser`, `GuardianshipRecord`, `AuditLogEntry` | Single source of truth for Zod validation & TypeScript DTOs shared across `apps/api` and `apps/web`. |

### Backend (`apps/api`)
| File | Class / Function | Feature It Powers |
|---|---|---|
| `apps/api/prisma/schema.prisma` | `User`, `RefreshSession`, `Student`, `Guardianship`, `AuditLog`, `Role`, `GuardianshipStatus` | Multi-tenant relational schema (`schoolId` on every domain table + composite uniques/indexes). |
| `apps/api/prisma/seed.ts` | `main()` | Idempotently seeds `DEMO-PK` (all 4 roles, 3 students, verified + pending guardianships) and `RIVAL-PK` (for cross-tenant isolation checks). |
| `apps/api/src/prisma/prisma.service.ts` | `PrismaService.forSchool(schoolId)` | Prisma 7 `$extends` client extension that automatically injects `schoolId` into `where`/`data` on all tenant-owned models. |
| `apps/api/src/common/guards/jwt-auth.guard.ts` | `JwtAuthGuard.canActivate()` | Layer 1: Validates short-lived Bearer JWT (`type === 'access'`, `mfaVerified === true`) and attaches `request.user`. |
| `apps/api/src/common/guards/roles.guard.ts` | `RolesGuard.canActivate()` | Layer 2 (RBAC): Enforces `@Roles(...)` metadata server-side. |
| `apps/api/src/common/guards/parent-child.guard.ts` | `ParentChildGuard.canActivate()` | Layer 3 (Anti-IDOR): Verifies `Guardianship.status === 'VERIFIED'` for `PARENT` requests on `:studentId`; returns `404` and logs `AUTH_IDOR_BLOCKED` on failure. |
| `apps/api/src/common/pipes/zod-validation.pipe.ts` | `ZodValidationPipe.transform()` | Validates incoming request JSON against `@edumanage/shared` Zod schemas with structured `400` field errors. |
| `apps/api/src/modules/audit/audit.service.ts` | `AuditService.record()`, `listForSchool()` | Append-only immutable audit trail writer and Admin query service. |
| `apps/api/src/modules/audit/audit.controller.ts` | `GET /api/audit-logs` | Admin-only endpoint to inspect school-scoped audit events. |
| `apps/api/src/modules/auth/totp.service.ts` | `TotpService.generateSetup()`, `verifyCode()` | Uses `otpauth` + `qrcode` to generate Base32 secrets, `otpauth://` URIs, PNG QR Data URLs, and validate 6-digit TOTP codes (`±30s` drift window). |
| `apps/api/src/modules/auth/otp-delivery.adapter.ts` | `OTP_DELIVERY_ADAPTER`, `ConsoleOtpDeliveryAdapter` | DI-injectable adapter that prints Parent OTPs in dev console and swaps cleanly for WhatsApp/SMS in Phase 3. |
| `apps/api/src/modules/auth/auth.service.ts` | `staffLogin()`, `setupMfa()`, `verifyMfa()`, `requestParentOtp()`, `verifyParentOtp()`, `refreshSession()`, `logout()`, `getMe()` | Core auth engine: Argon2id verification, 5-attempt lockout, TOTP MFA challenge, Redis rate-limited OTPs, rotating refresh token families with replay detection. |
| `apps/api/src/modules/auth/auth.controller.ts` | `/api/auth/*` routes | HTTP endpoints setting HttpOnly `refresh_token` + `edumanage_session` cookies via `cookie-parser`. |
| `apps/api/src/modules/guardianships/guardianships.service.ts` | `list()`, `create()`, `verify()`, `revoke()`, `recoverParentPhone()`, `getStudentSummary()` | Admin guardianship lifecycle, audited parent phone recovery (revokes old sessions), and student summary query. |

### Frontend (`apps/web`)
| File | Component / Function | Feature It Powers |
|---|---|---|
| `apps/web/src/proxy.ts` | `proxy(request)`, `config.matcher` | Next.js 16 network-boundary guard redirecting unauthenticated visits on `/admin/*`, `/teacher/*`, `/accountant/*`, `/parent/*` to `/login`. |
| `apps/web/src/lib/api-client.ts` | `apiFetch()`, `refreshAccessToken()` | Stores access JWT strictly in memory (never `localStorage`), sends HttpOnly cookies (`credentials: 'include'`), and silently rotates tokens on `401`. |
| `apps/web/src/lib/auth-context.tsx` | `AuthProvider`, `useAuth()`, `getRoleHomePath()` | Restores session on page load via `/api/auth/refresh`, manages current user state, and routes users to their role workspace. |
| `apps/web/src/app/login/page.tsx` | `LoginPage` | Two-tab login UI: Parent `+92` Phone-OTP (with consent checkbox) and Staff Email/Password + TOTP QR Setup / Verify. |
| `apps/web/src/app/(dashboard)/admin/page.tsx` | `AdminDashboardPage` | Live Guardianship Verification Table (Verify/Revoke), Parent Phone Recovery dialog, and Immutable Audit Log viewer. |
| `apps/web/src/app/(dashboard)/parent/page.tsx` | `ParentDashboardPage` | Multi-child switcher showing verified children only, pending verification notice, and live student summary fetched through `ParentChildGuard`. |
| `apps/web/src/app/(dashboard)/teacher/page.tsx` & `accountant/page.tsx` | Role dashboard shells | Authenticated workspaces ready for Phases 2–6. |

---

## 3. Why Each Security Pattern & Tool Was Chosen

- **Argon2id (`argon2`) over bcrypt**: Memory-hard password hashing resistant to GPU/ASIC brute-force attacks (OWASP #1 recommendation).
- **Separate `JWT_SECRET` & `JWT_MFA_SECRET`**: Ensures a 5-minute MFA challenge token can never be replayed as a full session access token.
- **In-Memory Access Token + Rotating HttpOnly Refresh Cookie + Family Replay Detection**: Keeping the short-lived access JWT in memory prevents XSS exfiltration from `localStorage`. Rotating refresh tokens on every refresh and revoking the entire `familyId` if an old token is reused stops stolen-cookie attacks immediately.
- **Redis 8 for Parent OTPs (`otp:rate:*` & `otp:code:*`)**: Automatic TTL expiration keeps PostgreSQL clean of transient OTP rows and enforces atomic `INCR` rate limits (`3/hour`) in sub-milliseconds.
- **`otpauth` + `qrcode`**: Modern, zero-dependency, native-ESM TypeScript TOTP implementation compatible with Google Authenticator, Authy, and Apple Passwords.
- **Returning `404` (not `403`) on Cross-Parent IDOR**: Prevents attackers from enumerating valid student UUIDs while still recording an immutable `AUTH_IDOR_BLOCKED` event for school admins.
- **Next.js 16 `proxy.ts`**: Runs at the network boundary before route rendering (replacing legacy `middleware.ts`), providing fast unauthenticated redirects while real authorization is always enforced server-side in NestJS.

---

## 4. How to Verify Phase 1 Manually

Run `pnpm.cmd dev` from `d:\Web Dev prac\SMS` (with `docker compose ps` showing `db` and `redis` healthy), then test all 4 roles:

1. **Test Next.js 16 `proxy.ts` Redirect**:
   - Visit `http://localhost:3000/admin` while signed out → *Expected*: immediately redirected to `/login?next=/admin`.

2. **Test Admin Login + TOTP MFA Setup + Guardianships + Audit Log**:
   - Open `http://localhost:3000/login` → **Staff / Admin** tab.
   - Enter School Code `DEMO-PK`, Email `admin@demo.edu.pk`, Password `Admin@12345!` → click **Continue**.
   - Scan the QR code with Google Authenticator / Authy (or copy the manual Base32 key) → enter the 6-digit code → click **Verify TOTP**.
   - On `/admin`:
     - Click **Verify** on the pending guardianship (`Tariq Khan → Hina Khan (ADM-003)`).
     - Click **Refresh** → verify `GUARDIANSHIP_VERIFIED` and `AUTH_MFA_ENROLLED` appear in the **Immutable Audit Log** table.
     - Test **Change Phone** on a parent if desired (it logs `PARENT_PHONE_RECOVERED` and revokes old sessions).

3. **Test Parent Passwordless `+92` Phone-OTP & Multi-Child Switcher**:
   - Sign out → open `/login` → **Parent (OTP)** tab.
   - Enter School Code `DEMO-PK`, Phone `+923001112222` → click **Send 6-Digit OTP**.
   - Check the blue `[api]` terminal window for `[DEV OTP] School="Beacon Crescent School" Phone=+923001112222 Code=XXXXXX`.
   - Enter that 6-digit code + keep consent checked → click **Verify & Sign In**.
   - On `/parent`: switch between your verified children (`Aarav Khan` and `Hina Khan` if verified in Step 2).

4. **Test Teacher & Accountant Logins**:
   - `teacher@demo.edu.pk` / `Teacher@12345!` → logs straight into `/teacher` (no MFA required).
   - `accountant@demo.edu.pk` / `Accountant@12345!` → prompts for TOTP MFA setup, then lands on `/accountant`.

5. **Run Automated Quality Gates**:
   ```powershell
   pnpm.cmd typecheck
   pnpm.cmd lint
   pnpm.cmd test
   ```
   *Expected*: Zero TypeScript errors, zero lint errors, and `8 passed` across 4 Vitest security/unit suites.
