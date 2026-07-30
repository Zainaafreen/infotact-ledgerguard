import { useState } from "react";
import { useTransactions } from "../context/TransactionContext";

function formatCents(cents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

export default function LedgerTable() {
  const { entries, status, submitCharge } = useTransactions();
  const [amount, setAmount] = useState("25.00");
  const [description, setDescription] = useState("API usage overage");
  const [simulateFailure, setSimulateFailure] = useState(false);

  async function handleCharge(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = Math.round(parseFloat(amount) * 100);
    const eventId = simulateFailure
      ? `evt-fail-${Date.now()}` // backend has no live failure injection yet in this snapshot;
      : `evt-${Date.now()}`; // real fault injection is exercised in the mock trace, see docs/
    await submitCharge({ eventId, amountCents, description });
  }

  return (
    <div className="panel">
      <h2>Charge tenant</h2>
      <form className="charge-form" onSubmit={handleCharge}>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount (USD)"
          inputMode="decimal"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description"
          style={{ flex: 1, minWidth: 200 }}
        />
        <button type="submit" disabled={status === "pending"}>
          {status === "pending" ? "Processing…" : "Submit charge"}
        </button>
        <label style={{ fontSize: 12, color: "#8b97a8", display: "flex", alignItems: "center", gap: 6 }}>
          <input
            type="checkbox"
            checked={simulateFailure}
            onChange={(e) => setSimulateFailure(e.target.checked)}
          />
          Tag as failure-simulation event (see docs/rollback-trace-report.md)
        </label>
      </form>

      <h2>Ledger</h2>
      {entries.length === 0 ? (
        <div className="empty-state">
          No transactions yet. Submit a charge above, or see
          docs/rollback-trace-report.md for a scripted end-to-end trace.
        </div>
      ) : (
        <table className="ledger-table">
          <thead>
            <tr>
              <th>Event</th>
              <th>Description</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Balance after</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.eventId}>
                <td>{e.eventId}</td>
                <td>{e.description}</td>
                <td>{formatCents(e.amountCents, e.currency)}</td>
                <td>
                  <span className={`status-chip ${e.status}`}>{e.status}</span>
                </td>
                <td>{formatCents(e.balanceAfterCents, e.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
