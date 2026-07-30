import mongoose, { Connection } from "mongoose";
import { env } from "../config/env";

interface PoolEntry {
  connection: Connection;
  lastUsedAt: number;
}

/**
 * TenantConnectionPool boots, reuses, and disconnects a fully isolated
 * Mongoose connection *per tenant* (per orgId).
 *
 * Why a separate connection instead of a shared connection + `orgId`
 * filter on every query? A forgotten `.where({ orgId })` is a one-line
 * bug that leaks tenant B's data to tenant A. A separate connection
 * object per tenant makes that class of bug structurally impossible —
 * there is no code path by which a query issued on tenant A's
 * connection can ever reach tenant B's database.
 *
 * Connections are cached and reused (fast path). Idle connections
 * beyond `idleDisconnectMs` are swept to cap resource usage, since a
 * SaaS platform may have thousands of tenants but only a handful are
 * active at any moment.
 */
export class TenantConnectionPool {
  private pool = new Map<string, PoolEntry>();
  private sweepTimer: NodeJS.Timeout;

  constructor(
    private uriTemplate: string = env.mongo.uriTemplate,
    private maxConnections: number = env.mongo.maxPoolConnections,
    private idleDisconnectMs: number = env.mongo.idleDisconnectMs
  ) {
    this.sweepTimer = setInterval(() => this.sweepIdle(), 60_000).unref();
  }

  private buildUri(orgId: string): string {
    // orgId is validated (alphanumeric + dash/underscore only) before
    // it ever reaches this template substitution, to prevent connection
    // string injection.
    if (!/^[a-zA-Z0-9_-]+$/.test(orgId)) {
      throw new Error(`Invalid orgId for DB routing: ${orgId}`);
    }
    return this.uriTemplate.replace("{orgId}", orgId);
  }

  /** Get (or lazily open) the isolated connection for a tenant. */
  async getConnection(orgId: string): Promise<Connection> {
    const existing = this.pool.get(orgId);
    if (existing && existing.connection.readyState === 1) {
      existing.lastUsedAt = Date.now();
      return existing.connection;
    }

    if (this.pool.size >= this.maxConnections) {
      this.evictLeastRecentlyUsed();
    }

    const uri = this.buildUri(orgId);
    const connection = mongoose.createConnection(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
    });

    await new Promise<void>((resolve, reject) => {
      connection.once("open", () => resolve());
      connection.once("error", (err) => reject(err));
    });

    this.pool.set(orgId, { connection, lastUsedAt: Date.now() });
    return connection;
  }

  private evictLeastRecentlyUsed(): void {
    let oldestOrgId: string | null = null;
    let oldestTs = Infinity;
    for (const [orgId, entry] of this.pool.entries()) {
      if (entry.lastUsedAt < oldestTs) {
        oldestTs = entry.lastUsedAt;
        oldestOrgId = orgId;
      }
    }
    if (oldestOrgId) void this.disconnect(oldestOrgId);
  }

  private sweepIdle(): void {
    const now = Date.now();
    for (const [orgId, entry] of this.pool.entries()) {
      if (now - entry.lastUsedAt > this.idleDisconnectMs) {
        void this.disconnect(orgId);
      }
    }
  }

  async disconnect(orgId: string): Promise<void> {
    const entry = this.pool.get(orgId);
    if (!entry) return;
    this.pool.delete(orgId);
    await entry.connection.close();
  }

  async disconnectAll(): Promise<void> {
    clearInterval(this.sweepTimer);
    await Promise.all([...this.pool.keys()].map((orgId) => this.disconnect(orgId)));
  }

  /** Diagnostic snapshot used by the isolation audit / ops dashboard. */
  getActiveTenants(): { orgId: string; readyState: number; lastUsedAt: number }[] {
    return [...this.pool.entries()].map(([orgId, entry]) => ({
      orgId,
      readyState: entry.connection.readyState,
      lastUsedAt: entry.lastUsedAt,
    }));
  }
}

export const tenantPool = new TenantConnectionPool();
