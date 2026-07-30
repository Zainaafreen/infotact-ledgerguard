# LedgerGuard
### Dynamic Multi-Tenant Zero-Knowledge Billing Engine

> **Status: Mid-Project Review (End of Week 2)**
> This snapshot contains the Week 1 + Week 2 deliverables only, per the
> project plan. Week 3 (Analytics Pipeline / Chart.js dashboard) and
> Week 4 (RSA-256 cryptographic layer, final polish) are **not** included
> yet — they land at the Final Project Review.

---

## 1. What's in this snapshot

| Layer | Delivered this sprint |
|---|---|
| API Gateway (Express + JWT) | Decodes JWT, extracts `orgId`, attaches tenant context to every request |
| Dynamic Database Pool (Mongoose) | Runtime-provisioned, per-tenant Mongoose connections with LRU eviction |
| Idempotent Ledger (Redis + MongoDB) | Redis distributed lock + MongoDB multi-document (session) transaction, unique `eventId` constraint |
| Auth & Layout (React) | Login portal + multi-tenant dashboard shell |
| Ledger UI (React) | Ledger table + transaction state machine (`pending → success / failed → rolled_back`) |
| Isolation Audit | Automated test proving tenant A can never see/write tenant B's data |
| State Resiliency Demo | Automated + UI trace proving a simulated network failure mid-transaction results in a clean rollback, not a duplicate charge |

## 2. Repo layout

```
LedgerGuard/
├── backend/                 # Express + Mongoose + Redis (TypeScript)
│   └── src/
│       ├── config/           # env loading
│       ├── middleware/       # JWT auth, tenant resolver, error handler
│       ├── db/                # dynamic per-tenant Mongoose connection pool
│       ├── models/            # Ledger schema (per-tenant)
│       ├── services/          # redisLock.service.ts, ledger.service.ts
│       ├── routes/            # /auth, /ledger
│       └── tests/             # isolation audit + rollback trace (mock-driven)
├── frontend/                # React + TS (Vite)
│   └── src/
│       ├── context/           # TransactionContext — global tx state machine
│       ├── pages/             # Login.tsx, Dashboard.tsx
│       └── components/        # Layout, Sidebar, LedgerTable, StatusBanner
├── docs/
│   └── isolation-audit-report.md
└── README.md
```

## 3. Running it

Real infrastructure (MongoDB replica set for transactions + Redis) is
required to run this against live services:

```bash
cd backend
cp .env.example .env      # fill in MONGO_URI_TEMPLATE, REDIS_URL, JWT_PUBLIC_KEY
npm install
npm run dev                # http://localhost:4000

cd ../frontend
npm install
npm run dev                # http://localhost:5173
```

**No MongoDB/Redis on hand?** The Mid-Project Review evidence
(`backend/src/tests/`) runs entirely against in-memory fakes that mirror
the real Mongoose session / Redis lock APIs, so the isolation and
rollback logic can be verified with nothing installed:

```bash
cd backend
node --experimental-vm-modules src/tests/isolationAudit.mock.mjs
node --experimental-vm-modules src/tests/rollbackTrace.mock.mjs
```

Both scripts are included pre-run in `docs/isolation-audit-report.md`
and `docs/rollback-trace-report.md` with their console output captured.

## 4. Architecture notes for reviewers

- **Tenant isolation** is enforced at the connection layer, not the
  query layer: `TenantConnectionPool` opens a dedicated `mongoose.Connection`
  per `orgId`, so it is structurally impossible for a query issued under
  tenant A's connection to touch tenant B's cluster/database — there is
  no shared collection, no `tenantId` filter that could be forgotten.
- **Idempotency** is enforced twice: (1) a Redis `SET NX PX` lock keyed
  on `orgId:eventId` blocks concurrent/duplicate in-flight requests, and
  (2) a unique compound index on `(orgId, eventId)` in MongoDB blocks
  duplicates that slip past the lock (e.g. after a lock expiry race).
  Both layers are exercised in `rollbackTrace.mock.mjs`.
- **Rollback** uses a MongoDB session + `withTransaction`, so a mid-flight
  failure (simulated network timeout) aborts every write in the ledger
  transaction atomically — balance debit, ledger entry, and audit log
  either all land or none do.
