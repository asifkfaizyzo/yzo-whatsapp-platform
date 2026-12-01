// admin-web/src/pages/Tenants/comps/modals/TenantDetailModal.jsx (do not remove this comment)
import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Copy,
  Check,
  LayoutGrid,
  CreditCard,
  Users,
  Shield,
  KeyRound,
  Pencil,
  ShieldBan,
  ShieldCheck,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import {
  AccountStatusBadge,
  SubscriptionStatusBadge,
  OnboardingStatusBadge,
} from "../TenantBadges";
import { formatDate } from "../../tenant.constants";
import TenantOverviewTab from "./tabs/TenantOverviewTab";
import TenantSubscriptionTab from "./tabs/TenantSubscriptionTab";
import TenantTeamTab from "./tabs/TenantTeamTab";
import TenantSessionsTab from "./tabs/TenantSessionsTab";
import TenantCredentialsTab from "./tabs/TenantCredentialsTab";

const TABS = [
  { key: "overview", label: "Overview", icon: LayoutGrid },
  { key: "subscription", label: "Subscription & Billing", icon: CreditCard },
  { key: "team", label: "Team & Agents", icon: Users },
  { key: "sessions", label: "Sessions & Security", icon: Shield },
  { key: "credentials", label: "Credentials", icon: KeyRound },
];

const TenantDetailModal = ({
  isOpen,
  onClose,
  tenant,
  loading = false,
  onEdit,
  onBlock,
  onUnblock,
  onDelete,
  onForceLogout,
  onRevealTempPassword,
  onRegenerateTempPassword,
  onToggleAgentStatus,
}) => {
  const [activeTab, setActiveTab] = useState("overview");
  const [copiedId, setCopiedId] = useState(false);
  const scrollBodyRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab("overview");
    }
  }, [isOpen, tenant?.id]);

  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const handleCopyId = async () => {
    if (!tenant?.id) return;
    await navigator.clipboard.writeText(tenant.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const accountStatus = (tenant?.account?.status || "ACTIVE").toUpperCase();
  const isBlocked = accountStatus === "BLOCKED";
  const isDeleted = accountStatus === "DELETED";
  const agentCount = tenant?.agents?.length ?? tenant?.counts?.agents ?? 0;

  return (
    <AnimatePresence>
      {isOpen && tenant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          onClick={onClose}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
          />

          {/* Modal Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] w-full max-w-5xl h-[85vh] max-h-[800px] min-h-[520px] shrink-0 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Summary Header (Clean Typographic Hierarchy — No Fake Initials Avatar) */}
            <div className="px-6 pt-5 pb-4 bg-white flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-slate-900 tracking-tight truncate">
                    {tenant.tenantName || "Unnamed Organization"}
                  </h2>

                  {tenant.isEmailVerified && (
                    <CheckCircle2
                      size={15}
                      className="text-[#125FE2] shrink-0"
                      title="Verified Email"
                    />
                  )}

                  {tenant.username && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200/70">
                      @{tenant.username}
                    </span>
                  )}

                  <AccountStatusBadge status={accountStatus} />
                  <SubscriptionStatusBadge
                    state={tenant.subscription?.state}
                    inGrace={tenant.subscription?.inGrace}
                  />
                  {tenant.onboarding?.status &&
                    tenant.onboarding.status !== "COMPLETED" && (
                      <OnboardingStatusBadge
                        status={tenant.onboarding.status}
                      />
                    )}
                </div>

                {/* Metadata Bar */}
                <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400 tnum">
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-50 hover:bg-[#125FE2]/[0.07] border border-slate-200/80 hover:border-[#125FE2]/25 font-mono text-[11px] text-slate-500 hover:text-[#125FE2] transition-colors"
                    title="Copy Organization ID"
                  >
                    <span>ID: {tenant.id}</span>
                    {copiedId ? (
                      <Check size={11} className="text-emerald-600" />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-500 font-medium">
                    {tenant.email || "—"}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span>Created {formatDate(tenant.createdAt)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Recessed Dock-Style Tab Bar */}
            <div className="px-6 pb-3 bg-white border-b border-slate-200/80 shrink-0">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200/70 overflow-x-auto [&::-webkit-scrollbar]:hidden">
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;

                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={`relative py-2 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors focus:outline-none ${
                        isActive
                          ? "text-white"
                          : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                      }`}
                    >
                      {/* Gliding Flat Solid Blue Tile */}
                      {isActive && (
                        <motion.div
                          layoutId="tenantDetailModalTab"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 32,
                          }}
                          className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
                        />
                      )}

                      <Icon size={14} className="relative z-10 shrink-0" />
                      <span className="relative z-10">{tab.label}</span>

                      {tab.key === "team" && (
                        <span
                          className={`relative z-10 px-1.5 py-0.2 rounded-md text-[10.5px] font-semibold tnum transition-colors ${
                            isActive
                              ? "bg-white/20 text-white"
                              : "bg-slate-200/80 text-slate-600"
                          }`}
                        >
                          {agentCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Tab Body */}
            <div
              ref={scrollBodyRef}
              className="flex-1 min-h-0 overflow-y-scroll [scrollbar-gutter:stable] p-5 sm:p-6 bg-[#F8FAFC]"
            >
              {loading && !tenant.counts ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-24 bg-white rounded-2xl border border-slate-200/60" />
                  <div className="h-48 bg-white rounded-2xl border border-slate-200/60" />
                </div>
              ) : (
                <div className="min-h-full">
                  {activeTab === "overview" && (
                    <TenantOverviewTab tenant={tenant} />
                  )}
                  {activeTab === "subscription" && (
                    <TenantSubscriptionTab tenant={tenant} />
                  )}
                  {activeTab === "team" && (
                    <TenantTeamTab
                      tenant={tenant}
                      onToggleAgentStatus={onToggleAgentStatus}
                      onForceLogoutAgent={onForceLogout}
                    />
                  )}
                  {activeTab === "sessions" && (
                    <TenantSessionsTab
                      tenant={tenant}
                      onForceLogout={onForceLogout}
                    />
                  )}
                  {activeTab === "credentials" && (
                    <TenantCredentialsTab
                      tenant={tenant}
                      onRevealTempPassword={onRevealTempPassword}
                      onRegenerateTempPassword={onRegenerateTempPassword}
                    />
                  )}
                </div>
              )}
            </div>

            {/* Footer Quick Actions */}
            <div className="px-6 py-3.5 border-t border-slate-200/80 bg-white flex items-center justify-between flex-wrap gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDelete?.(tenant)}
                  className="px-3.5 h-9 rounded-xl border border-rose-200/90 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 size={14} />
                  <span>
                    {isDeleted ? "Permanently Delete" : "Delete Organization"}
                  </span>
                </button>

                {!isDeleted &&
                  (isBlocked ? (
                    <button
                      type="button"
                      onClick={() => onUnblock?.(tenant.id)}
                      className="px-3.5 h-9 rounded-xl border border-emerald-200/90 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ShieldCheck size={14} />
                      <span>Unblock Account</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onBlock?.(tenant)}
                      className="px-3.5 h-9 rounded-xl border border-amber-200/90 text-amber-700 hover:bg-amber-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ShieldBan size={14} />
                      <span>Block Account</span>
                    </button>
                  ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary h-9 px-4 text-xs rounded-xl"
                >
                  Close
                </button>
                {!isDeleted && (
                  <button
                    type="button"
                    onClick={() => onEdit?.(tenant)}
                    className="btn-primary h-9 px-4 text-xs gap-1.5 rounded-xl"
                  >
                    <Pencil size={13} />
                    <span>Edit Profile</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default TenantDetailModal;
