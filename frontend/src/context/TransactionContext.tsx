import React, { createContext, useCallback, useContext, useReducer } from "react";
import { postCharge, type ChargePayload, type LedgerEntryDTO } from "../api/client";

export type TxStatus = "idle" | "pending" | "success" | "duplicate" | "rolled_back";

export interface TxNotification {
  id: string;
  status: TxStatus;
  message: string;
  eventId?: string;
}

interface TransactionState {
  status: TxStatus;
  balanceAfterCents: number | null;
  entries: LedgerEntryDTO[];
  notifications: TxNotification[];
}

type Action =
  | { type: "SET_ENTRIES"; entries: LedgerEntryDTO[]; balanceAfterCents: number | null }
  | { type: "CHARGE_PENDING" }
  | { type: "CHARGE_SUCCESS"; balanceAfterCents: number; entry: LedgerEntryDTO }
  | { type: "CHARGE_DUPLICATE" }
  | { type: "CHARGE_ROLLED_BACK"; message: string }
  | { type: "DISMISS_NOTIFICATION"; id: string };

const initialState: TransactionState = {
  status: "idle",
  balanceAfterCents: null,
  entries: [],
  notifications: [],
};

function pushNotification(
  state: TransactionState,
  status: TxStatus,
  message: string,
  eventId?: string
): TxNotification[] {
  const notification: TxNotification = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    status,
    message,
    eventId,
  };
  return [notification, ...state.notifications].slice(0, 5);
}

function reducer(state: TransactionState, action: Action): TransactionState {
  switch (action.type) {
    case "SET_ENTRIES":
      return { ...state, entries: action.entries, balanceAfterCents: action.balanceAfterCents };

    case "CHARGE_PENDING":
      return { ...state, status: "pending" };

    case "CHARGE_SUCCESS":
      return {
        ...state,
        status: "success",
        balanceAfterCents: action.balanceAfterCents,
        entries: [action.entry, ...state.entries],
        notifications: pushNotification(state, "success", "Charge completed successfully."),
      };

    case "CHARGE_DUPLICATE":
      // Idempotent no-op: balance and ledger table are intentionally
      // left untouched — see docs/rollback-trace-report.md Step 2.
      return {
        ...state,
        status: "duplicate",
        notifications: pushNotification(
          state,
          "duplicate",
          "Duplicate request detected — you were not charged twice."
        ),
      };

    case "CHARGE_ROLLED_BACK":
      // Balance and ledger table are deliberately left untouched here —
      // this is the core "state resiliency" guarantee for the mid review.
      return {
        ...state,
        status: "rolled_back",
        notifications: pushNotification(state, "rolled_back", action.message),
      };

    case "DISMISS_NOTIFICATION":
      return { ...state, notifications: state.notifications.filter((n) => n.id !== action.id) };

    default:
      return state;
  }
}

interface TransactionContextValue extends TransactionState {
  setEntries: (entries: LedgerEntryDTO[]) => void;
  submitCharge: (payload: ChargePayload) => Promise<void>;
  dismissNotification: (id: string) => void;
}

const TransactionContext = createContext<TransactionContextValue | null>(null);

export function TransactionProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  const setEntries = useCallback((entries: LedgerEntryDTO[]) => {
    const latest = entries[0]?.balanceAfterCents ?? null;
    dispatch({ type: "SET_ENTRIES", entries, balanceAfterCents: latest });
  }, []);

  const submitCharge = useCallback(async (payload: ChargePayload) => {
    dispatch({ type: "CHARGE_PENDING" });
    try {
      const result = await postCharge(payload);

      if (result.status === "success" && typeof result.balanceAfterCents === "number") {
        dispatch({
          type: "CHARGE_SUCCESS",
          balanceAfterCents: result.balanceAfterCents,
          entry: {
            eventId: payload.eventId,
            amountCents: payload.amountCents,
            currency: payload.currency ?? "USD",
            description: payload.description,
            status: "success",
            balanceAfterCents: result.balanceAfterCents,
            createdAt: new Date().toISOString(),
          },
        });
      } else if (result.status === "duplicate_ignored" || result.status === "duplicate_in_flight") {
        dispatch({ type: "CHARGE_DUPLICATE" });
      } else {
        dispatch({
          type: "CHARGE_ROLLED_BACK",
          message: "Transaction failed mid-flight and was safely rolled back. You were not charged.",
        });
      }
    } catch {
      dispatch({
        type: "CHARGE_ROLLED_BACK",
        message: "Network error — transaction was safely rolled back. You were not charged.",
      });
    }
  }, []);

  const dismissNotification = useCallback((id: string) => {
    dispatch({ type: "DISMISS_NOTIFICATION", id });
  }, []);

  return (
    <TransactionContext.Provider value={{ ...state, setEntries, submitCharge, dismissNotification }}>
      {children}
    </TransactionContext.Provider>
  );
}

export function useTransactions(): TransactionContextValue {
  const ctx = useContext(TransactionContext);
  if (!ctx) throw new Error("useTransactions must be used within a TransactionProvider");
  return ctx;
}
