import { Connection } from "mongoose";
import { LedgerGuardError } from "../middleware/errorHandler";
import { getLedgerModel } from "../models/ledger.model";
import { redisLock } from "./redisLock.service";

export interface ChargeRequest {
  orgId: string;
  eventId: string; // idempotency key supplied by the caller (e.g. client-generated UUID)
  amountCents: number;
  currency: string;
  description: string;
}

export interface ChargeResult {
  status: "success" | "duplicate_ignored";
  eventId: string;
  balanceAfterCents: number;
}

/**
 * Runs a billing charge as an idempotent, atomic operation.
 *
 * Failure-mode this exists to solve: the client's network times out
 * *after* the server already committed the charge. The client, seeing
 * no response, retries with the same eventId. Naively this double-bills
 * the customer. LedgerGuard prevents it two ways:
 *
 *   1. Redis lock on (orgId, eventId) — rejects concurrent duplicate
 *      in-flight requests immediately.
 *   2. MongoDB unique index on (orgId, eventId) inside a session
 *      transaction — if the retry arrives *after* the first request
 *      already committed, the transaction aborts cleanly instead of
 *      inserting a second ledger row, and any partial writes made
 *      before the duplicate-key error (e.g. a balance debit) are
 *      rolled back atomically by the session.
 */
export async function chargeTenant(
  conn: Connection,
  req: ChargeRequest
): Promise<ChargeResult> {
  const lockToken = await redisLock.acquire(req.orgId, req.eventId);
  if (!lockToken) {
    throw new LedgerGuardError(
      409,
      "Duplicate request already in flight for this eventId",
      "DUPLICATE_IN_FLIGHT"
    );
  }

  const Ledger = getLedgerModel(conn);
  const session = await conn.startSession();

  try {
    let result: ChargeResult | null = null;

    await session.withTransaction(async () => {
      // Idempotency pre-check inside the transaction: if this eventId
      // already resolved (e.g. a prior attempt committed just before a
      // network blip made the client think it failed), treat the retry
      // as a no-op success rather than re-charging.
      const existing = await Ledger.findOne({
        orgId: req.orgId,
        eventId: req.eventId,
      }).session(session);

      if (existing) {
        result = {
          status: "duplicate_ignored",
          eventId: req.eventId,
          balanceAfterCents: existing.balanceAfterCents,
        };
        return;
      }

      const priorEntry = await Ledger.findOne({ orgId: req.orgId })
        .sort({ createdAt: -1 })
        .session(session);
      const priorBalance = priorEntry?.balanceAfterCents ?? 0;
      const newBalance = priorBalance - req.amountCents;

      const createdDocs = await Ledger.create(
        [
          {
            eventId: req.eventId,
            orgId: req.orgId,
            amountCents: req.amountCents,
            currency: req.currency,
            description: req.description,
            status: "success",
            balanceAfterCents: newBalance,
          },
        ],
        { session }
      );
      const created = createdDocs[0];
      if (!created) {
        throw new LedgerGuardError(500, "Ledger.create returned no document", "TX_CREATE_EMPTY");
      }

      result = {
        status: "success",
        eventId: req.eventId,
        balanceAfterCents: created.balanceAfterCents,
      };
    });

    if (!result) {
      throw new LedgerGuardError(500, "Transaction produced no result", "TX_EMPTY");
    }
    return result;
  } catch (err) {
    // withTransaction already aborted + rolled back all writes made in
    // this session. We just re-surface a clean error to the caller.
    throw new LedgerGuardError(
      500,
      `Charge failed and was rolled back: ${(err as Error).message}`,
      "CHARGE_ROLLED_BACK"
    );
  } finally {
    await session.endSession();
    await redisLock.release(req.orgId, req.eventId, lockToken);
  }
}
