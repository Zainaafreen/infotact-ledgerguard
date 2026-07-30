import Redis from "ioredis";
import { randomUUID } from "crypto";
import { env } from "../config/env";

/**
 * Minimal single-node distributed lock (SET key value NX PX ttl).
 * Sufficient for this stage of the project; a Redlock upgrade across
 * multiple Redis nodes is a documented follow-up for production
 * hardening, not required for the Mid-Project Review.
 */
export class RedisLockService {
  private client: Redis;

  constructor(url: string = env.redis.url) {
    this.client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 2 });
  }

  private lockKey(orgId: string, eventId: string): string {
    return `lock:ledger:${orgId}:${eventId}`;
  }

  /**
   * Attempts to acquire a lock for a given (orgId, eventId) pair.
   * Returns a release token on success, or null if another in-flight
   * request already holds the lock (i.e. this is a duplicate call).
   */
  async acquire(
    orgId: string,
    eventId: string,
    ttlMs: number = env.redis.lockTtlMs
  ): Promise<string | null> {
    const token = randomUUID();
    const key = this.lockKey(orgId, eventId);
    const result = await this.client.set(key, token, "PX", ttlMs, "NX");
    return result === "OK" ? token : null;
  }

  /** Releases the lock only if we still hold it (token match, via Lua for atomicity). */
  async release(orgId: string, eventId: string, token: string): Promise<void> {
    const key = this.lockKey(orgId, eventId);
    const script = `
      if redis.call("GET", KEYS[1]) == ARGV[1] then
        return redis.call("DEL", KEYS[1])
      else
        return 0
      end
    `;
    await this.client.eval(script, 1, key, token);
  }

  async connect(): Promise<void> {
    if (this.client.status === "wait") await this.client.connect();
  }

  async disconnect(): Promise<void> {
    await this.client.quit();
  }
}

export const redisLock = new RedisLockService();
