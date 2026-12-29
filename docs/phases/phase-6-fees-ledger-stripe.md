# Phase 6 — Fees, Immutable Financial Ledger & Stripe Payments

> **Status:** Code, Unit Tests & Production Builds Complete  
> **Scope:** Itemized Fee Heads & Structures (`ACCOUNTANT` drafts → `ADMIN` approves), Student Concessions & Sibling Discounts, Integer-Paisa Immutable Financial Ledger (`FinancialLedgerEntry`), Combined Multi-Child Online Checkout via Pluggable `PaymentGatewayAdapter` (`stripe@23.4.0` + Dev Mock Fallback), Idempotent `rawBody` Stripe Webhook Reconciliation, Sequential Tamper-Evident Receipts (`RCP-YYYY-XXXX`) & Playwright A4 Receipt PDFs, Offline Cash/Cheque/Bank Payments & Reversals, Credit Notes, Dues Aging & BullMQ Reminders, and upgraded Accountant/Admin/Parent UIs.

---

## 1. End-to-End Idempotent Payment & Ledger Flow

```mermaid
sequenceDiagram
    actor Parent as Verified Parent (/parent)
    participant API as FeesController / FeesService
    participant GW as StripeOrMockPaymentAdapter
    participant DB as PostgreSQL 18 (Immutable Ledger)

    Parent->>API: POST /api/fees/checkout { invoiceIds: [child1Inv, child2Inv] }
    API->>DB: Verify EVERY invoice belongs to Parent's VERIFIED children (404 + AUTH_IDOR_BLOCKED if not)
    API->>GW: createCheckoutSession(totalPaisa, PKR)
    GW-->>API: { sessionId, checkoutUrl }
    API->>DB: Insert FeePayment (PENDING, idempotencyKey=sessionId) + FeePaymentAllocations
    API-->>Parent: 201 { checkoutUrl, sessionId, isMock }

    GW->>API: POST /api/fees/webhooks/stripe (rawBody + stripe-signature)
    API->>GW: stripe.webhooks.constructEvent(rawBody, sig, secret)
    API->>DB: If status === SUCCEEDED -> Safe No-Op (duplicate: true)
    API->>DB: Assign sequential RCP-YYYY-XXXX + PAYMENT_CREDIT ledger entries + Update FeeInvoices + AuditLog
    API-->>GW: 200 { received: true, receiptNumber }
```

---

## 2. Feature → File → Class / Function Map

### Backend (`apps/api`)
| File | Class / Function | Feature It Powers |
|---|---|---|
| `apps/api/prisma/schema.prisma` | `FeeHead`, `FeeStructure`, `FeeStructureItem`, `StudentConcession`, `FeeInvoice`, `FeePayment`, `FeePaymentAllocation`, `FinancialLedgerEntry` | Multi-tenant integer-paisa financial schema (`100 paisas = 1 PKR`). |
| `apps/api/src/main.ts` | `NestFactory.create(AppModule, { rawBody: true })` | Preserves raw request buffer required by Stripe's cryptographic webhook signature verification. |
| `apps/api/src/modules/fees/payment-gateway.adapter.ts` | `PAYMENT_GATEWAY_ADAPTER`, `StripeOrMockPaymentAdapter` | Uses real `stripe@23.4.0` when `STRIPE_SECRET_KEY` is set; falls back to dev Mock adapter when blank; swaps cleanly for PayFast/JazzCash/EasyPaisa later. |
| `apps/api/src/modules/fees/fee-receipt.template.ts` | `buildFeeReceiptHtml()` | Printable A4 HTML/CSS official fee receipt template rendered via `PlaywrightPdfRenderer`. |
| `apps/api/src/modules/fees/fees.service.ts` | `FeesService` (`createFeeStructure`, `approveFeeStructure`, `generateInvoices`, `issueCreditNote`, `createCheckout`, `reconcileGatewaySession`, `recordOfflinePayment`, `reversePayment`, `renderReceiptPdf`, `getDuesAging`, `sendOverdueReminders`) | Complete financial engine with Accountant→Admin governance, anti-IDOR parent checkout, idempotent reconciliation, cheque-bounce reversals, dues aging buckets, and BullMQ overdue reminders. |
| `apps/api/src/modules/fees/fees.controller.ts` | `/api/fees/*` | REST endpoints + `@Public()` Stripe webhook + dev mock-complete endpoint + PDF receipt download. |

