import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertTriangle, Bell, CheckCircle2, Flag, Info, ShieldAlert } from "lucide-react";
import { BaseModal, ModalSeverity } from "../components/ui/BaseModal";

interface AlertOptions {
  title: string;
  subtitle?: string;
  message: string;
  severity?: ModalSeverity;
  details?: string[];
  buttonLabel?: string;
}

interface ConfirmOptions {
  title: string;
  subtitle?: string;
  message: string;
  severity?: ModalSeverity;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
}

interface CustomOptions {
  title: string;
  subtitle?: string;
  severity?: ModalSeverity;
  maxWidth?: string;
  icon?: React.ReactNode;
  content: (close: () => void) => React.ReactNode;
}

interface ModalContextValue {
  showAlert: (opts: AlertOptions) => void;
  showConfirm: (opts: ConfirmOptions) => void;
  showCustom: (opts: CustomOptions) => void;
  closeModal: () => void;
}

const ModalContext = createContext<ModalContextValue | null>(null);

function severityIcon(severity: ModalSeverity) {
  switch (severity) {
    case "danger":
      return <ShieldAlert className="w-5 h-5 text-red-400" />;
    case "warning":
      return <AlertTriangle className="w-5 h-5 text-amber-400" />;
    case "flag":
      return <Flag className="w-5 h-5 text-orange-400" />;
    case "success":
      return <CheckCircle2 className="w-5 h-5 text-emerald-400" />;
    default:
      return <Info className="w-5 h-5 text-blue-400" />;
  }
}

type ActiveModalState =
  | { type: "alert"; opts: AlertOptions }
  | { type: "confirm"; opts: ConfirmOptions }
  | { type: "custom"; opts: CustomOptions }
  | null;

export const ModalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [active, setActive] = useState<ActiveModalState>(null);
  const [busy, setBusy] = useState(false);

  const closeModal = useCallback(() => {
    setBusy(false);
    setActive(null);
  }, []);

  const showAlert = useCallback((opts: AlertOptions) => setActive({ type: "alert", opts }), []);
  const showConfirm = useCallback((opts: ConfirmOptions) => setActive({ type: "confirm", opts }), []);
  const showCustom = useCallback((opts: CustomOptions) => setActive({ type: "custom", opts }), []);

  return (
    <ModalContext.Provider value={{ showAlert, showConfirm, showCustom, closeModal }}>
      {children}

      {active?.type === "alert" && (
        <BaseModal
          open
          onClose={closeModal}
          title={active.opts.title}
          subtitle={active.opts.subtitle}
          severity={active.opts.severity ?? "info"}
          icon={severityIcon(active.opts.severity ?? "info")}
          footer={
            <button
              type="button"
              onClick={closeModal}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              {active.opts.buttonLabel ?? "Acknowledge"}
            </button>
          }
        >
          <p className="text-slate-200 leading-relaxed">{active.opts.message}</p>
          {active.opts.details && active.opts.details.length > 0 && (
            <ul className="mt-3 space-y-1.5 rounded-lg bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-300 list-disc list-inside">
              {active.opts.details.map((d, i) => (
                <li key={i} className="leading-relaxed">
                  {d}
                </li>
              ))}
            </ul>
          )}
        </BaseModal>
      )}

      {active?.type === "confirm" && (
        <BaseModal
          open
          onClose={closeModal}
          title={active.opts.title}
          subtitle={active.opts.subtitle}
          severity={active.opts.severity ?? "warning"}
          icon={severityIcon(active.opts.severity ?? "warning")}
          footer={
            <>
              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                {active.opts.cancelLabel ?? "Cancel"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    setBusy(true);
                    await active.opts.onConfirm();
                    closeModal();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors"
                style={{
                  backgroundColor:
                    active.opts.severity === "danger"
                      ? "#dc2626"
                      : active.opts.severity === "success"
                      ? "#059669"
                      : "#2563eb",
                }}
              >
                {busy ? "Processing..." : active.opts.confirmLabel ?? "Confirm Action"}
              </button>
            </>
          }
        >
          <p className="text-slate-200 leading-relaxed">{active.opts.message}</p>
        </BaseModal>
      )}

      {active?.type === "custom" && (
        <BaseModal
          open
          onClose={closeModal}
          title={active.opts.title}
          subtitle={active.opts.subtitle}
          severity={active.opts.severity ?? "info"}
          maxWidth={active.opts.maxWidth ?? "760px"}
          icon={active.opts.icon ?? severityIcon(active.opts.severity ?? "info")}
        >
          {active.opts.content(closeModal)}
        </BaseModal>
      )}
    </ModalContext.Provider>
  );
};

export function useModal(): ModalContextValue {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error("useModal must be used inside ModalProvider");
  return ctx;
}
