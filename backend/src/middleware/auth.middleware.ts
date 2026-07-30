import fs from "fs";
import path from "path";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

/**
 * Shape of the decoded JWT payload. Tokens are signed asymmetrically
 * (RS256) by the auth service — this gateway only ever holds the
 * *public* key, so it can verify but never forge tokens.
 */
export interface LedgerGuardJwtPayload {
  sub: string; // user id
  orgId: string; // tenant identifier — drives DB routing
  role: "admin" | "billing" | "viewer";
  iss: string;
  iat: number;
  exp: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: LedgerGuardJwtPayload;
    }
  }
}

let cachedPublicKey: string | null = null;

function loadPublicKey(): string {
  if (cachedPublicKey) return cachedPublicKey;
  const resolved = path.resolve(process.cwd(), env.jwt.publicKeyPath);
  try {
    cachedPublicKey = fs.readFileSync(resolved, "utf8");
  } catch {
    // Week 4 delivers the real RSA-256 key material + rotation.
    // Until then, dev/mid-review mode uses a locally generated dev key
    // so the auth flow is fully exercisable end to end.
    cachedPublicKey = process.env.JWT_DEV_PUBLIC_KEY ?? "";
  }
  return cachedPublicKey;
}

/**
 * Verifies the asymmetric JWT signature, then extracts `orgId` so
 * downstream middleware can hand the request to the correct isolated
 * tenant connection. Rejects unsigned / mis-signed / expired tokens.
 */
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing bearer token" });
    return;
  }

  const token = header.slice("Bearer ".length);

  try {
    const publicKey = loadPublicKey();
    const decoded = jwt.verify(token, publicKey, {
      algorithms: ["RS256"],
      issuer: env.jwt.issuer,
    }) as LedgerGuardJwtPayload;

    if (!decoded.orgId) {
      res.status(400).json({ error: "Token missing orgId claim" });
      return;
    }

    req.auth = decoded;
    next();
  } catch (err) {
    res.status(401).json({ error: "Invalid or expired token", detail: (err as Error).message });
  }
}

/** Simple RBAC guard, composable after requireAuth. */
export function requireRole(...roles: LedgerGuardJwtPayload["role"][]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      res.status(403).json({ error: "Insufficient role" });
      return;
    }
    next();
  };
}
