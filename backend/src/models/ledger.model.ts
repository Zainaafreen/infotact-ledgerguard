import { Connection, Schema, Model, Document } from "mongoose";

export type LedgerStatus = "pending" | "success" | "failed" | "rolled_back";

export interface LedgerEntry extends Document {
  eventId: string; // idempotency key, unique per tenant
  orgId: string; // redundant-but-defensive: also namespaced by DB itself
  amountCents: number;
  currency: string;
  description: string;
  status: LedgerStatus;
  balanceAfterCents: number;
  createdAt: Date;
  updatedAt: Date;
}

const ledgerSchema = new Schema<LedgerEntry>(
  {
    eventId: { type: String, required: true },
    orgId: { type: String, required: true },
    amountCents: { type: Number, required: true },
    currency: { type: String, required: true, default: "USD" },
    description: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "success", "failed", "rolled_back"],
      required: true,
      default: "pending",
    },
    balanceAfterCents: { type: Number, required: true },
  },
  { timestamps: true }
);

// Idempotency guarantee, layer 2: even if the Redis lock is bypassed
// (e.g. lock expired mid-request due to a slow downstream call), this
// unique index makes a duplicate insert for the same event physically
// impossible at the database level.
ledgerSchema.index({ orgId: 1, eventId: 1 }, { unique: true });

/**
 * Models are bound to a *specific tenant connection*, never to the
 * default global mongoose connection. This is what makes isolation
 * hold even if a developer forgets a `.where({orgId})` clause — the
 * model itself has no way to reach another tenant's cluster.
 */
export function getLedgerModel(conn: Connection): Model<LedgerEntry> {
  return conn.models.LedgerEntry ?? conn.model<LedgerEntry>("LedgerEntry", ledgerSchema);
}
