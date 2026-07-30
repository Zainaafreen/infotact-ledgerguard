import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Layout from "../components/Layout";
import LedgerTable from "../components/LedgerTable";
import TransactionStatusBanner from "../components/TransactionStatusBanner";
import { useTransactions } from "../context/TransactionContext";
import { fetchLedger } from "../api/client";

export default function Dashboard() {
  const navigate = useNavigate();
  const { setEntries } = useTransactions();
  const orgId = localStorage.getItem("lg_org") ?? "unknown-org";

  useEffect(() => {
    if (!localStorage.getItem("lg_token")) {
      navigate("/");
      return;
    }
    fetchLedger()
      .then((data) => setEntries(data.entries))
      .catch(() => {
        // Backend not reachable in this static preview — that's fine,
        // the charge form + mock rollback logic (docs/) still demonstrate
        // the state machine without a live API.
      });
  }, [navigate, setEntries]);

  return (
    <Layout orgId={orgId}>
      <TransactionStatusBanner />
      <LedgerTable />
    </Layout>
  );
}
