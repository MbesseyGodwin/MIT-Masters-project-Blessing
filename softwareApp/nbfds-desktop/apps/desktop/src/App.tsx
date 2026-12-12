import React, { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Cpu,
  FileClock,
  Flag,
  ListOrdered,
  Lock,
  LogOut,
  Send,
  Shield,
  ShieldBan,
  SlidersHorizontal,
  UserCheck,
  WifiOff,
} from "lucide-react";
import { ModalProvider, useModal } from "./context/ModalContext";
import { Button, StatusPill } from "./components/ui/Primitives";
import { LiveTransferDemoModal } from "./components/domain/LiveTransferDemoModal";
import { DashboardPage } from "./pages/DashboardPage";
import { TransactionsPage } from "./pages/TransactionsPage";
import { CriteriaManagerPage } from "./pages/CriteriaManagerPage";
import { ScorerPage } from "./pages/ScorerPage";
import { AlertsPage } from "./pages/AlertsPage";
import { WatchlistRulesPage } from "./pages/WatchlistRulesPage";
import { BatchBenchmarksPage } from "./pages/BatchBenchmarksPage";
import { AuditChangeLogPage } from "./pages/AuditChangeLogPage";
import { DocsApiPage } from "./pages/DocsApiPage";
import type { LocalUser, SystemInfo } from "./types/window";

type NavKey =
  | "dashboard"
  | "transactions"
  | "criteria"
  | "scorer"
  | "alerts"
  | "rules"
  | "batch"
  | "audit"
  | "docs";

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ReactNode }> = [
  { key: "dashboard", label: "Operations Dashboard", icon: <Activity className="w-4 h-4" /> },
  { key: "transactions", label: "All Transactions", icon: <ListOrdered className="w-4 h-4" /> },
  { key: "criteria", label: "Fraud Criteria & Params", icon: <SlidersHorizontal className="w-4 h-4" /> },
  { key: "scorer", label: "Transaction Scorer", icon: <Cpu className="w-4 h-4" /> },
  { key: "alerts", label: "Alert Triage Queue", icon: <Flag className="w-4 h-4" /> },
  { key: "rules", label: "Watchlist & Rules", icon: <ShieldBan className="w-4 h-4" /> },
  { key: "batch", label: "Batch & Benchmarks", icon: <BarChart3 className="w-4 h-4" /> },
  { key: "audit", label: "Audit & Change-Log", icon: <FileClock className="w-4 h-4" /> },
  { key: "docs", label: "Offline Docs & API", icon: <BookOpen className="w-4 h-4" /> },
];

