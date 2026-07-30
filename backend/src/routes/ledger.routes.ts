import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware";
import { tenantPool } from "../db/tenantPool";
import { getLedgerModel } from "../models/ledger.model";
import { chargeTenant } from "../services/ledger.service";
import { LedgerGuardError } from "../middleware/errorHandler";

export const ledgerRouter = Router();

ledgerRouter.use(requireAuth);

/** List ledger entries for the authenticated tenant only. */
ledgerRouter.get("/", async (req, res, next) => {
  try {
    const orgId = req.auth!.orgId;
    const conn = await tenantPool.getConnection(orgId);
    const Ledger = getLedgerModel(conn);
    const entries = await Ledger.find({ orgId }).sort({ createdAt: -1 }).limit(200);
    res.json({ orgId, entries });
  } catch (err) {
    next(err);
  }
});

/** Create an idempotent charge for the authenticated tenant. */
ledgerRouter.post("/charge", async (req, res, next) => {
  try {
    const orgId = req.auth!.orgId;
    const { eventId, amountCents, currency = "USD", description } = req.body ?? {};

    if (!eventId || typeof amountCents !== "number" || !description) {
      throw new LedgerGuardError(400, "eventId, amountCents, description are required");
    }

    const conn = await tenantPool.getConnection(orgId);
    const result = await chargeTenant(conn, {
      orgId,
      eventId,
      amountCents,
      currency,
      description,
    });

    res.status(result.status === "success" ? 201 : 200).json(result);
  } catch (err) {
    next(err);
  }
});
