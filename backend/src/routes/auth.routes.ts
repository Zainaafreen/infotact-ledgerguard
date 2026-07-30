import { Router } from "express";
import jwt from "jsonwebtoken";

export const authRouter = Router();

/**
 * DEV-ONLY login stub for Weeks 1-2.
 *
 * The real flow (Week 4) signs tokens with an RS256 private key held
 * only by the auth service; the API Gateway holds just the public key
 * (see middleware/auth.middleware.ts). Until that key material lands,
 * this route signs with a symmetric dev secret purely so the Week 1-2
 * gateway/dashboard flow is demoable end to end. It is gated behind
 * NODE_ENV !== "production" and must not ship past the mid-review build.
 */
authRouter.post("/dev-login", (req, res) => {
  if (process.env.NODE_ENV === "production") {
    res.status(404).end();
    return;
  }

  const { orgId, role = "admin", sub = "dev-user" } = req.body ?? {};
  if (!orgId) {
    res.status(400).json({ error: "orgId is required" });
    return;
  }

  const devSecret = process.env.JWT_DEV_SECRET ?? "dev-only-insecure-secret";
  const token = jwt.sign({ orgId, role, sub }, devSecret, {
    expiresIn: "2h",
    issuer: "ledgerguard-auth-dev",
  });

  res.json({ token, note: "DEV TOKEN — symmetric secret, RS256 lands Week 4" });
});
