import Sidebar from "./Sidebar";
import { useTransactions } from "../context/TransactionContext";

function formatCents(cents: number | null): string {
  if (cents === null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export default function Layout({ orgId, children }: { orgId: string; children: React.ReactNode }) {
  const { balanceAfterCents } = useTransactions();

  return (
    <div className="app-shell">
      <Sidebar orgId={orgId} />
      <main className="main-content">
        <div className="topbar">
          <h1>Billing Ledger</h1>
          <div className="balance-pill">
            Current balance
            <span className="value">{formatCents(balanceAfterCents)}</span>
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}
