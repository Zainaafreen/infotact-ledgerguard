import { config as loadDotenv } from "dotenv";

loadDotenv();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? "development",

  jwt: {
    publicKeyPath: required("JWT_PUBLIC_KEY_PATH", "./keys/jwt_public.pem"),
    issuer: required("JWT_ISSUER", "ledgerguard-auth"),
  },

  mongo: {
    // {orgId} placeholder is substituted per-request by TenantConnectionPool
    uriTemplate: required(
      "MONGO_URI_TEMPLATE",
      "mongodb://localhost:27017/tenant_{orgId}"
    ),
    maxPoolConnections: Number(process.env.MONGO_MAX_POOL_CONNECTIONS ?? 10),
    idleDisconnectMs: Number(process.env.MONGO_IDLE_DISCONNECT_MS ?? 300_000),
  },

  redis: {
    url: required("REDIS_URL", "redis://localhost:6379"),
    lockTtlMs: Number(process.env.REDIS_LOCK_TTL_MS ?? 5000),
  },
} as const;