### Frontend (`apps/web`)
| File | Component / Feature | Purpose |
|---|---|---|
| `apps/web/src/app/(dashboard)/accountant/page.tsx` | 4-tab **Accountant Finance Console** | Batch invoice generator, PKR invoice list, 1-click Cash receipt, Receipt PDF download, Payment reversal, Dues Aging buckets + 1-click BullMQ overdue reminders, Structures/Concessions, and Billing Directory. |
| `apps/web/src/app/(dashboard)/admin/page.tsx` | **Fees Governance** tab | Approve `DRAFT` Fee Structures & Concessions and monitor live Dues Aging totals. |
| `apps/web/src/app/(dashboard)/parent/page.tsx` | **Fee Dues & Online Payments** card | Combined multi-child PKR checkout button (Stripe or Dev Mock), live PAID/UNPAID status, and 1-tap Receipt PDF download. |

---

## 3. Why Each Pattern & Tool Was Chosen (Phase 6)

- **Integer Paisas (`Int`) Instead of Floating-Point Numbers**: Eliminates IEEE-754 rounding errors (`0.1 + 0.2 !== 0.3`) in invoices, concessions, partial payments, and ledger reconciliation.
- **Immutable `FinancialLedgerEntry` (Append-Only)**: Paid invoices are never silently edited; waivers use `CREDIT_NOTE` and bounced cheques use `PAYMENT_REVERSAL` entries, preserving a complete bank-grade audit trail.
- **Pluggable `PAYMENT_GATEWAY_ADAPTER`**: Lets you launch immediately with Stripe Test Mode (or local Mock mode with zero keys) and later drop in Pakistan local gateways (PayFast, JazzCash, EasyPaisa, Raast) without touching a single line of invoice or ledger logic.
- **Accountant Drafts → Admin Approves**: Enforces separation of duties so no single finance user can unilaterally alter fee structures or grant unapproved concessions.

---

## 4. How to Verify Phase 6 Manually

1. **Start Docker Desktop**, apply pending migrations (Phases 3–6), and re-seed:
   ```powershell
   cd "d:\Web Dev prac\SMS"
   docker compose up -d --wait
   pnpm.cmd --filter api exec prisma migrate dev --name phase_3_to_6_complete
   pnpm.cmd --filter api exec prisma db seed
   pnpm.cmd dev
   ```
2. **Parent Online Checkout (`/parent` — `+923001112222` + dev console OTP)**:
   - See `Aarav Khan`'s unpaid `INV-2026-0001` (`PKR 13,500.00`) right at the top of the Parent home screen.
   - Click **Pay All Dues** → in Dev Mock mode it reconciles immediately, issues sequential receipt `RCP-2026-0001`, flips the invoice to **`PAID`**, and lets you click **Receipt PDF**! *(To test real Stripe Test Mode, simply add `STRIPE_SECRET_KEY` & `STRIPE_WEBHOOK_SECRET` to `apps/api/.env`.)*
3. **Accountant Finance Console (`/accountant` — `accountant@demo.edu.pk` + TOTP)**:
   - View `INV-2026-0002` (`Zoya Ahmed`, overdue), click **Mark Cash Paid**, download its **PDF** receipt, or test **Reverse** (cheque bounce).
   - Open **Dues Aging & Reminders** → verify overdue buckets and click **Send BullMQ Overdue Reminders**.
4. **Admin Fees Governance (`/admin` → Fees Governance tab)**:
   - Inspect live Dues Aging snapshot and approve any `DRAFT` fee structures or concessions.
5. **Automated Gates**:
   ```powershell
   pnpm.cmd typecheck
   pnpm.cmd lint
   pnpm.cmd test
   ```
   *Expected*: 0 TypeScript errors, 0 lint errors, and `26 passed` across 11 Vitest suites.
