import React, { useEffect } from "react";
import { X } from "lucide-react";

export type ModalSeverity = "info" | "success" | "warning" | "danger" | "flag";

interface BaseModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  severity?: ModalSeverity;
  icon?: React.ReactNode;
  maxWidth?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const SEVERITY_ACCENTS: Record<ModalSeverity, { border: string; headerBg: string; titleColor: string }> = {
  info: { border: "#2563eb", headerBg: "rgba(37, 99, 235, 0.12)", titleColor: "#93c5fd" },
  success: { border: "#10b981", headerBg: "rgba(16, 185, 129, 0.12)", titleColor: "#6ee7b7" },
  warning: { border: "#f59e0b", headerBg: "rgba(245, 158, 11, 0.14)", titleColor: "#fcd34d" },
  danger: { border: "#ef4444", headerBg: "rgba(239, 68, 68, 0.15)", titleColor: "#fca5a5" },
  flag: { border: "#f97316", headerBg: "rgba(249, 115, 22, 0.15)", titleColor: "#fdba74" },
};

export const BaseModal: React.FC<BaseModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  severity = "info",
  icon,
  maxWidth = "560px",
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const accent = SEVERITY_ACCENTS[severity];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(2, 6, 23, 0.78)", backdropFilter: "blur(4px)" }}
      onClick={onClose}
    >
      <div
        className="w-full rounded-xl bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        style={{
          maxWidth,
          border: `1px solid ${accent.border}`,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.65)",
          animation: "modalFadeIn 160ms ease-out",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-800"
          style={{ backgroundColor: accent.headerBg }}
        >
          <div className="flex items-start gap-3">
            {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
            <div>
              <h3 className="text-base font-semibold tracking-tight" style={{ color: accent.titleColor }}>
                {title}
              </h3>
              {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto text-sm text-slate-200">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 bg-slate-950/70 border-t border-slate-800 flex items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
