// rollbackTrace.mock.mjs
//
// Mid-Project Review evidence: "State Resiliency: Demonstrate correct
// handling and display of transaction rollback states" + backend
// "Idempotent Ledger" logic from ledger.service.ts / redisLock.service.ts.
//
// Simulates: (1) a clean charge, (2) a retried duplicate request caught
// by the Redis lock, (3) a request that fails mid-transaction due to a
// simulated network timeout and is rolled back atomically, leaving zero
// partial writes and the balance untouched.

import assert from "node:assert/strict";

// --- Fake Redis lock (mirrors services/redisLock.service.ts) ---
class FakeRedisLock {
  constructor() {
    this.locks = new Map();
  }
  acquire(orgId, eventId) {
    const key = `${orgId}:${eventId}`;
    if (this.locks.has(key)) return null; // duplicate in flight
    const token = Math.random().toString(36).slice(2);
    this.locks.set(key, token);
    return token;
  }
  release(orgId, eventId, token) {
    const key = `${orgId}:${eventId}`;
    if (this.locks.get(key) === token) this.locks.delete(key);
  }
}

// --- Fake ledger store with atomic transaction semantics (mirrors
//     Mongoose session.withTransaction in ledger.service.ts) ---
class FakeLedgerStore {
  constructor() {
    this.committed = []; // durable state
  }

  /**
   * Runs `work` against a staging buffer. If `work` throws, nothing in
   * the buffer is copied to `committed` — an atomic all-or-nothing
   * commit, exactly like a Mongo multi-document session transaction
   * aborting on error.
   */
  withTransaction(work) {
    const staged = [];
    const session = {
      write: (doc) => staged.push(doc),
      readCommitted: () => this.committed,
    };
    try {
      work(session);
      this.committed.push(...staged); // commit
      return { aborted: false };
    } catch (err) {
      // staged buffer is simply discarded — rollback
      return { aborted: true, reason: err.message };
    }
  }

  currentBalance(orgId) {
    const entries = this.committed.filter((d) => d.orgId === orgId);
    return entries.length ? entries[entries.length - 1].balanceAfterCents : 0;
  }
}

function chargeTenant(lock, store, { orgId, eventId, amountCents, simulateNetworkFailure = false }) {
  const token = lock.acquire(orgId, eventId);
  if (!token) {
    return { status: "duplicate_in_flight" };
  }

  try {
    // Idempotency pre-check, layer 2 (unique key semantics)
    const already = store.committed.find((d) => d.orgId === orgId && d.eventId === eventId);
    if (already) {
      return { status: "duplicate_ignored", balanceAfterCents: already.balanceAfterCents };
    }

    const result = store.withTransaction((session) => {
      const priorBalance = store.currentBalance(orgId);
      const newBalance = priorBalance - amountCents;

      session.write({ orgId, eventId, amountCents, status: "success", balanceAfterCents: newBalance });

      if (simulateNetworkFailure) {
        // Failure happens *after* the write is staged but *before* commit
        // — exactly the "network timeout mid-flight" scenario from the
        // problem statement. withTransaction discards the staged write.
        throw new Error("Simulated network timeout mid-transaction");
      }
    });

    if (result.aborted) {
      return { status: "rolled_back", reason: result.reason };
    }
    const committedDoc = store.committed.find((d) => d.orgId === orgId && d.eventId === eventId);
    return { status: "success", balanceAfterCents: committedDoc.balanceAfterCents };
  } finally {
    lock.release(orgId, eventId, token);
  }
}

function runRollbackTrace() {
  const lock = new FakeRedisLock();
  const store = new FakeLedgerStore();
  const orgId = "company-a";

  console.log("STEP 1 — clean charge");
  const r1 = chargeTenant(lock, store, { orgId, eventId: "evt-100", amountCents: 2500 });
  assert.equal(r1.status, "success");
  assert.equal(r1.balanceAfterCents, -2500);
  console.log(`  [PASS] Charge committed. Balance: ${r1.balanceAfterCents} cents\n`);

  console.log("STEP 2 — client retries same eventId after a slow response (no real failure)");
  const r2 = chargeTenant(lock, store, { orgId, eventId: "evt-100", amountCents: 2500 });
  assert.equal(r2.status, "duplicate_ignored");
  assert.equal(store.committed.filter((d) => d.eventId === "evt-100").length, 1);
  console.log("  [PASS] Retry recognized as duplicate — no second charge created\n");

  console.log("STEP 3 — genuine network timeout mid-transaction (new eventId)");
  const r3 = chargeTenant(lock, store, {
    orgId,
    eventId: "evt-101",
    amountCents: 4000,
    simulateNetworkFailure: true,
  });
  assert.equal(r3.status, "rolled_back");
  const leaked = store.committed.find((d) => d.eventId === "evt-101");
  assert.equal(leaked, undefined, "No partial write should survive a rolled-back transaction");
  assert.equal(store.currentBalance(orgId), -2500, "Balance must be unchanged after rollback");
  console.log(`  [PASS] Transaction rolled back cleanly. Balance still: ${store.currentBalance(orgId)} cents`);
  console.log("  [PASS] No orphaned/partial ledger row from the failed attempt\n");

  console.log("STEP 4 — client retries evt-101 after the rollback (should succeed exactly once)");
  const r4 = chargeTenant(lock, store, { orgId, eventId: "evt-101", amountCents: 4000 });
  assert.equal(r4.status, "success");
  assert.equal(r4.balanceAfterCents, -6500);
  console.log(`  [PASS] Retry after rollback succeeds exactly once. Balance: ${r4.balanceAfterCents} cents\n`);

  console.log("ROLLBACK / STATE RESILIENCY TRACE: ALL CHECKS PASSED");
  console.log(
    "\nFrontend mapping (TransactionContext.tsx): STEP1 -> 'success', STEP2 -> 'success' (idempotent, no UI change)," +
      " STEP3 -> 'rolled_back' (red banner + balance unchanged), STEP4 -> 'success' (green banner, balance updates)."
  );
}

runRollbackTrace();
