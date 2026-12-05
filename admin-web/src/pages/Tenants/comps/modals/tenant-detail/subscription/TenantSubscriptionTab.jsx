// admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/TenantSubscriptionTab.jsx (do not remove this comment)
import React, { useState, useEffect, useCallback, useMemo } from "react";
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
    submitLabel: "Assign Plan Now",
  },
  MIGRATE: {
    title: "Migrate Tenant Plan",
    subtitle:
      "Move this tenant to a target catalog plan immediately or stage the migration for the next renewal boundary.",
    icon: faExchangeAlt,
    tone: "blue",
    submitLabel: "Confirm Plan Migration",
  },
  EXTEND: {
    title: "Extend Current Billing Period",
    subtitle:
      "Grant complimentary days or set an explicit new billing period end date without charging the tenant.",
    icon: faCalendarPlus,
    tone: "emerald",
    submitLabel: "Apply Period Extension",
  },
  GRACE: {
    title: "Grant / Extend Grace Window",
    subtitle:
      "Provide temporary breathing room during payment recovery so workspace operations remain uninterrupted.",
    icon: faClock,
    tone: "amber",
    submitLabel: "Update Grace Period",
  },
  BLOCK: {
    title: "Block / Unblock Subscription",
    subtitle:
      "Suspend subscription entitlements for billing/compliance violations or restore an admin-blocked subscription.",
    icon: faBan,
    tone: "rose",
    submitLabel: "Update Subscription Block",
  },
  CLEAR_PENDING: {
    title: "Cancel Scheduled Plan Change",
    subtitle:
      "Remove the staged plan change so the workspace remains on its current plan at renewal.",
    icon: faTimes,
    tone: "amber",
    submitLabel: "Clear Scheduled Change",
  },
};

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
    <div className="p-4 rounded-2xl bg-white border-2 border-[#125FE2]/30 shadow-md space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EBF2FE] text-[#125FE2] flex items-center justify-center shrink-0 mt-0.5">
            <FontAwesomeIcon icon={config.icon} className="text-sm" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-slate-900">
                {actionType === "BLOCK" && isCurrentlyBlocked
                  ? "Unblock Subscription"
                  : config.title}
              </h4>
              <ToneBadge tone={config.tone} dot={false}>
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
          className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition-colors"
          aria-label="Close action panel"
        >
          <FontAwesomeIcon icon={faTimes} />
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
          <FontAwesomeIcon icon={faExclamationTriangle} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* ASSIGN OR MIGRATE PLAN SELECTOR */}
        {(actionType === "ASSIGN" || actionType === "MIGRATE") && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Select Catalog Plan <span className="text-rose-500">*</span>
              </label>
              {loadingPlans ? (
                <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200/80">
                  <FontAwesomeIcon
                    icon={faSyncAlt}
                    className="animate-spin mr-2 text-[#125FE2]"
                  />
                  Loading active catalog plans...
                </div>
              ) : plans.length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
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
                        className={`p-3 rounded-xl border text-left transition-all ${
                          isSelected
                            ? "border-[#125FE2] bg-[#EBF2FE]/30 ring-2 ring-[#125FE2]/15"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {plan.name}
                          </span>
                          {isCurrent && (
                            <ToneBadge tone="slate" dot={false}>
                              Current
                            </ToneBadge>
                          )}
                        </div>
                        <div className="text-xs font-bold text-[#125FE2] mt-1 tabular-nums">
                          {formatInr(plan.monthlyPrice ?? plan.price)}
                          <span className="text-[10.5px] font-normal text-slate-400">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Billing Cycle
                </label>
                <select
                  value={billingCycle}
                  onChange={(e) => setBillingCycle(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                >
                  <option value="MONTHLY">Monthly Billing</option>
                  <option value="QUARTERLY">Quarterly Billing</option>
                  <option value="HALF_YEARLY">Half-Yearly Billing</option>
                  <option value="YEARLY">Yearly / Annual Billing</option>
                </select>
              </div>

              {actionType === "ASSIGN" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trial Provisioning
                  </label>
                  <div className="flex items-center gap-2 h-9">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={startTrial}
                        onChange={(e) => setStartTrial(e.target.checked)}
                        className="rounded border-slate-300 text-[#125FE2] focus:ring-[#125FE2]"
                      />
                      <span>Start with Free Trial</span>
                    </label>
                    {startTrial && (
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={trialDays}
                        onChange={(e) => setTrialDays(e.target.value)}
                        className="w-20 h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-bold text-center"
                        placeholder="Days"
                      />
                    )}
                  </div>
                </div>
              )}

              {actionType === "MIGRATE" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Migration Timing
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: "IMMEDIATE", label: "Apply Immediately" },
                      { key: "PERIOD_END", label: "Stage at Renewal" },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setMigrationTiming(opt.key)}
                        className={`h-9 px-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                          migrationTiming === opt.key
                            ? "border-[#125FE2] bg-[#EBF2FE]/40 text-[#125FE2]"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* EXTEND PERIOD */}
        {actionType === "EXTEND" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              {[
                { key: "DAYS", label: "Add Days (+N)" },
                { key: "DATE", label: "Pick Explicit End Date" },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setExtendMode(m.key)}
                  className={`h-8 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    extendMode === m.key
                      ? "bg-[#125FE2] text-white border-[#125FE2]"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {extendMode === "DAYS" ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                    className="w-28 h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                    required
                  />
                  {["7", "14", "30", "60", "90"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExtendDays(preset)}
                      className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        extendDays === preset
                          ? "bg-[#EBF2FE] text-[#125FE2] border-[#125FE2]/30"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      +{preset}d
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Period End Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={extendDate}
                  min={new Date().toISOString().split("T")[0]}
                  onChange={(e) => setExtendDate(e.target.value)}
                  className="w-full sm:w-64 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                  required
                />
              </div>
            )}
          </div>
        )}

        {/* GRACE WINDOW */}
        {actionType === "GRACE" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Grace Window Duration (Days){" "}
                <span className="text-rose-500">*</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={graceDays}
                  onChange={(e) => setGraceDays(e.target.value)}
                  className="w-24 h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                  required
                />
                {["3", "7", "14", "30"].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setGraceDays(d)}
                    className={`h-9 px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                      graceDays === d
                        ? "bg-amber-50 text-amber-800 border-amber-300"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Recovery Note
              </label>
              <input
                type="text"
                value={graceReason}
                onChange={(e) => setGraceReason(e.target.value)}
                placeholder="e.g. Awaiting wire transfer clearance"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800"
              />
            </div>
          </div>
        )}

        {/* BLOCK / UNBLOCK WARNING */}
        {actionType === "BLOCK" && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
              isCurrentlyBlocked
                ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                : "bg-rose-50/70 border-rose-200 text-rose-900"
            }`}
          >
            <FontAwesomeIcon
              icon={isCurrentlyBlocked ? faUnlock : faShieldAlt}
              className="mt-0.5 shrink-0"
            />
            <div>
              <span className="font-bold">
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
          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <FontAwesomeIcon icon={faInfoCircle} className="mt-0.5 shrink-0" />
            <div>
              Scheduled change to{" "}
              <span className="font-bold">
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
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Admin Audit Reason{" "}
            {actionType === "BLOCK" && !isCurrentlyBlocked && (
              <span className="text-rose-500">*</span>
            )}
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Recorded in immutable tenant governance logs..."
            className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
            required={actionType === "BLOCK" && !isCurrentlyBlocked}
          />
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary h-9 px-4 rounded-xl text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`h-9 px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 ${
              actionType === "BLOCK" && !isCurrentlyBlocked
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-[#125FE2] hover:bg-[#0F54D0]"
            }`}
          >
            <FontAwesomeIcon
              icon={submitting ? faSyncAlt : faCheckCircle}
              className={submitting ? "animate-spin" : ""}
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
    </div>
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
  initialSubView = "lifecycle",
  onSubViewChange,
  onParentRefresh,
  onTenantMutated,
  notify: parentNotify,
}) => {
  const [subView, setSubView] = useState(initialSubView || "lifecycle");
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
    if (
      initialSubView &&
      SUB_VIEWS.some((v) => v.key === initialSubView) &&
      initialSubView !== subView
    ) {
      setSubView(initialSubView);
    }
  }, [initialSubView, subView]);

  const handleSelectSubView = (key) => {
    setSubView(key);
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
      {/* Sub-navigation bar */}
      <div className="flex items-center justify-between flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {SUB_VIEWS.map((v) => {
            const isActive = subView === v.key;
            return (
              <button
                key={v.key}
                type="button"
                onClick={() => handleSelectSubView(v.key)}
                className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all ${
                  isActive
                    ? "bg-[#125FE2] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <FontAwesomeIcon icon={v.icon} className="text-[11px]" />
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={fetchSubscriptionDetail}
          disabled={loading}
          className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <FontAwesomeIcon
            icon={faSyncAlt}
            className={`text-[11px] ${loading ? "animate-spin text-[#125FE2]" : ""}`}
          />
          <span>Refresh Billing</span>
        </button>
      </div>

      <TabFeedbackBanner feedback={feedback} onDismiss={clearFeedback} />

      {/* Lifecycle Action Drawer / Inline Overlay */}
      {activeAction && (
        <SubLifecycleActionsPanel
          actionType={activeAction}
          tenantId={tenantId}
          subscription={subscription}
          onClose={() => setActiveAction(null)}
          onSuccess={handleMutationSuccess}
        />
      )}

      {/* Active Sub-View */}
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
            setActiveAction((prev) => (prev === actionKey ? null : actionKey))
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
    </div>
  );
};

export default TenantSubscriptionTab;
