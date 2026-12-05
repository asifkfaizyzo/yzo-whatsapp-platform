// admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/TenantSubscriptionTab.jsx (do not remove this comment)
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faLayerGroup,
  faSliders,
  faPuzzlePiece,
  faFileInvoiceDollar,
  faSyncAlt,
  faTimes,
  faExchangeAlt,
  faCalendarPlus,
  faClock,
  faBan,
  faUnlock,
  faCheckCircle,
  faExclamationTriangle,
  faInfoCircle,
  faBolt,
  faShieldAlt,
  faCheck,
} from "@fortawesome/free-solid-svg-icons";
import { ToneBadge } from "../../../TenantBadges";
import { formatDate } from "../../../../tenant.constants";
import {
  getSubscriptionByTenantId as getTenantSubscription,
  getPlansCatalog as getSubscriptionPlans,
  assignSubscriptionPlan,
  migrateSubscriptionPlan,
  extendSubscriptionPeriod,
  extendSubscriptionGrace,
  blockSubscription,
  unblockSubscription,
  clearStagedSubscriptionPlan,
} from "../../../../../../api/subscriptions";
import StyledSelect from "../../../../../../components/common/StyledSelect";
import { useTabFeedback, TabFeedbackBanner } from "../TenantDetailModal";
import SubPlanLifecycleView from "./tabs/SubPlanLifecycleView";
import SubLimitsOverridesView from "./tabs/SubLimitsOverridesView";
import SubAddOnsView from "./tabs/SubAddOnsView";
import SubBillingHistoryView from "./tabs/SubBillingHistoryView";

const ACTION_CONFIG = {
  ASSIGN: {
    title: "Assign Subscription Plan",
    subtitle:
      "Activate or switch this tenant directly onto a catalog plan with custom billing cycle and trial options.",
    icon: faBolt,
    tone: "blue",
    iconBox: "bg-[#125FE2]/10 border-[#125FE2]/20 text-[#125FE2]",
    submitLabel: "Assign Plan Now",
  },
  MIGRATE: {
    title: "Migrate Tenant Plan",
    subtitle:
      "Move this tenant to a target catalog plan immediately or stage the migration for the next renewal boundary.",
    icon: faExchangeAlt,
    tone: "blue",
    iconBox: "bg-[#125FE2]/10 border-[#125FE2]/20 text-[#125FE2]",
    submitLabel: "Confirm Plan Migration",
  },
  EXTEND: {
    title: "Extend Current Billing Period",
    subtitle:
      "Grant complimentary days or set an explicit new billing period end date without charging the tenant.",
    icon: faCalendarPlus,
    tone: "emerald",
    iconBox: "bg-emerald-50 border-emerald-200/80 text-emerald-600",
    submitLabel: "Apply Period Extension",
  },
  GRACE: {
    title: "Grant / Extend Grace Window",
    subtitle:
      "Provide temporary breathing room during payment recovery so workspace operations remain uninterrupted.",
    icon: faClock,
    tone: "amber",
    iconBox: "bg-amber-50 border-amber-200/80 text-amber-600",
    submitLabel: "Update Grace Period",
  },
  BLOCK: {
    title: "Block / Unblock Subscription",
    subtitle:
      "Suspend subscription entitlements for billing/compliance violations or restore an admin-blocked subscription.",
    icon: faBan,
    tone: "rose",
    iconBox: "bg-rose-50 border-rose-200/80 text-rose-600",
    submitLabel: "Update Subscription Block",
  },
  CLEAR_PENDING: {
    title: "Cancel Scheduled Plan Change",
    subtitle:
      "Remove the staged plan change so the workspace remains on its current plan at renewal.",
    icon: faTimes,
    tone: "amber",
    iconBox: "bg-amber-50 border-amber-200/80 text-amber-600",
    submitLabel: "Clear Scheduled Change",
  },
};

const BILLING_CYCLE_OPTIONS = [
  { value: "MONTHLY", label: "Monthly Billing" },
  { value: "QUARTERLY", label: "Quarterly Billing" },
  { value: "HALF_YEARLY", label: "Half-Yearly Billing" },
  { value: "YEARLY", label: "Yearly / Annual Billing" },
];

