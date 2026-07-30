
export default function Sidebar({ orgId }: { orgId: string }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="dot" />
        LedgerGuard
      </div>
      <nav>
        <div className="nav-item active">Billing Ledger</div>
        <div className="nav-item">Analytics (Week 3)</div>
        <div className="nav-item">API Keys (Week 4)</div>
        <div className="nav-item">Settings</div>
      </nav>
      <div className="tenant-badge">
        Signed in as tenant
        <br />
        <strong style={{ color: "#e6ebf1" }}>{orgId}</strong>
      </div>
    </aside>
  );
}