const NbfdsShell: React.FC = () => {
  const { showAlert, showConfirm } = useModal();
  const [user, setUser] = useState<LocalUser | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [activeNav, setActiveNav] = useState<NavKey>("dashboard");
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [username, setUsername] = useState("analyst");
  const [password, setPassword] = useState("analyst123");

  useEffect(() => {
    window.nbfds?.getSystemInfo().then(setSystemInfo).catch(() => {});
  }, []);

  const handleLogin = async (u = username, p = password) => {
    const auth = await window.nbfds.login(u, p);
    if (!auth) {
      showAlert({
        title: "Offline Authentication Failed",
        message: "Invalid local username or password. Use the quick demo role buttons below.",
        severity: "danger",
      });
      return;
    }
    setUser(auth);
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div
          className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-7 space-y-5 shadow-2xl"
          style={{ boxShadow: "0 24px 64px rgba(0,0,0,0.6)" }}
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-400">
              <Shield className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white tracking-tight">NBFDS Fraud Detection</h1>
              <p className="text-xs text-slate-400">Nigerian Banking Hybrid ML + XAI Desktop Workstation</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusPill label="100% OFFLINE MODE" tone="green" />
            <StatusPill label="SQLITE AUTO-INITIALIZED" tone="blue" />
            {systemInfo?.engineReady && <StatusPill label="100-TREE GBDT READY" tone="purple" />}
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-medium text-slate-400">Local Operator Username</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-400">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>
            <Button className="w-full py-2.5" icon={<Lock className="w-3.5 h-3.5" />} onClick={() => handleLogin()}>
              Sign In Offline
            </Button>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-[11px] text-slate-400">Quick Role Login (UML Use Case Actors):</div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                icon={<UserCheck className="w-3.5 h-3.5" />}
                onClick={() => handleLogin("analyst", "analyst123")}
              >
                Fraud Analyst
              </Button>
              <Button
                variant="secondary"
                icon={<ShieldBan className="w-3.5 h-3.5" />}
                onClick={() => handleLogin("compliance", "compliance123")}
              >
                Risk &amp; Compliance
              </Button>
            </div>
          </div>
          <p className="text-[10px] text-slate-500 text-center">
            Miva Open University MIT Capstone • Blessing Nnabuife (2025/B/MIT/1370)
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 bg-slate-900/95 border-r border-slate-800 flex flex-col justify-between">
        <div>
          <div className="px-4 py-4 border-b border-slate-800 flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white leading-tight">NBFDS</div>
              <div className="text-[10px] text-slate-400">Offline Banking Guard</div>
            </div>
          </div>

          <div className="px-3 pt-3">
            <Button
              variant="success"
              className="w-full py-2"
              icon={<Send className="w-3.5 h-3.5" />}
              onClick={() => setDemoModalOpen(true)}
            >
              Live Transfer Demo
            </Button>
          </div>

          <nav className="p-2.5 space-y-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveNav(item.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  activeNav === item.key
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/80"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="p-3 border-t border-slate-800 space-y-2.5">
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                <WifiOff className="w-3 h-3" /> OFFLINE ENGINE
              </span>
              <span className="text-[10px] font-mono text-slate-500">v{systemInfo?.version ?? "1.0.0"}</span>
            </div>
            <div className="text-[11px] font-semibold text-white truncate">{user.full_name}</div>
            <div className="text-[10px] text-slate-400">{user.role}</div>
          </div>

          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              onClick={() =>
                handleLogin(
                  user.role === "FRAUD_ANALYST" ? "compliance" : "analyst",
                  user.role === "FRAUD_ANALYST" ? "compliance123" : "analyst123"
                )
              }
            >
              Switch Role
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<LogOut className="w-3.5 h-3.5" />}
              onClick={() =>
                showConfirm({
                  title: "Sign Out of NBFDS?",
                  message: "All scored transactions, alerts, and audit logs remain safely persisted in local SQLite.",
                  severity: "info",
                  confirmLabel: "Sign Out",
                  onConfirm: () => setUser(null),
                })
              }
            />
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-6 overflow-y-auto h-screen">
        {activeNav === "dashboard" && <DashboardPage key={`dash-${refreshTick}`} user={user} />}
        {activeNav === "transactions" && (
          <TransactionsPage
            key={`txns-${refreshTick}`}
            user={user}
            onOpenTransferDemo={() => setDemoModalOpen(true)}
          />
        )}
        {activeNav === "criteria" && <CriteriaManagerPage user={user} />}
        {activeNav === "scorer" && <ScorerPage user={user} />}
        {activeNav === "alerts" && <AlertsPage key={`alerts-${refreshTick}`} user={user} />}
        {activeNav === "rules" && <WatchlistRulesPage user={user} />}
        {activeNav === "batch" && <BatchBenchmarksPage user={user} />}
        {activeNav === "audit" && <AuditChangeLogPage key={`audit-${refreshTick}`} user={user} />}
        {activeNav === "docs" && <DocsApiPage systemInfo={systemInfo} />}
      </main>

      <LiveTransferDemoModal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        user={user}
        onTransferCompleted={() => setRefreshTick((t) => t + 1)}
      />
    </div>
  );
};

export const App: React.FC = () => (
  <ModalProvider>
    <NbfdsShell />
  </ModalProvider>
);

export default App;
