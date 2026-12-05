Yes — combining `SubLifecycleActionsPanel.jsx` into `TenantSubscriptionTab.jsx` and `useTabFeedback.jsx` into `TenantDetailModal.jsx` makes the folder structure completely symmetrical: each mode folder (`details/` and `subscription/`) has **one main wrapper file** and **one `tabs/` subfolder**.

### Final Folder Structure

```text
admin-web/src/pages/Tenants/
├── tenant.constants.js
├── TenantsPage.jsx
├── hooks/
│   └── useTenants.js
└── comps/
    ├── ActionMenu.jsx
    ├── TenantBadges.jsx
    ├── TenantFilters.jsx
    ├── TenantsTable.jsx
    ├── TenantStatsStrip.jsx
    └── modals/
        ├── BlockReasonModal.jsx
        ├── CreateTenantModal.jsx
        ├── DeleteTenantModal.jsx
        └── tenant-detail/
            ├── TenantDetailModal.jsx          (Includes useTabFeedback & TabFeedbackBanner)
            ├── details/
            │   ├── TenantDetailsTab.jsx       (Main wrapper for Details mode)
            │   └── tabs/
            │       ├── TenantActivityTab.jsx
            │       ├── TenantCredentialsTab.jsx
            │       ├── TenantIntegrationsTab.jsx
            │       ├── TenantOverviewTab.jsx
            │       ├── TenantSessionsTab.jsx
            │       └── TenantTeamTab.jsx
            └── subscription/
                ├── TenantSubscriptionTab.jsx  (Main wrapper + SubLifecycleActionsPanel)
                └── tabs/
                    ├── SubAddOnsView.jsx
                    ├── SubBillingHistoryView.jsx
                    ├── SubLimitsOverridesView.jsx
                    └── SubPlanLifecycleView.jsx
```

---

### Step 1: Run This PowerShell Script in VS Code Terminal

This script automatically detects whether your terminal is at the repository root or inside `admin-web`, creates the new folder structure, moves the files, creates the new `TenantDetailsTab.jsx` file, and removes the merged/old files (`useTabFeedback.jsx`, `SubLifecycleActionsPanel.jsx`, and the old `modals/tabs` folder).

```powershell
$base = if (Test-Path "admin-web/src/pages/Tenants") { "admin-web/src/pages/Tenants" } elseif (Test-Path "src/pages/Tenants") { "src/pages/Tenants" } else { throw "Could not find src/pages/Tenants" }
$modals = Join-Path $base "comps/modals"

# 1. Create new directories
New-Item -ItemType Directory -Force -Path "$modals/tenant-detail/details/tabs" | Out-Null
New-Item -ItemType Directory -Force -Path "$modals/tenant-detail/subscription/tabs" | Out-Null

# 2. Move TenantDetailModal
Move-Item -Force "$modals/TenantDetailModal.jsx" "$modals/tenant-detail/TenantDetailModal.jsx"

# 3. Move Details tabs
$detailTabs = @(
  "TenantOverviewTab.jsx",
  "TenantTeamTab.jsx",
  "TenantSessionsTab.jsx",
  "TenantIntegrationsTab.jsx",
  "TenantCredentialsTab.jsx",
  "TenantActivityTab.jsx"
)
foreach ($tab in $detailTabs) {
  Move-Item -Force "$modals/tabs/$tab" "$modals/tenant-detail/details/tabs/$tab"
}

# 4. Move Subscription wrapper & tabs
Move-Item -Force "$modals/tabs/TenantSubscriptionTab.jsx" "$modals/tenant-detail/subscription/TenantSubscriptionTab.jsx"

$subTabs = @(
  "SubPlanLifecycleView.jsx",
  "SubLimitsOverridesView.jsx",
  "SubAddOnsView.jsx",
  "SubBillingHistoryView.jsx"
)
foreach ($view in $subTabs) {
  Move-Item -Force "$modals/tabs/subscription/$view" "$modals/tenant-detail/subscription/tabs/$view"
}

# 5. Create empty placeholder for the new TenantDetailsTab.jsx
New-Item -ItemType File -Force -Path "$modals/tenant-detail/details/TenantDetailsTab.jsx" | Out-Null

# 6. Delete merged files and old tabs directory
Remove-Item -Force "$modals/tabs/useTabFeedback.jsx" -ErrorAction SilentlyContinue
Remove-Item -Force "$modals/tabs/subscription/SubLifecycleActionsPanel.jsx" -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "$modals/tabs"
```

---

