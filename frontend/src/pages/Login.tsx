import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { devLogin } from "../api/client";

export default function Login() {
  const [orgId, setOrgId] = useState("company-a");
  const [role, setRole] = useState("admin");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const token = await devLogin(orgId, role);
      localStorage.setItem("lg_token", token);
      localStorage.setItem("lg_org", orgId);
      navigate("/dashboard");
    } catch {
      setError("Could not reach the API gateway. Is the backend running on :4000?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <h1>LedgerGuard</h1>
        <p className="subtitle">Enterprise multi-tenant billing console</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="orgId">Organization</label>
          <input
            id="orgId"
            value={orgId}
            onChange={(e) => setOrgId(e.target.value)}
            placeholder="e.g. company-a"
            required
          />

          <label htmlFor="role">Role</label>
          <select id="role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="admin">Admin</option>
            <option value="billing">Billing</option>
            <option value="viewer">Viewer</option>
          </select>

          {error && <p style={{ color: "#ef5b6c", fontSize: 12, marginTop: 12 }}>{error}</p>}

          <button className="btn-primary" type="submit" disabled={loading}>
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
