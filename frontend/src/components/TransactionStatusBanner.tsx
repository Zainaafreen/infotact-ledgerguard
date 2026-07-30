import { useTransactions } from "../context/TransactionContext";

const ICON: Record<string, string> = {
  success: "✓",
  duplicate: "⚠",
  rolled_back: "✕",
  pending: "…",
};

export default function TransactionStatusBanner() {
  const { notifications, dismissNotification } = useTransactions();

  if (notifications.length === 0) return null;

  return (
    <div className="notification-stack">
      {notifications.map((n) => (
        <div key={n.id} className={`tx-banner ${n.status}`}>
          <span>
            {ICON[n.status] ?? ""} {n.message}
            {n.eventId ? ` (${n.eventId})` : ""}
          </span>
          <button onClick={() => dismissNotification(n.id)} aria-label="Dismiss">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