### Step 2: Complete Replacement Files (New & Combined Files)

#### 2A. New File: `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/TenantDetailsTab.jsx`

Paste this complete file into `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/TenantDetailsTab.jsx`:

```jsx
// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/TenantDetailsTab.jsx
import React from "react";
import TenantOverviewTab from "./tabs/TenantOverviewTab";
import TenantTeamTab from "./tabs/TenantTeamTab";
import TenantSessionsTab from "./tabs/TenantSessionsTab";
import TenantIntegrationsTab from "./tabs/TenantIntegrationsTab";
import TenantCredentialsTab from "./tabs/TenantCredentialsTab";
import TenantActivityTab from "./tabs/TenantActivityTab";

const TenantDetailsTab = ({
  activeTab,
  tenantId,
  detail,
  subscription,
  loading,
  onRefresh,
  onTenantMutated,
  onTenantDeleted,
  onOpenSubscription,
  notify,
}) => {
  return (
    <>
      {activeTab === "overview" && (
        <TenantOverviewTab
          tenantId={tenantId}
          detail={detail}
          subscription={subscription}
          loading={loading}
          onRefresh={onRefresh}
          onTenantMutated={onTenantMutated}
          onTenantDeleted={onTenantDeleted}
          onOpenSubscription={onOpenSubscription}
          notify={notify}
        />
      )}
      {activeTab === "team" && (
        <TenantTeamTab
          tenantId={tenantId}
          detail={detail}
          onRefresh={onRefresh}
          notify={notify}
        />
      )}
      {activeTab === "sessions" && (
        <TenantSessionsTab
          tenantId={tenantId}
          detail={detail}
          notify={notify}
        />
      )}
      {activeTab === "integrations" && (
        <TenantIntegrationsTab
          tenantId={tenantId}
          detail={detail}
          notify={notify}
        />
      )}
      {activeTab === "credentials" && (
        <TenantCredentialsTab
          tenantId={tenantId}
          detail={detail}
          onRefresh={onRefresh}
          notify={notify}
        />
      )}
      {activeTab === "activity" && (
        <TenantActivityTab
          tenantId={tenantId}
          detail={detail}
          notify={notify}
        />
      )}
    </>
  );
};

export default TenantDetailsTab;
```

---

#### 2B. Complete Replacement File: `admin-web/src/pages/Tenants/comps/modals/tenant-detail/TenantDetailModal.jsx`

(Combines `TenantDetailModal.jsx` and `useTabFeedback.jsx`, and delegates Details mode to `TenantDetailsTab`):

