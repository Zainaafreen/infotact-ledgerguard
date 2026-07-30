import type { NextFunction, Request, Response } from "express";

export class LedgerGuardError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "LedgerGuardError";
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof LedgerGuardError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }

  console.error("[LedgerGuard] Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
}
