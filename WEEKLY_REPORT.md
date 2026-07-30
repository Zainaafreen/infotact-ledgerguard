# LedgerGuard — Weekly Progress Report

**Project:** Dynamic Multi-Tenant Zero-Knowledge Billing Engine
**Reporting period:** Week 1 – Week 2 (Mid-Project Review)
**Status:** ✅ On track — Mid-Project Review deliverables complete

---

## Week 1 — Dynamic Provisioning & Auth Scaffolding

**Goal:** API gateway that decodes JWTs and routes each tenant to a fully isolated database connection; login portal + dashboard shell on the frontend.

**Backend**
- Built the Express API Gateway with a `requireAuth` middleware that verifies signed JWTs and extracts `orgId` before any route logic runs.
- Built `TenantConnectionPool` — opens, reuses, and disconnects a dedicated Mongoose connection per tenant at runtime, with LRU eviction and an idle-connection sweep so the pool doesn't grow unbounded.
- Added orgId validation (`^[a-zA-Z0-9_-]+$`) before it's substituted into any connection string, closing a connection-string-injection path.

**Frontend**
- Built the login portal (`Login.tsx`) and the multi-tenant dashboard layout (`Layout.tsx`, `Sidebar.tsx`).
- Wired the dashboard shell to redirect unauthenticated users back to login.

**Outcome:** A request can carry a signed token, get routed to the correct isolated tenant database, and land on a working dashboard shell — end to end.

---

## Week 2 — Idempotent Ledger & Ledger UI

**Goal:** A billing ledger that can never double-charge, even under network failure, plus a UI that correctly reflects success/failure/rollback states.

**Backend**
- Built `ledger.model.ts` with a unique `(orgId, eventId)` compound index — the second, database-level layer of idempotency protection.
- Built `redisLock.service.ts` — a Redis `SET NX PX` distributed lock keyed on `orgId:eventId`, released via a Lua script that only deletes the lock if the caller still holds the matching token (prevents a slow request from releasing another request's lock).
- Built `ledger.service.ts` — wraps each charge in a MongoDB session `withTransaction()`, so a failure mid-flight (e.g. a simulated network timeout) aborts every staged write atomically. Retries of an already-committed `eventId` are recognized and treated as a no-op success rather than a second charge.
- Wired `/ledger` and `/ledger/charge` routes behind auth, scoped to the caller's own tenant connection only.

**Frontend**
- Built `TransactionContext.tsx` — a reducer-based state machine (`pending → success | duplicate | rolled_back`) that drives the ledger table and a notification banner.
- Built `LedgerTable.tsx` (charge form + ledger history) and `TransactionStatusBanner.tsx` (color-coded success/duplicate/rollback banners).

**Outcome:** A charge submitted twice results in exactly one ledger entry. A charge that fails mid-transaction leaves the balance untouched and shows a clear rollback banner — the UI never silently drops or duplicates a transaction.

---

## Mid-Project Review Evidence (required checkpoint)

| Deliverable | Evidence |
|---|---|
| Isolation Audit | `backend/src/tests/isolationAudit.mock.mjs` — proves two tenants writing under the same `eventId` never collide, no data from Tenant B ever surfaces in Tenant A's queries, and 500 tenant connections can be opened/switched in ~1.6ms against the in-memory harness. **Result: all checks passed.** Full write-up in `docs/isolation-audit-report.md`. |
| State Resiliency | `backend/src/tests/rollbackTrace.mock.mjs` — walks a clean charge → duplicate retry → simulated mid-transaction network failure → post-rollback retry. Confirms the rollback leaves zero partial writes and the balance untouched, and maps each step to the exact UI banner state it should produce. **Result: all checks passed.** Full write-up in `docs/rollback-trace-report.md`. |

Both scripts were executed and their console output captured verbatim in the linked reports — nothing in this section is projected or assumed.

---

## Risks / Open Items Carried Into Week 3–4

- Auth currently runs on a symmetric dev-secret stub (`/auth/dev-login`) gated behind `NODE_ENV !== "production"`. The real RS256 asymmetric signing + key rotation is scoped for Week 4 and must land before this can go anywhere near production.
- The isolation/rollback proofs above run against an in-memory harness, not a live MongoDB replica set or Redis instance. They validate the *logic*, not real-world latency. Live stress testing against the sub-5ms query-time / 60 FPS targets is a Week 3–4 item once real infra is provisioned.
- Analytics pipeline (MongoDB aggregations + Chart.js dashboard) and the RSA-256 cryptographic layer have not been started — both are scheduled for Week 3 and Week 4 respectively, per the original plan.

---

## Next Sprint (Week 3 preview)

- Design MongoDB aggregation queries for real-time usage/cost metrics over historical time ranges.
- Build the Chart.js-based analytics dashboard on the frontend.