```jsx
// admin-web/src/pages/Tenants/comps/modals/tenant-detail/TenantDetailModal.jsx
import React, { useState, useEffect, useCallback, useRef } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faTimes,
  faBuilding,
  faUsers,
  faKey,
  faPlug,
  faCreditCard,
  faHistory,
  faDesktop,
  faSyncAlt,
  faExclamationTriangle,
  faCheckCircle,
  faInfoCircle,
  faSliders,
} from "@fortawesome/free-solid-svg-icons";
import {
  ToneBadge,
  AccountStatusBadge,
  SubscriptionStatusBadge,
  AutoPayBadge,
} from "../../TenantBadges";
import {
  TENANT_MODES,
  TENANT_MODE_META,
  TENANT_MODE_TABS,
  DETAIL_MODAL_TAB_TO_MODE,
} from "../../../tenant.constants";
import { getTenantById } from "../../../../../api/tenants";
import { getTenantSubscription } from "../../../../../api/subscriptions";
import TenantDetailsTab from "./details/TenantDetailsTab";
import TenantSubscriptionTab from "./subscription/TenantSubscriptionTab";

const FEEDBACK_TONES = {
  success: {
    wrap: "bg-emerald-50/90 border-emerald-200 text-emerald-800",
    icon: faCheckCircle,
    iconColor: "text-emerald-600",
  },
  error: {
    wrap: "bg-rose-50/90 border-rose-200 text-rose-800",
    icon: faExclamationTriangle,
    iconColor: "text-rose-600",
  },
  info: {
    wrap: "bg-[#EBF2FE]/90 border-[#125FE2]/25 text-slate-800",
    icon: faInfoCircle,
    iconColor: "text-[#125FE2]",
  },
};

export function useTabFeedback(autoDismissMs = 5000) {
  const [feedback, setFeedback] = useState(null);
  const timerRef = useRef(null);

  const clearFeedback = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setFeedback(null);
  }, []);

  const showFeedback = useCallback(
    (type, text) => {
      if (!text) return;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setFeedback({ type: type || "info", text, id: Date.now() });
      if (autoDismissMs > 0) {
        timerRef.current = setTimeout(() => {
          setFeedback(null);
          timerRef.current = null;
        }, autoDismissMs);
      }
    },
    [autoDismissMs],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return {
    feedback,
    notify: showFeedback,
    clearFeedback,
  };
}

export function TabFeedbackBanner({ feedback, onDismiss, className = "" }) {
  if (!feedback?.text) return null;
  const tone = FEEDBACK_TONES[feedback.type] || FEEDBACK_TONES.info;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 transition-all ${tone.wrap} ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <FontAwesomeIcon
          icon={tone.icon}
          className={`${tone.iconColor} shrink-0 text-xs`}
        />
        <span className="leading-snug break-words">{feedback.text}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-current opacity-60 hover:opacity-100 p-0.5 shrink-0 transition-opacity"
          aria-label="Dismiss message"
        >
          <FontAwesomeIcon icon={faTimes} className="text-[11px]" />
        </button>
      )}
    </div>
  );
}

const TAB_ICONS = {
  overview: faBuilding,
  team: faUsers,
  sessions: faDesktop,
  integrations: faPlug,
  credentials: faKey,
  activity: faHistory,
};

const MODE_ICONS = {
  [TENANT_MODES.DETAILS]: faSliders,
  [TENANT_MODES.BILLING]: faCreditCard,
};

const resolveInitialModeAndTab = (initialMode, initialTab) => {
  if (initialMode === TENANT_MODES.BILLING || initialTab === "subscription") {
    const billingTabs = TENANT_MODE_TABS[TENANT_MODES.BILLING].map(
      (t) => t.key,
    );
    const resolvedSubTab =
      initialTab && billingTabs.includes(initialTab) ? initialTab : "lifecycle";
    return { mode: TENANT_MODES.BILLING, tab: resolvedSubTab };
  }

  if (initialTab && DETAIL_MODAL_TAB_TO_MODE[initialTab]) {
    const mappedMode = DETAIL_MODAL_TAB_TO_MODE[initialTab];
    if (mappedMode === TENANT_MODES.BILLING) {
      return { mode: TENANT_MODES.BILLING, tab: initialTab };
    }
    return { mode: TENANT_MODES.DETAILS, tab: initialTab };
  }

  return {
    mode: initialMode || TENANT_MODES.DETAILS,
    tab: "overview",
  };
};

const TenantDetailModal = ({
  open,
  tenantId,
  initialSnapshot = null,
  initialMode = TENANT_MODES.DETAILS,
  initialTab = "overview",
  onClose,
  onTenantMutated,
  onTenantDeleted,
  notify,
}) => {
  const initialResolved = resolveInitialModeAndTab(initialMode, initialTab);

  const [activeMode, setActiveMode] = useState(initialResolved.mode);
  const [activeTab, setActiveTab] = useState(initialResolved.tab);
  const [detail, setDetail] = useState(initialSnapshot);
  const [subscription, setSubscription] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open) {
      const next = resolveInitialModeAndTab(initialMode, initialTab);
      setActiveMode(next.mode);
      setActiveTab(next.tab);
    }
  }, [open, initialMode, initialTab, tenantId]);

  useEffect(() => {
    if (initialSnapshot && (!detail || detail.id !== initialSnapshot.id)) {
      setDetail(initialSnapshot);
    }
  }, [initialSnapshot, detail]);

  const fetchAll = useCallback(async () => {
    if (!tenantId) return;
    setLoadingDetail(true);
    setError(null);
    try {
      const [tenantRes, subRes] = await Promise.all([
        getTenantById(tenantId).catch((err) => ({
          __error:
            err?.response?.data?.message ||
            err?.message ||
            "Failed to load tenant details",
        })),
        getTenantSubscription(tenantId).catch(() => null),
      ]);

      if (tenantRes?.__error) {
        setError(tenantRes.__error);
      } else {
        const payload = tenantRes?.data?.tenant || tenantRes?.data || tenantRes;
        if (payload && typeof payload === "object") {
          setDetail(payload);
        }
      }

      if (subRes && !subRes.__error) {
        const subPayload = subRes?.data || subRes;
        setSubscription(subPayload);
      }
    } catch (err) {
      setError(err?.message || "Failed to load workspace details.");
    } finally {
      setLoadingDetail(false);
    }
  }, [tenantId]);

  useEffect(() => {
    if (open && tenantId) {
      fetchAll();
    }
  }, [open, tenantId, fetchAll]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const handleSwitchMode = (nextMode, preferredTab) => {
    setActiveMode(nextMode);
    if (preferredTab) {
      setActiveTab(preferredTab);
      return;
    }
    if (nextMode === TENANT_MODES.BILLING) {
      const validBilling = TENANT_MODE_TABS[TENANT_MODES.BILLING].some(
        (t) => t.key === activeTab,
      );
      if (!validBilling) setActiveTab("lifecycle");
    } else {
      const validDetails = TENANT_MODE_TABS[TENANT_MODES.DETAILS].some(
        (t) => t.key === activeTab,
      );
      if (!validDetails) setActiveTab("overview");
    }
  };

  if (!open) return null;

  const tenant = detail || initialSnapshot || {};
  const subSummary =
    subscription?.subscription ||
    tenant.subscription ||
    tenant.currentSubscription ||
    {};

  const subState =
    subSummary.state ||
    subSummary.status ||
    tenant.subscriptionState ||
    tenant.subscriptionStatus ||
    "NONE";

  const planName =
    subSummary.plan?.name ||
    subSummary.planName ||
    tenant.planName ||
    tenant.plan?.name ||
    null;

  const autoPayStatus =
    subSummary.autoPayStatus ||
    tenant.autoPayStatus ||
    (subSummary.autoPayEnabled ? "ACTIVE" : null);

  const detailsTabs = TENANT_MODE_TABS[TENANT_MODES.DETAILS];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="bg-[#F8FAFC] w-full max-w-6xl rounded-2xl shadow-2xl border border-slate-200/90 flex flex-col h-[90vh] max-h-[900px] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Top Modal Header */}
        <div className="bg-white px-5 pt-4 pb-0 border-b border-slate-200/80 shrink-0">
          <div className="flex items-start justify-between gap-4 pb-3.5">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#EBF2FE] text-[#125FE2] border border-[#125FE2]/15 flex items-center justify-center font-bold text-base shrink-0">
                {(tenant.name || "T").slice(0, 2).toUpperCase()}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-slate-900 truncate">
                    {tenant.name || "Tenant Workspace"}
                  </h2>
                  {tenant.companyCode && (
                    <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-md">
                      {tenant.companyCode}
                    </span>
                  )}
                  <AccountStatusBadge
                    status={tenant.status}
                    isActive={tenant.isActive}
                  />
                  <SubscriptionStatusBadge state={subState} />
                  {planName && (
                    <ToneBadge tone="blue" dot={false}>
                      {planName}
                    </ToneBadge>
                  )}
                  {autoPayStatus && <AutoPayBadge status={autoPayStatus} />}
                </div>

                <div className="flex items-center gap-3 mt-1 text-xs text-slate-500 flex-wrap">
                  {tenant.email && <span>{tenant.email}</span>}
                  {tenant.phone && (
                    <>
                      <span className="text-slate-300">•</span>
                      <span>{tenant.phone}</span>
                    </>
                  )}
                  {tenant.id && (
                    <>
                      <span className="text-slate-300">•</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        ID: {tenant.id}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right Controls: Mode Switcher + Refresh + Close */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80">
                {Object.values(TENANT_MODES).map((modeKey) => {
                  const meta = TENANT_MODE_META[modeKey];
                  const isActiveMode = activeMode === modeKey;
                  return (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => handleSwitchMode(modeKey)}
                      className={`h-7 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                        isActiveMode
                          ? "bg-white text-[#125FE2] shadow-xs border border-slate-200/60"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <FontAwesomeIcon
                        icon={MODE_ICONS[modeKey]}
                        className="text-[11px]"
                      />
                      <span>{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={fetchAll}
                disabled={loadingDetail}
                title="Refresh workspace data"
                className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors disabled:opacity-50"
              >
                <FontAwesomeIcon
                  icon={faSyncAlt}
                  className={`text-xs ${loadingDetail ? "animate-spin text-[#125FE2]" : ""}`}
                />
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors"
                aria-label="Close modal"
              >
                <FontAwesomeIcon icon={faTimes} className="text-sm" />
              </button>
            </div>
          </div>

          {/* Sub-Navigation Bar for DETAILS Mode */}
          {activeMode === TENANT_MODES.DETAILS && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px">
              {detailsTabs.map((tab) => {
                const isActive = activeTab === tab.key;
                const icon = TAB_ICONS[tab.key] || faBuilding;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                      isActive
                        ? "border-[#125FE2] text-[#125FE2] bg-[#EBF2FE]/30 rounded-t-lg"
                        : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-200"
                    }`}
                  >
                    <FontAwesomeIcon
                      icon={icon}
                      className={`text-[11px] ${
                        isActive ? "text-[#125FE2]" : "text-slate-400"
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FontAwesomeIcon icon={faExclamationTriangle} />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={fetchAll}
                className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 transition-colors"
              >
                Retry
              </button>
            </div>
          ) : activeMode === TENANT_MODES.DETAILS ? (
            <TenantDetailsTab
              activeTab={activeTab}
              tenantId={tenantId}
              detail={detail}
              subscription={subscription}
              loading={loadingDetail}
              onRefresh={fetchAll}
              onTenantMutated={onTenantMutated}
              onTenantDeleted={onTenantDeleted}
              onOpenSubscription={(subTab) =>
                handleSwitchMode(
                  TENANT_MODES.BILLING,
                  typeof subTab === "string" ? subTab : "lifecycle",
                )
              }
              notify={notify}
            />
          ) : (
            <TenantSubscriptionTab
              tenantId={tenantId}
              detail={detail}
              initialSubView={activeTab}
              onSubViewChange={setActiveTab}
              onParentRefresh={fetchAll}
              onTenantMutated={onTenantMutated}
              notify={notify}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default TenantDetailModal;
```

---

#### 2C. Complete Replacement File: `admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/TenantSubscriptionTab.jsx`

(Combines `TenantSubscriptionTab.jsx` and `SubLifecycleActionsPanel.jsx`, with updated `./tabs/` imports):

```jsx
// admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/TenantSubscriptionTab.jsx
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
import { getSubscriptionPlans } from "../../../../../../api/tenants";
import {
  getTenantSubscription,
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

  const usage = subData?.usage || subscription?.usage || detail?.usage || {};

  const effectiveLimits =
    subData?.effectiveLimits ||
    subscription?.effectiveLimits ||
    subscription?.limits ||
    {};

  const addOns =
    subData?.addOns || subscription?.addOns || detail?.addOns || [];

  const availableAddOns = subData?.availableAddOns || [];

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
          usage={usage}
          effectiveLimits={effectiveLimits}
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
        <SubBillingHistoryView tenantId={tenantId} notify={notify} />
      )}
    </div>
  );
};

export default TenantSubscriptionTab;
```

---

### Step 3: Find & Replace for Remaining Moved Files (Import Updates)

#### 1. `admin-web/src/pages/Tenants/TenantsPage.jsx`

**1. Find this exact code block**

```javascript
import CreateTenantModal from "./comps/modals/CreateTenantModal";
import BlockReasonModal from "./comps/modals/BlockReasonModal";
import DeleteTenantModal from "./comps/modals/DeleteTenantModal";
import TenantDetailModal from "./comps/modals/TenantDetailModal";
```

**2. Replace it with this code block**

```javascript
import CreateTenantModal from "./comps/modals/CreateTenantModal";
import BlockReasonModal from "./comps/modals/BlockReasonModal";
import DeleteTenantModal from "./comps/modals/DeleteTenantModal";
import TenantDetailModal from "./comps/modals/tenant-detail/TenantDetailModal";
```

---

#### 2. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantOverviewTab.jsx`

**1. Find this exact code block**

```javascript
import {
  ToneBadge,
  AccountStatusBadge,
  SubscriptionStatusBadge,
  AutoPayBadge,
} from "../../TenantBadges";
import {
  TENANT_PROFILE_GROUPS,
  TENANT_PROFILE_FIELDS_CONFIG,
  formatDate,
  formatDateTime,
  getDaysRemaining,
  getTenantProfileValue,
} from "../../../tenant.constants";
import {
  updateTenant,
  blockTenant,
  unblockTenant,
  deleteTenant,
} from "../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "./useTabFeedback";
```

**2. Replace it with this code block**

```javascript
import {
  ToneBadge,
  AccountStatusBadge,
  SubscriptionStatusBadge,
  AutoPayBadge,
} from "../../../../TenantBadges";
import {
  TENANT_PROFILE_GROUPS,
  TENANT_PROFILE_FIELDS_CONFIG,
  formatDate,
  formatDateTime,
  getDaysRemaining,
  getTenantProfileValue,
} from "../../../../../tenant.constants";
import {
  updateTenant,
  blockTenant,
  unblockTenant,
  deleteTenant,
} from "../../../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "../../TenantDetailModal";
```

---

#### 3. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantTeamTab.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../TenantBadges";
import { formatDateTime } from "../../../tenant.constants";
import {
  getTenantAgents,
  toggleTenantAgentStatus,
  forceLogoutAgent,
} from "../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "./useTabFeedback";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import { formatDateTime } from "../../../../../tenant.constants";
import {
  getTenantAgents,
  toggleTenantAgentStatus,
  forceLogoutAgent,
} from "../../../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "../../TenantDetailModal";
```

---

#### 4. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantSessionsTab.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../TenantBadges";
import { formatDateTime } from "../../../tenant.constants";
import {
  getTenantSessions,
  forceLogoutTenantSessions,
  forceLogoutAgent,
} from "../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "./useTabFeedback";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import { formatDateTime } from "../../../../../tenant.constants";
import {
  getTenantSessions,
  forceLogoutTenantSessions,
  forceLogoutAgent,
} from "../../../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "../../TenantDetailModal";
```

---

#### 5. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantIntegrationsTab.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../TenantBadges";
import { formatDateTime } from "../../../tenant.constants";
import { getTenantIntegrations } from "../../../../../api/tenants";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import { formatDateTime } from "../../../../../tenant.constants";
import { getTenantIntegrations } from "../../../../../../../api/tenants";
```

---

#### 6. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantCredentialsTab.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../TenantBadges";
import { formatDateTime } from "../../../tenant.constants";
import {
  getTenantCredentials,
  resetTenantPassword,
} from "../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "./useTabFeedback";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import { formatDateTime } from "../../../../../tenant.constants";
import {
  getTenantCredentials,
  resetTenantPassword,
} from "../../../../../../../api/tenants";
import { useTabFeedback, TabFeedbackBanner } from "../../TenantDetailModal";
```

---

#### 7. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantActivityTab.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../TenantBadges";
import { formatDateTime } from "../../../tenant.constants";
import { getTenantActivity } from "../../../../../api/tenants";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import { formatDateTime } from "../../../../../tenant.constants";
import { getTenantActivity } from "../../../../../../../api/tenants";
```

---

#### 8. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/tabs/SubPlanLifecycleView.jsx`

**1. Find this exact code block**

```javascript
import {
  ToneBadge,
  SubscriptionStatusBadge,
  AutoPayBadge,
} from "../../../TenantBadges";
import {
  formatDate,
  formatDateTime,
  getDaysRemaining,
} from "../../../../tenant.constants";
```

**2. Replace it with this code block**

```javascript
import {
  ToneBadge,
  SubscriptionStatusBadge,
  AutoPayBadge,
} from "../../../../TenantBadges";
import {
  formatDate,
  formatDateTime,
  getDaysRemaining,
} from "../../../../../tenant.constants";
```

---

#### 9. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/tabs/SubLimitsOverridesView.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../../TenantBadges";
import {
  getSubscriptionPlans,
  getEntitlementsMetadata,
} from "../../../../../../api/tenants";
import { updateSubscriptionOverrides } from "../../../../../../api/subscriptions";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import {
  getSubscriptionPlans,
  getEntitlementsMetadata,
} from "../../../../../../../api/tenants";
import { updateSubscriptionOverrides } from "../../../../../../../api/subscriptions";
```

---

#### 10. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/tabs/SubAddOnsView.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../../TenantBadges";
import { formatDate, formatDateTime } from "../../../../tenant.constants";
import { getAddOnsCatalog } from "../../../../../../api/tenants";
import {
  grantTenantAddOn,
  revokeTenantAddOn,
} from "../../../../../../api/subscriptions";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import { formatDate, formatDateTime } from "../../../../../tenant.constants";
import { getAddOnsCatalog } from "../../../../../../../api/tenants";
import {
  grantTenantAddOn,
  revokeTenantAddOn,
} from "../../../../../../../api/subscriptions";
```

---

#### 11. `admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/tabs/SubBillingHistoryView.jsx`

**1. Find this exact code block**

```javascript
import { ToneBadge } from "../../../TenantBadges";
import { formatDate, formatDateTime } from "../../../../tenant.constants";
import {
  getSubscriptionPayments,
  getSubscriptionInvoices,
} from "../../../../../../api/subscriptions";
```

**2. Replace it with this code block**

```javascript
import { ToneBadge } from "../../../../TenantBadges";
import { formatDate, formatDateTime } from "../../../../../tenant.constants";
import {
  getSubscriptionPayments,
  getSubscriptionInvoices,
} from "../../../../../../../api/subscriptions";
```
