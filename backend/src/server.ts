import express from "express";
import cors from "cors";
import helmet from "helmet";
import http from "http";
import { Server as SocketIOServer } from "socket.io";
import { env } from "./config/env";
import { authRouter } from "./routes/auth.routes";
import { ledgerRouter } from "./routes/ledger.routes";
import { errorHandler } from "./middleware/errorHandler";
import { tenantPool } from "./db/tenantPool";

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", activeTenants: tenantPool.getActiveTenants().length });
});

app.use("/auth", authRouter);
app.use("/ledger", ledgerRouter);

app.use(errorHandler);

const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, { cors: { origin: "*" } });

// Real-time transaction status pushes to the dashboard (success / failed /
// rolled_back), consumed by frontend/src/context/TransactionContext.tsx.
io.on("connection", (socket) => {
  socket.on("subscribe:org", (orgId: string) => {
    socket.join(`org:${orgId}`);
  });
});

export function emitTransactionUpdate(
  orgId: string,
  payload: { eventId: string; status: string; balanceAfterCents?: number }
): void {
  io.to(`org:${orgId}`).emit("transaction:update", payload);
}

httpServer.listen(env.port, () => {
  console.log(`[LedgerGuard] API Gateway listening on :${env.port} (${env.nodeEnv})`);
});

process.on("SIGTERM", async () => {
  await tenantPool.disconnectAll();
  httpServer.close(() => process.exit(0));
});
