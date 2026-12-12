import React from "react";

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "secondary" | "danger" | "warning" | "success" | "ghost";
    size?: "sm" | "md";
    icon?: React.ReactNode;
  }
> = ({ variant = "primary", size = "md", icon, children, className = "", style, ...rest }) => {
  const variantClasses: Record<string, string> = {
    primary: "bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/40",
    secondary: "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700",
    danger: "bg-red-600 hover:bg-red-500 text-white border border-red-500/40",
    warning: "bg-amber-600 hover:bg-amber-500 text-white border border-amber-500/40",
    success: "bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/40",
    ghost: "bg-transparent hover:bg-slate-800/80 text-slate-300 border border-transparent",
  };
  const sizeClasses = size === "sm" ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2 text-xs";

  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses} ${className}`}
      style={style}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
};

export const Card: React.FC<{
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, action, className = "", children }) => (
  <div
    className={`rounded-xl bg-slate-900/90 border border-slate-800 overflow-hidden ${className}`}
    style={{ boxShadow: "0 4px 20px rgba(0, 0, 0, 0.25)" }}
  >
    {(title || action) && (
      <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between gap-3 bg-slate-900">
        <div>
          {title && <h3 className="text-sm font-semibold text-slate-100">{title}</h3>}
          {subtitle && <p className="text-[11px] text-slate-400">{subtitle}</p>}
        </div>
        {action}
      </div>
    )}
    <div className="p-4">{children}</div>
  </div>
);

export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  subtext?: string;
  accentColor?: string;
  icon?: React.ReactNode;
}> = ({ label, value, subtext, accentColor = "#3b82f6" }) => (
  <div
    className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 flex flex-col justify-between"
    style={{ borderLeft: `3px solid ${accentColor}` }}
  >
    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</span>
    <div className="mt-2 text-2xl font-bold text-white tracking-tight">{value}</div>
    {subtext && <div className="mt-1 text-[11px] text-slate-400">{subtext}</div>}
  </div>
);

export const StatusPill: React.FC<{
  label: string;
  tone?: "blue" | "green" | "amber" | "red" | "slate" | "purple";
}> = ({ label, tone = "slate" }) => {
  const tones: Record<string, { bg: string; fg: string; border: string }> = {
    blue: { bg: "rgba(37, 99, 235, 0.16)", fg: "#93c5fd", border: "rgba(59, 130, 246, 0.35)" },
    green: { bg: "rgba(16, 185, 129, 0.16)", fg: "#6ee7b7", border: "rgba(16, 185, 129, 0.35)" },
    amber: { bg: "rgba(245, 158, 11, 0.16)", fg: "#fcd34d", border: "rgba(245, 158, 11, 0.35)" },
    red: { bg: "rgba(239, 68, 68, 0.16)", fg: "#fca5a5", border: "rgba(239, 68, 68, 0.35)" },
    purple: { bg: "rgba(168, 85, 247, 0.16)", fg: "#d8b4fe", border: "rgba(168, 85, 247, 0.35)" },
    slate: { bg: "rgba(100, 116, 139, 0.2)", fg: "#cbd5e1", border: "rgba(148, 163, 184, 0.3)" },
  };
  const t = tones[tone];
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
      style={{ backgroundColor: t.bg, color: t.fg, border: `1px solid ${t.border}` }}
    >
      {label}
    </span>
  );
};

export const FormField: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, hint, children }) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-medium text-slate-300">{label}</span>
      {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
    </div>
    {children}
  </label>
);

export const inputBaseClass =
  "w-full rounded-lg bg-slate-950 border border-slate-700/90 px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors";