const formatInr = (paise) => {
  if (paise === null || paise === undefined) return "—";
  return `₹${(Number(paise) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
};

const SubLifecycleActionsPanel = ({
  actionType,
  tenantId,
  subscription = {},
  onClose,
  onSuccess,
}) => {
  const config = ACTION_CONFIG[actionType] || ACTION_CONFIG.ASSIGN;

  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(false);

  const currentPlanId = subscription?.planId || subscription?.plan?.id || "";
  const currentCycle =
    subscription?.billingCycle || subscription?.plan?.billingCycle || "MONTHLY";
  const currentState = String(
    subscription?.state || subscription?.status || "NONE",
  ).toUpperCase();
  const isCurrentlyBlocked =
    currentState === "BLOCKED" ||
    currentState === "SUSPENDED" ||
    Boolean(subscription?.blockedAt);

  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [billingCycle, setBillingCycle] = useState(currentCycle);
  const [startTrial, setStartTrial] = useState(false);
  const [trialDays, setTrialDays] = useState("14");
  const [migrationTiming, setMigrationTiming] = useState("IMMEDIATE");
  const [extendMode, setExtendMode] = useState("DAYS");
  const [extendDays, setExtendDays] = useState("30");
  const [extendDate, setExtendDate] = useState("");
  const [graceDays, setGraceDays] = useState("7");
  const [graceReason, setGraceReason] = useState("");
  const [reason, setReason] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    setReason("");
    if (actionType === "ASSIGN" || actionType === "MIGRATE") {
      let mounted = true;
      const loadPlans = async () => {
        setLoadingPlans(true);
        try {
          const res = await getSubscriptionPlans({ includeInactive: false });
          const list = Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res?.data?.plans)
              ? res.data.plans
              : Array.isArray(res?.plans)
                ? res.plans
                : [];
          if (mounted) {
            setPlans(list);
            const defaultTarget =
              list.find((p) => p.id !== currentPlanId)?.id || list[0]?.id || "";
            setSelectedPlanId(
              actionType === "ASSIGN"
                ? currentPlanId || defaultTarget
                : defaultTarget,
            );
          }
        } catch {
          if (mounted) setPlans([]);
        } finally {
          if (mounted) setLoadingPlans(false);
        }
      };
      loadPlans();
      return () => {
        mounted = false;
      };
    }
    return undefined;
  }, [actionType, currentPlanId]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || null,
    [plans, selectedPlanId],
  );

  if (!actionType) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!tenantId) return;
    setError(null);
    setSubmitting(true);

    try {
      let res;
      let successMsg = "Subscription updated successfully.";

      if (actionType === "ASSIGN") {
        if (!selectedPlanId) {
          setError("Please select a subscription plan.");
          setSubmitting(false);
          return;
        }
        const payload = {
          planId: selectedPlanId,
          billingCycle,
        };
        if (startTrial) {
          const td = parseInt(trialDays, 10);
          if (Number.isNaN(td) || td < 1 || td > 365) {
            setError("Trial days must be between 1 and 365.");
            setSubmitting(false);
            return;
          }
          payload.trialDays = td;
        }
        if (reason.trim()) payload.reason = reason.trim();
        res = await assignSubscriptionPlan(tenantId, payload);
        successMsg = `Assigned plan "${selectedPlan?.name || selectedPlanId}" (${billingCycle}).`;
      } else if (actionType === "MIGRATE") {
        if (!selectedPlanId) {
          setError("Please select a target plan for migration.");
          setSubmitting(false);
          return;
        }
        const payload = {
          targetPlanId: selectedPlanId,
          planId: selectedPlanId,
          billingCycle,
          immediate: migrationTiming === "IMMEDIATE",
          effectiveTiming: migrationTiming,
        };
        if (reason.trim()) payload.reason = reason.trim();
        res = await migrateSubscriptionPlan(tenantId, payload);
        successMsg =
          migrationTiming === "IMMEDIATE"
            ? `Migrated workspace to "${selectedPlan?.name || selectedPlanId}" immediately.`
            : `Scheduled migration to "${selectedPlan?.name || selectedPlanId}" at period end.`;
      } else if (actionType === "EXTEND") {
        const payload = {};
        if (extendMode === "DAYS") {
          const d = parseInt(extendDays, 10);
          if (Number.isNaN(d) || d < 1 || d > 730) {
            setError("Extension days must be between 1 and 730.");
            setSubmitting(false);
            return;
          }
          payload.days = d;
        } else {
          if (!extendDate) {
            setError("Please pick a new period end date.");
            setSubmitting(false);
            return;
          }
          const parsed = new Date(extendDate);
          if (Number.isNaN(parsed.getTime())) {
            setError("Invalid target date.");
            setSubmitting(false);
            return;
          }
          payload.newPeriodEnd = parsed.toISOString();
        }
        if (reason.trim()) payload.reason = reason.trim();
        res = await extendSubscriptionPeriod(tenantId, payload);
        successMsg =
          extendMode === "DAYS"
            ? `Extended billing period by ${extendDays} days.`
            : `Extended billing period to ${formatDate(extendDate)}.`;
      } else if (actionType === "GRACE") {
        const d = parseInt(graceDays, 10);
        if (Number.isNaN(d) || d < 1 || d > 90) {
          setError("Grace days must be between 1 and 90.");
          setSubmitting(false);
          return;
        }
        const payload = {
          days: d,
          graceDays: d,
        };
        if (graceReason.trim() || reason.trim()) {
          payload.reason = graceReason.trim() || reason.trim();
        }
        res = await extendSubscriptionGrace(tenantId, payload);
        successMsg = `Granted ${d}-day grace window.`;
      } else if (actionType === "BLOCK") {
        if (isCurrentlyBlocked) {
          const payload = reason.trim() ? { reason: reason.trim() } : {};
          res = await unblockSubscription(tenantId, payload);
          successMsg = "Subscription unblocked and restored.";
        } else {
          if (reason.trim().length < 5) {
            setError(
              "Please provide a block reason (at least 5 characters) for audit logs.",
            );
            setSubmitting(false);
            return;
          }
          res = await blockSubscription(tenantId, { reason: reason.trim() });
          successMsg = "Subscription blocked.";
        }
      } else if (actionType === "CLEAR_PENDING") {
        const payload = reason.trim() ? { reason: reason.trim() } : {};
        res = await clearStagedSubscriptionPlan(tenantId, payload);
        successMsg = "Cleared scheduled plan change.";
      }

      if (res?.success === false) {
        setError(res?.message || "Operation failed.");
      } else {
        await onSuccess?.(successMsg);
      }
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to execute lifecycle action.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.99 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 ring-2 ring-[#125FE2]/10 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.08)] space-y-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 pb-3.5 border-b border-slate-100">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              actionType === "BLOCK" && isCurrentlyBlocked
                ? "bg-emerald-50 border-emerald-200/80 text-emerald-600"
                : config.iconBox
            }`}
          >
            <FontAwesomeIcon
              icon={
                actionType === "BLOCK" && isCurrentlyBlocked
                  ? faUnlock
                  : config.icon
              }
              className="text-sm"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-slate-900 tracking-tight">
                {actionType === "BLOCK" && isCurrentlyBlocked
                  ? "Unblock Subscription"
                  : config.title}
              </h4>
              <ToneBadge
                tone={
                  actionType === "BLOCK" && isCurrentlyBlocked
                    ? "emerald"
                    : config.tone
                }
                dot={false}
              >
                Admin Lifecycle Action
              </ToneBadge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{config.subtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 disabled:opacity-40"
          aria-label="Close action panel"
        >
          <FontAwesomeIcon icon={faTimes} className="text-sm" />
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs font-medium">
          <FontAwesomeIcon
            icon={faExclamationTriangle}
            className="shrink-0 text-rose-600"
          />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* ASSIGN OR MIGRATE PLAN SELECTOR */}
        {(actionType === "ASSIGN" || actionType === "MIGRATE") && (
          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Select Catalog Plan <span className="text-rose-500">*</span>
              </label>
              {loadingPlans ? (
                <div className="py-6 text-center text-xs text-slate-500 bg-[#F8FAFC] rounded-xl border border-slate-200/80">
                  <FontAwesomeIcon
                    icon={faSyncAlt}
                    className="animate-spin mr-2 text-[#125FE2]"
                  />
                  Loading active catalog plans...
                </div>
              ) : plans.length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-xs text-amber-800">
                  No active subscription plans found in catalog.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {plans.map((plan) => {
                    const isSelected = plan.id === selectedPlanId;
                    const isCurrent = plan.id === currentPlanId;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`p-3.5 rounded-xl border text-left transition-all ${
                          isSelected
                            ? "border-[#125FE2] bg-[#125FE2]/[0.06] ring-3 ring-[#125FE2]/12"
                            : "border-slate-200/80 bg-[#F8FAFC] hover:bg-slate-100/70 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {plan.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isCurrent && (
                              <ToneBadge tone="slate" dot={false}>
                                Current
                              </ToneBadge>
                            )}
                            {isSelected && (
                              <FontAwesomeIcon
                                icon={faCheck}
                                className="text-[11px] text-[#125FE2]"
                              />
                            )}
                          </div>
                        </div>
                        <div className="text-xs font-bold text-[#125FE2] mt-1 tnum">
                          {formatInr(plan.monthlyPrice ?? plan.price)}
                          <span className="text-[11px] font-normal text-slate-400">
                            {" "}
                            / mo
                          </span>
                        </div>
                        {plan.code && (
                          <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                            {plan.code}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <StyledSelect
                label="Billing Cycle"
                highlightActive={false}
                value={billingCycle}
                onChange={(val) => setBillingCycle(val)}
                options={BILLING_CYCLE_OPTIONS}
                placeholder="Select billing cycle..."
              />

              {actionType === "ASSIGN" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Trial Provisioning
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 h-10 px-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none hover:border-slate-300/80 transition-colors">
                      <span>Start with Free Trial</span>
                      <input
                        type="checkbox"
                        checked={startTrial}
                        onChange={(e) => setStartTrial(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-[#125FE2] focus:ring-[#125FE2] shrink-0"
                      />
                    </label>
                    {startTrial && (
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={trialDays}
                        onChange={(e) => setTrialDays(e.target.value)}
                        className="w-20 h-10 px-3 rounded-xl bg-white border border-slate-200/80 text-sm font-semibold text-slate-900 text-center tnum focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all"
                        placeholder="Days"
                      />
                    )}
                  </div>
                </div>
              )}

              {actionType === "MIGRATE" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Migration Timing
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      { key: "IMMEDIATE", label: "Apply Immediately" },
                      { key: "PERIOD_END", label: "Stage at Renewal" },
                    ].map((opt) => {
                      const isSelected = migrationTiming === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setMigrationTiming(opt.key)}
                          className={`h-10 px-3.5 rounded-xl border text-xs font-semibold text-left transition-all flex items-center justify-between ${
                            isSelected
                              ? "border-[#125FE2] bg-[#125FE2]/[0.06] text-[#125FE2]"
                              : "border-slate-200/80 bg-[#F8FAFC] text-slate-600 hover:bg-slate-100/70"
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {isSelected && (
                            <FontAwesomeIcon
                              icon={faCheck}
                              className="text-[11px] shrink-0 ml-1.5"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* EXTEND PERIOD */}
        {actionType === "EXTEND" && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-md">
              {[
                { key: "DAYS", label: "Add Days (+N)" },
                { key: "DATE", label: "Pick Explicit End Date" },
              ].map((m) => {
                const isSelected = extendMode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setExtendMode(m.key)}
                    className={`h-10 px-3.5 rounded-xl text-xs font-semibold border text-left transition-all flex items-center justify-between ${
                      isSelected
                        ? "border-[#125FE2] bg-[#125FE2]/[0.06] text-[#125FE2]"
                        : "border-slate-200/80 bg-[#F8FAFC] text-slate-600 hover:bg-slate-100/70"
                    }`}
                  >
                    <span>{m.label}</span>
                    {isSelected && (
                      <FontAwesomeIcon
                        icon={faCheck}
                        className="text-[11px] shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {extendMode === "DAYS" ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Number of Days to Extend{" "}
                  <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="number"
                    min="1"
                    max="730"
                    value={extendDays}
                    onChange={(e) => setExtendDays(e.target.value)}
                    className="w-28 h-10 px-3.5 rounded-xl bg-white border border-slate-200/80 text-sm font-semibold text-slate-900 tnum focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all"
                    required
                  />
                  {["7", "14", "30", "60", "90"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExtendDays(preset)}
                      className={`h-10 px-3 rounded-xl text-xs font-mono font-semibold border transition-colors tnum ${
                        extendDays === preset
                          ? "bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/40"
                          : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100/60"
                      }`}
                    >
                      +{preset}d
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  New Period End Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={extendDate}
                  min={new Date().toISOString().split("T")[0]}
                  onChange={(e) => setExtendDate(e.target.value)}
                  className="w-full sm:w-64 h-10 px-3.5 rounded-xl bg-white border border-slate-200/80 text-sm font-medium text-slate-900 focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all"
                  required
                />
              </div>
            )}
          </div>
        )}

        {/* GRACE WINDOW */}
        {actionType === "GRACE" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Grace Window Duration (Days){" "}
                <span className="text-rose-500">*</span>
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={graceDays}
                  onChange={(e) => setGraceDays(e.target.value)}
                  className="w-24 h-10 px-3.5 rounded-xl bg-white border border-slate-200/80 text-sm font-semibold text-slate-900 tnum focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all"
                  required
                />
                {["3", "7", "14", "30"].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setGraceDays(d)}
                    className={`h-10 px-3 rounded-xl text-xs font-mono font-semibold border transition-colors tnum ${
                      graceDays === d
                        ? "bg-amber-50 text-amber-800 border-amber-300"
                        : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100/60"
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Payment Recovery Note{" "}
                <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={graceReason}
                onChange={(e) => setGraceReason(e.target.value)}
                placeholder="e.g. Awaiting wire transfer clearance"
                className="w-full h-10 px-3.5 rounded-xl bg-white border border-slate-200/80 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all"
              />
            </div>
          </div>
        )}

        {/* BLOCK / UNBLOCK WARNING */}
        {actionType === "BLOCK" && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              isCurrentlyBlocked
                ? "bg-emerald-50/90 border-emerald-200/80 text-emerald-800"
                : "bg-rose-50 border-rose-200/80 text-rose-800"
            }`}
          >
            <FontAwesomeIcon
              icon={isCurrentlyBlocked ? faUnlock : faShieldAlt}
              className={`mt-0.5 shrink-0 ${
                isCurrentlyBlocked ? "text-emerald-600" : "text-rose-600"
              }`}
            />
            <div className="leading-relaxed">
              <span className="font-semibold">
                {isCurrentlyBlocked
                  ? "Restore Subscription Access:"
                  : "Immediate Subscription Suspension:"}
              </span>{" "}
              {isCurrentlyBlocked
                ? "Unblocking will restore the subscription to its active or grace state immediately."
                : "Blocking the subscription halts plan entitlements until an administrator lifts the block."}
            </div>
          </div>
        )}

        {/* CLEAR PENDING INFO */}
        {actionType === "CLEAR_PENDING" && (
          <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2.5">
            <FontAwesomeIcon
              icon={faInfoCircle}
              className="mt-0.5 shrink-0 text-amber-600"
            />
            <div className="leading-relaxed">
              Scheduled change to{" "}
              <span className="font-semibold">
                {subscription?.pendingPlanName ||
                  subscription?.scheduledPlan?.name ||
                  "staged plan"}
              </span>{" "}
              will be cancelled and the tenant will remain on their current
              plan.
            </div>
          </div>
        )}

        {/* AUDIT REASON */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Admin Audit Reason{" "}
            {actionType === "BLOCK" && !isCurrentlyBlocked ? (
              <span className="text-rose-500">*</span>
            ) : (
              <span className="text-slate-400 font-normal">(Optional)</span>
            )}
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Recorded in immutable tenant governance logs..."
            className="w-full h-10 px-3.5 rounded-xl border border-slate-200/80 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all"
            required={actionType === "BLOCK" && !isCurrentlyBlocked}
          />
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary h-9 px-4 rounded-xl text-xs disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`h-9 px-5 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 ${
              actionType === "BLOCK" && !isCurrentlyBlocked
                ? "bg-rose-600 hover:bg-rose-700"
                : "btn-primary"
            }`}
          >
            <FontAwesomeIcon
              icon={submitting ? faSyncAlt : faCheckCircle}
              className={`text-xs ${submitting ? "animate-spin" : ""}`}
            />
            <span>
              {submitting
                ? "Processing..."
                : actionType === "BLOCK" && isCurrentlyBlocked
                  ? "Confirm Unblock"
                  : config.submitLabel}
            </span>
          </button>
        </div>
      </form>
    </motion.div>
  );
};

const SUB_VIEWS = [
  {
    key: "lifecycle",
    label: "Plan & Lifecycle",
    icon: faLayerGroup,
  },
  {
    key: "limits",
    label: "Limits & Overrides",
    icon: faSliders,
  },
  {
    key: "addons",
    label: "Add-Ons & Packs",
    icon: faPuzzlePiece,
  },
  {
    key: "history",
    label: "Billing & Invoices",
    icon: faFileInvoiceDollar,
  },
];

const TenantSubscriptionTab = ({
  tenantId,
  detail,
  activeSubView,
  initialSubView = "lifecycle",
  onSubViewChange,
  onParentRefresh,
  onTenantMutated,
  notify: parentNotify,
}) => {
  const [internalSubView, setInternalSubView] = useState(
    activeSubView || initialSubView || "lifecycle",
  );
  const subView = activeSubView || internalSubView;
  const [subData, setSubData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeAction, setActiveAction] = useState(null);

  const { feedback, notify: localNotify, clearFeedback } = useTabFeedback();

  const notify = useCallback(
    (type, msg) => {
      localNotify(type, msg);
      parentNotify?.(type, msg);
    },
    [localNotify, parentNotify],
  );

  useEffect(() => {
    if (activeSubView) {
      setInternalSubView(activeSubView);
    } else if (
      initialSubView &&
      SUB_VIEWS.some((v) => v.key === initialSubView) &&
      initialSubView !== internalSubView
    ) {
      setInternalSubView(initialSubView);
    }
  }, [activeSubView, initialSubView, internalSubView]);

  const handleSelectSubView = (key) => {
    setInternalSubView(key);
    onSubViewChange?.(key);
  };

  const fetchSubscriptionDetail = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const res = await getTenantSubscription(tenantId);
      const payload = res?.data || res;
      setSubData(payload);
    } catch (err) {
      localNotify(
        "error",
        err?.response?.data?.message ||
          err?.message ||
          "Failed to load tenant subscription details.",
      );
    } finally {
      setLoading(false);
    }
  }, [tenantId, localNotify]);

  useEffect(() => {
    fetchSubscriptionDetail();
  }, [fetchSubscriptionDetail]);

  const handleMutationSuccess = async (message) => {
    setActiveAction(null);
    if (message) notify("success", message);
    await fetchSubscriptionDetail();
    await onParentRefresh?.();
    onTenantMutated?.();
  };

  const subscription =
    subData?.subscription ||
    subData ||
    detail?.subscription ||
    detail?.currentSubscription ||
    {};

  const autopay =
    subData?.autopay ||
    subscription?.autopay ||
    detail?.autopay ||
    {};

  const effectiveGraceDays =
    subData?.effectiveGraceDays ??
    subscription?.effectiveGraceDays ??
    detail?.effectiveGraceDays ??
    14;

  const usage = subData?.usage || subscription?.usage || detail?.usage || {};

  const entitlements =
    subData?.entitlements ||
    subData?.effectiveLimits ||
    subscription?.entitlements ||
    subscription?.effectiveLimits ||
    subscription?.limits ||
    detail?.entitlements ||
    detail?.effectiveLimits ||
    {};

  const effectiveLimits = entitlements;

  const addOns =
    subData?.addOns || subscription?.addOns || detail?.addOns || [];

  const availableAddOns =
    subData?.availableAddOns ||
    subData?.addOnsCatalog ||
    [];

  const recentPayments =
    subData?.recentPayments ||
    subscription?.recentPayments ||
    detail?.recentPayments ||
    [];

  const recentInvoices =
    subData?.recentInvoices ||
    subscription?.recentInvoices ||
    detail?.recentInvoices ||
    [];

  return (
    <div className="space-y-4">
      <TabFeedbackBanner feedback={feedback} onDismiss={clearFeedback} />

      {/* Lifecycle Action Drawer / Inline Overlay */}
      <AnimatePresence mode="wait">
        {activeAction && (
          <SubLifecycleActionsPanel
            key={activeAction}
            actionType={activeAction}
            tenantId={tenantId}
            subscription={subscription}
            onClose={() => setActiveAction(null)}
            onSuccess={handleMutationSuccess}
          />
        )}
      </AnimatePresence>

      {/* Active Sub-View */}
      <motion.div
        key={subView}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
      >
        {subView === "lifecycle" && (
          <SubPlanLifecycleView
            subscription={subscription}
            autopay={autopay}
            usage={usage}
            entitlements={entitlements}
            effectiveLimits={effectiveLimits}
            effectiveGraceDays={effectiveGraceDays}
            loading={loading}
            activeAction={activeAction}
            onTriggerAction={(actionKey) =>
              setActiveAction((prev) =>
                prev === actionKey ? null : actionKey,
              )
            }
          />
        )}

        {subView === "limits" && (
          <SubLimitsOverridesView
            tenantId={tenantId}
            subscription={subscription}
            usage={usage}
            entitlements={entitlements}
            effectiveLimits={effectiveLimits}
            onUpdated={handleMutationSuccess}
            notify={notify}
          />
        )}

        {subView === "addons" && (
          <SubAddOnsView
            tenantId={tenantId}
            addOns={addOns}
            availableAddOns={availableAddOns}
            subscription={subscription}
            onUpdated={handleMutationSuccess}
            notify={notify}
          />
        )}

        {subView === "history" && (
          <SubBillingHistoryView
            tenantId={tenantId}
            recentPayments={recentPayments}
            recentInvoices={recentInvoices}
            notify={notify}
          />
        )}
      </motion.div>
    </div>
  );
};

export default TenantSubscriptionTab;