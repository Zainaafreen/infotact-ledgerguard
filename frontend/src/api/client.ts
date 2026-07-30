const BASE_URL = "/api";

export interface LedgerEntryDTO {
  eventId: string;
  amountCents: number;
  currency: string;
  description: string;
  status: "pending" | "success" | "failed" | "rolled_back";
  balanceAfterCents: number;
  createdAt: string;
}

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("lg_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function devLogin(orgId: string, role: string): Promise<string> {
  const res = await fetch(`${BASE_URL}/auth/dev-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orgId, role }),
  });
  if (!res.ok) throw new Error(`Login failed: ${res.status}`);
  const data = await res.json();
  return data.token as string;
}

export async function fetchLedger(): Promise<{ orgId: string; entries: LedgerEntryDTO[] }> {
  const res = await fetch(`${BASE_URL}/ledger`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch ledger: ${res.status}`);
  return res.json();
}

export interface ChargePayload {
  eventId: string;
  amountCents: number;
  currency?: string;
  description: string;
}

export interface ChargeResponse {
  status: "success" | "duplicate_ignored" | "duplicate_in_flight" | "rolled_back";
  eventId: string;
  balanceAfterCents?: number;
}

export async function postCharge(payload: ChargePayload): Promise<ChargeResponse> {
  const res = await fetch(`${BASE_URL}/ledger/charge`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    return { status: "rolled_back", eventId: payload.eventId };
  }
  return data;
}
