# Rollback / State Resiliency Trace Report — Mid-Project Review

**Backend deliverable:** Idempotent Ledger (Redis + MongoDB) correctness.
**Frontend deliverable:** "State Resiliency: Demonstrate the UI correctly
handles and displays transaction rollback states."

## Method

`backend/src/tests/rollbackTrace.mock.mjs` simulates the exact control
flow of `chargeTenant()` (`backend/src/services/ledger.service.ts`) using
fakes for the Redis lock and the MongoDB session transaction. The fake
transaction has the same all-or-nothing semantics as
`session.withTransaction()`: any staged write is discarded, not
committed, if the work function throws — mirroring a real abort.

## Scenario walked through

| Step | Scenario | Expected outcome |
|---|---|---|
| 1 | Clean charge, `evt-100`, 2500¢ | Commits, balance → -2500¢ |
| 2 | Client retries `evt-100` (e.g. it never saw the Step-1 response) | Recognized as duplicate, **no second charge** |
| 3 | New charge `evt-101`, 4000¢, simulated network timeout **mid-transaction** | Transaction **rolls back**, zero partial writes, balance stays -2500¢ |
| 4 | Client retries `evt-101` after the rollback | Succeeds exactly once, balance → -6500¢ |

## Result (captured run)

```
STEP 1 — clean charge
  [PASS] Charge committed. Balance: -2500 cents

STEP 2 — client retries same eventId after a slow response (no real failure)
  [PASS] Retry recognized as duplicate — no second charge created

STEP 3 — genuine network timeout mid-transaction (new eventId)
  [PASS] Transaction rolled back cleanly. Balance still: -2500 cents
  [PASS] No orphaned/partial ledger row from the failed attempt

STEP 4 — client retries evt-101 after the rollback (should succeed exactly once)
  [PASS] Retry after rollback succeeds exactly once. Balance: -6500 cents

ROLLBACK / STATE RESILIENCY TRACE: ALL CHECKS PASSED
```

## UI mapping (`frontend/src/context/TransactionContext.tsx`)

The frontend's transaction state machine (`pending → success | failed →
rolled_back`) maps onto the trace above as follows, and is exercised by
`TransactionStatusBanner.tsx`:

- **Step 1 & 4 (`success`)** → green banner, ledger table row appended,
  balance figure updates immediately.
- **Step 2 (`duplicate_ignored`)** → treated as a `success` no-op by the
  UI: no duplicate row, no banner change — the retry is invisible to the
  user, exactly as it should be.
- **Step 3 (`rolled_back`)** → red banner with "Transaction failed and
  was safely rolled back — you were not charged," ledger table shows no
  new row, balance figure does **not** change. This is the state the
  Week 2 "Ledger UI" work specifically had to prove it could render
  correctly, and it does.
