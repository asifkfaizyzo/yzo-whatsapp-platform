// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantOverviewTab.jsx (do not remove this comment)
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faAddressBook,
  faArrowRight,
  faBan,
  faBullhorn,
  faCheckCircle,
  faCommentDots,
  faCreditCard,
  faExclamationTriangle,
  faLock,
  faShieldAlt,
  faSitemap,
  faSyncAlt,
  faTimesCircle,
  faTrashAlt,
  faUnlockAlt,
  faUserCheck,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";
import {
  BILLING_CYCLE_LABELS,
  formatDate,
  formatDateTime,
  getDaysRemaining,
  getOwnerFullName,
  getProfileFieldsByGroup,
  getTenantProfileValue,
  TENANT_PROFILE_GROUPS,
} from "../../../../../tenant.constants";

import {
  AccountStatusBadge,
  AutoPayBadge,
  OnboardingStatusBadge,
  SubscriptionStatusBadge,
  ToneBadge,
} from "../../../../TenantBadges";
import { useTabFeedback, TabFeedbackBanner } from "../../TenantDetailModal";
import StyledSelect from "../../../../../../../components/common/StyledSelect";
import {
  blockTenant,
  deleteTenant,
  getTenantById,
  unblockTenant,
} from "../../../../../../../api/tenants";

const CARD_SHELL =
  "bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]";
const TILE_SHELL =
  "flex flex-col gap-1 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/60";
const LABEL_SHELL =
  "text-[11px] font-medium text-slate-500 flex items-center gap-1.5";

const InfoItem = ({ label, value, icon: Icon = null, mono = false }) => (
  <div className={TILE_SHELL}>
    <span className={LABEL_SHELL}>
      {Icon && (
        <FontAwesomeIcon icon={Icon} className="text-[10px] text-slate-400" />
      )}
      {label}
    </span>
    <span
      className={`text-xs sm:text-[13px] text-slate-900 font-semibold break-words ${
        mono ? "tnum font-mono text-xs" : ""
      }`}
    >
      {value || "—"}
    </span>
  </div>
);

const ReadOnlyProfileField = ({ tenant, field, showLock = false }) => {
  const raw = getTenantProfileValue(tenant, field.key);

  let content;
  if (field.key === "websiteUrl" && raw) {
    content = (
      <a
        href={raw}
        target="_blank"
        rel="noreferrer"
        className="text-xs sm:text-[13px] font-semibold text-[#125FE2] hover:underline break-all"
      >
        {raw}
      </a>
    );
  } else {
    const display = field.key === "username" && raw ? `@${raw}` : raw || "—";
    const monoKeys = field.key === "username" || field.key === "phone";
    content = (
      <span
        className={`text-xs sm:text-[13px] text-slate-900 font-semibold break-words ${
          monoKeys ? "tnum font-mono text-xs" : ""
        }`}
      >
        {display}
      </span>
    );
  }

  return (
    <div className={TILE_SHELL}>
      <span className={LABEL_SHELL}>
        <FontAwesomeIcon
          icon={field.icon}
          className="text-[10px] text-slate-400"
        />
        {field.label}
      </span>
      {content}
      {showLock && field.locked && (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 mt-0.5">
          <FontAwesomeIcon icon={faLock} className="text-[9px]" />
          {field.lockNote}
        </span>
      )}
    </div>
  );
};

const EditableProfileField = ({ field, value, onChange, disabled = false }) => {
  const INPUT_BASE =
    "w-full h-10 px-3.5 text-sm bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all disabled:opacity-60 disabled:cursor-not-allowed";

  const selectOptions = (field.options || []).some((o) => o.value === "")
    ? field.options
    : [
        { value: "", label: field.placeholder || "Select..." },
        ...(field.options || []),
      ];

  let control;
  if (field.type === "textarea") {
    control = (
      <textarea
        rows={2}
        value={value ?? ""}
        maxLength={field.maxLength}
        placeholder={field.placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all resize-none leading-relaxed disabled:opacity-60 disabled:cursor-not-allowed"
      />
    );
  } else if (field.type === "select") {
    control = (
      <StyledSelect
        highlightActive={false}
        value={value ?? ""}
        disabled={disabled}
        options={selectOptions}
        onChange={(val) =>
          onChange(
            typeof val === "object" && val !== null && "target" in val
              ? val.target.value
              : val,
          )
        }
        placeholder={field.placeholder || "Select..."}
        className="w-full"
      />
    );
  } else {
    control = (
      <input
        type={field.type}
        value={value ?? ""}
        minLength={field.minLength}
        maxLength={field.maxLength}
        placeholder={field.placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT_BASE}
      />
    );
  }

  return (
    <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-[#F8FAFC] border border-[#125FE2]/25 focus-within:border-[#125FE2]/60 focus-within:bg-white transition-all">
      <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
        <FontAwesomeIcon
          icon={field.icon}
          className="text-[11px] text-[#125FE2]"
        />
        <span>{field.label}</span>
        {field.required && <span className="text-rose-500">*</span>}
      </label>
      {control}
    </div>
  );
};

const CapabilityPill = ({ ok, label }) => (
  <span
    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-xs font-semibold ${
      ok
        ? "bg-emerald-50/80 border-emerald-200/80 text-emerald-700"
        : "bg-rose-50/80 border-rose-200/80 text-rose-600"
    }`}
  >
    <FontAwesomeIcon
      icon={ok ? faCheckCircle : faTimesCircle}
      className={`text-[11px] ${ok ? "text-emerald-600" : "text-rose-500"}`}
    />
    {label}
  </span>
);

const TenantOverviewTab = ({
  tenant,
  detail,
  tenantId,
  subscription: propSubscription = null,
  loading = false,
  isEditingProfile = false,
  profileDraft = null,
  onProfileFieldChange = null,
  profileSaving = false,
  onTenantUpdated = null,
  onTenantMutated = null,
  onRefresh = null,
  onTenantDeleted = null,
  onOpenSubscription = null,
  notify = null,
}) => {
  const { feedback, notify: localNotify, clearFeedback } = useTabFeedback();
  const push = (type, msg) => {
    localNotify(type, msg);
    notify?.(type, msg);
  };

  const [govPanel, setGovPanel] = useState(null); // 'block' | 'delete' | null
  const [govBusy, setGovBusy] = useState(null); // 'block' | 'unblock' | 'delete'
  const [blockReason, setBlockReason] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");

  const tenantData = detail || tenant || {};
  const activeTenantId = tenantId || tenantData?.id;

  if (loading && !tenantData?.id) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 py-12 text-center text-xs text-slate-500 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <FontAwesomeIcon
          icon={faSyncAlt}
          className="animate-spin text-base text-[#125FE2] mb-2"
        />
        <p>Loading tenant overview...</p>
      </div>
    );
  }

  if (!tenantData?.id && !activeTenantId) return null;

  const account = tenantData.account || {
    status: tenantData.accountStatus || tenantData.status || "ACTIVE",
    blockedReason: tenantData.blockedReason || tenantData.blockReason || null,
    blockedAt: tenantData.blockedAt || null,
    deletedAt: tenantData.deletedAt || null,
    lastUnblockedAt: tenantData.lastUnblockedAt || null,
  };
  const onboarding = tenantData.onboarding || {};
  const counts = tenantData.counts || {
    agents: tenantData._count?.agents ?? 0,
    activeAgents: 0,
    contacts: tenantData._count?.contacts ?? 0,
    broadcasts: tenantData._count?.broadcastCampaigns ?? 0,
    templates: tenantData._count?.whatsappTemplates ?? 0,
    flows: tenantData._count?.flows ?? 0,
  };
  const access = tenantData.access || {
    canLogin: true,
    canUseApp: account.status === "ACTIVE",
    canUseBilling: true,
    state: account.status === "ACTIVE" ? "ALLOWED" : "DENIED",
    code:
      account.status === "ACTIVE" ? "ACCESS_PERMITTED" : "ACCOUNT_SUSPENDED",
  };
  const sub = tenantData.subscription || propSubscription || {};
  const autopay = tenantData.autopay || sub.autopay || {};

  const isBlocked = account.status === "BLOCKED";
  const isDeleted = account.status === "DELETED";
  const editReady =
    isEditingProfile &&
    !!profileDraft &&
    typeof onProfileFieldChange === "function";

  const usageItems = [
    {
      label: "Total Agents",
      value: counts.agents ?? tenantData._count?.agents ?? 0,
      sub: "All agent accounts",
      icon: faUsers,
    },
    {
      label: "Active Agents",
      value: counts.activeAgents ?? 0,
      sub: "Seats in use",
      icon: faUserCheck,
    },
    {
      label: "Contacts",
      value: counts.contacts ?? tenantData._count?.contacts ?? 0,
      sub: "Stored records",
      icon: faAddressBook,
    },
    {
      label: "Broadcasts",
      value: counts.broadcasts ?? tenantData._count?.broadcastCampaigns ?? 0,
      sub: "Campaigns sent",
      icon: faBullhorn,
    },
    {
      label: "Templates",
      value: counts.templates ?? tenantData._count?.whatsappTemplates ?? 0,
      sub: "Message templates",
      icon: faCommentDots,
    },
    {
      label: "Automation Flows",
      value: counts.flows ?? tenantData._count?.flows ?? 0,
      sub: "Configured workflows",
      icon: faSitemap,
    },
  ];

  const accessTone = access.canUseApp
    ? "emerald"
    : access.canLogin
      ? "amber"
      : "rose";

  const cycleLabel = BILLING_CYCLE_LABELS[sub.billingCycle] || sub.billingCycle;
  const daysLeft = getDaysRemaining(sub.periodEnd);
  const periodNote = sub.periodEnd
    ? `Period ends ${formatDate(sub.periodEnd)}${
        daysLeft !== null
          ? ` · ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? "" : "s"} ${daysLeft >= 0 ? "left" : "over"}`
          : ""
      }`
    : sub.state === "NONE"
      ? "No plan assigned yet"
      : "No period end (non-expiring)";

  const refreshTenant = async () => {
    const targetId = activeTenantId;
    if (!targetId) return;
    const res = await getTenantById(targetId);
    if (res?.success && res.data) {
      onTenantUpdated?.(res.data);
      onTenantMutated?.(res.data);
    }
    await onRefresh?.();
    return res;
  };

  const expectedDeleteName = (
    tenantData.tenantName ||
    tenantData.name ||
    tenantData.email ||
    ""
  )
    .trim()
    .toLowerCase();
  const deleteConfirmed =
    expectedDeleteName.length > 0 &&
    deleteConfirm.trim().toLowerCase() === expectedDeleteName;

  const openGovPanel = (panel) => {
    setGovPanel(panel);
    setBlockReason("");
    setDeleteConfirm("");
  };

  const handleBlock = async () => {
    const reason = blockReason.trim();
    if (reason.length < 3) {
      push("error", "Please provide a block reason of at least 3 characters.");
      return;
    }
    if (!activeTenantId) return;
    setGovBusy("block");
    const res = await blockTenant(activeTenantId, reason);
    setGovBusy(null);
    if (!res.success) {
      push("error", res.message || "Failed to block account.");
      return;
    }
    push(
      "success",
      res.message ||
        `Account blocked. ${res.data?.sessionsEnded ?? 0} session(s) ended.`,
    );
    setGovPanel(null);
    setBlockReason("");
    await refreshTenant();
  };

  const handleUnblock = async () => {
    if (!activeTenantId) return;
    setGovBusy("unblock");
    const res = await unblockTenant(activeTenantId);
    setGovBusy(null);
    if (!res.success) {
      push("error", res.message || "Failed to unblock account.");
      return;
    }
    push("success", res.message || "Account unblocked successfully.");
    await refreshTenant();
  };

  const handleDelete = async () => {
    if (!deleteConfirmed || !activeTenantId) return;
    setGovBusy("delete");
    const res = await deleteTenant(activeTenantId, deleteConfirm.trim());
    setGovBusy(null);
    if (!res.success) {
      push("error", res.message || "Failed to delete organization.");
      return;
    }
    push("success", res.message || "Organization deleted.");
    setGovPanel(null);
    setDeleteConfirm("");
    if (typeof onTenantDeleted === "function") {
      onTenantDeleted();
    } else {
      await refreshTenant();
    }
  };

  return (
    <div className="space-y-4">
      {/* Blocked / Deleted Banner */}
      {(isBlocked || isDeleted) && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200/80 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-100/80 border border-rose-200/80 text-rose-600 flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faBan} className="text-sm" />
          </div>
          <div className="space-y-0.5 text-xs min-w-0">
            <p className="font-bold text-rose-900 text-sm tracking-tight">
              {isDeleted ? "Organization Deleted" : "Account Access Blocked"}
            </p>
            {account.blockedReason && (
              <p className="text-rose-700 font-medium leading-relaxed">
                Reason: {account.blockedReason}
              </p>
            )}
            <p className="text-rose-500 tnum text-[11px]">
              {isDeleted
                ? `Deleted on ${formatDateTime(account.deletedAt)}`
                : `Blocked on ${formatDateTime(account.blockedAt)}`}
            </p>
          </div>
        </div>
      )}

      <TabFeedbackBanner feedback={feedback} onDismiss={clearFeedback} />

      {/* 1. Resource Usage Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
        {usageItems.map((item) => (
          <div
            key={item.label}
            className="px-3 py-2.5 rounded-xl bg-white border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 truncate">
                {item.label}
              </span>
              <div className="w-6 h-6 rounded-lg bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
                <FontAwesomeIcon icon={item.icon} className="text-[10px]" />
              </div>
            </div>
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-lg font-bold text-slate-900 leading-none tnum shrink-0">
                {item.value.toLocaleString()}
              </span>
              <span
                className="text-[10px] text-slate-400 truncate"
                title={item.sub}
              >
                {item.sub}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* 2. Profile groups (read-only or inline-editable) */}
      {TENANT_PROFILE_GROUPS.map((group) => {
        const fields = getProfileFieldsByGroup(group.id);
        if (!fields.length) return null;

        return (
          <div key={group.id} className={CARD_SHELL}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                <FontAwesomeIcon
                  icon={group.icon}
                  className="text-xs text-[#125FE2]"
                />
                <span>{group.label}</span>
              </h4>
              {editReady && group.note && (
                <span className="text-[11px] text-slate-400">{group.note}</span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {fields.map((field) =>
                editReady && field.isEditable && !field.locked ? (
                  <EditableProfileField
                    key={field.key}
                    field={field}
                    value={
                      profileDraft[field.key] ??
                      getTenantProfileValue(tenantData, field.key) ??
                      ""
                    }
                    onChange={(next) => onProfileFieldChange(field.key, next)}
                    disabled={profileSaving}
                  />
                ) : (
                  <ReadOnlyProfileField
                    key={field.key}
                    tenant={tenantData}
                    field={field}
                    showLock={editReady}
                  />
                ),
              )}
            </div>
          </div>
        );
      })}

      {/* 3. Owner Identity & Access Verdict */}
      <div className={CARD_SHELL}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
            <FontAwesomeIcon
              icon={faShieldAlt}
              className="text-xs text-[#125FE2]"
            />
            <span>Owner Identity & Access Verdict</span>
          </h4>
          <span className="text-[11px] text-slate-400">Runtime evaluation</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <InfoItem label="Owner" value={getOwnerFullName(tenantData)} />

          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>Access State</span>
            <div className="mt-0.5">
              {access.state ? (
                <ToneBadge tone={accessTone}>{access.state}</ToneBadge>
              ) : (
                <span className="text-xs text-slate-900 font-semibold">—</span>
              )}
            </div>
          </div>

          <InfoItem label="Verdict Code" value={access.code} mono />

          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>App Capabilities</span>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <CapabilityPill ok={!!access.canLogin} label="Login" />
              <CapabilityPill ok={!!access.canUseApp} label="Workspace" />
              <CapabilityPill ok={!!access.canUseBilling} label="Billing" />
            </div>
          </div>
        </div>

        {(access.reason || access.billingOnly) && (
          <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-200/80 text-xs text-amber-900 space-y-1">
            {access.reason && (
              <p className="flex items-start gap-2">
                <FontAwesomeIcon
                  icon={faExclamationTriangle}
                  className="text-amber-600 mt-0.5 shrink-0 text-xs"
                />
                <span>
                  <span className="font-semibold">Reason:</span> {access.reason}
                </span>
              </p>
            )}
            {access.billingOnly && (
              <p className="text-[11px] text-amber-800 font-medium">
                Billing-only access: the owner can settle invoices but cannot
                use the workspace.
              </p>
            )}
          </div>
        )}
      </div>

      {/* 4. Onboarding & Lifecycle */}
      <div className={CARD_SHELL}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
            <FontAwesomeIcon
              icon={faCheckCircle}
              className="text-xs text-[#125FE2]"
            />
            <span>Onboarding &amp; Lifecycle</span>
          </h4>
          <span className="text-[11px] text-slate-400">Account timestamps</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>Onboarding Stage</span>
            <div className="flex items-center gap-2 mt-0.5">
              <OnboardingStatusBadge status={onboarding.status} />
              {onboarding.step != null && (
                <span className="text-xs font-medium text-slate-500 tnum">
                  Step {onboarding.step}
                </span>
              )}
            </div>
          </div>

          <InfoItem
            label="Created Via"
            value={`${tenantData.createdVia || "SELF_SIGNUP"} (${tenantData.authProvider || "LOCAL"})`}
          />
          <InfoItem
            label="Email Verification"
            value={tenantData.isEmailVerified ? "Verified" : "Unverified"}
          />
          <InfoItem
            label="Created At"
            value={formatDateTime(tenantData.createdAt)}
            mono
          />
          <InfoItem
            label="Last Login"
            value={formatDateTime(tenantData.lastLoginAt)}
            mono
          />
          <InfoItem
            label="Onboarding Completed"
            value={formatDate(onboarding.completedAt)}
            mono
          />
          <InfoItem
            label="Pending Expires"
            value={formatDate(onboarding.pendingExpiresAt)}
            mono
          />
          <InfoItem
            label="Last Unblocked"
            value={formatDateTime(account.lastUnblockedAt)}
            mono
          />
          <InfoItem
            label="Last Profile Update"
            value={
              tenantData.updatedAt ? formatDateTime(tenantData.updatedAt) : "—"
            }
            mono
          />
        </div>

        {onboarding.staleWarningSentAt && (
          <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-200/80 text-xs text-amber-900 flex items-center gap-2">
            <FontAwesomeIcon
              icon={faExclamationTriangle}
              className="text-amber-600 text-xs shrink-0"
            />
            <span className="tnum">
              Stale onboarding warning sent{" "}
              {formatDateTime(onboarding.staleWarningSentAt)}
            </span>
          </div>
        )}
      </div>

      {/* 5. Subscription summary jump strip */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex items-center justify-between gap-4 flex-wrap">
        <div className="min-w-0 space-y-2">
          <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
            <FontAwesomeIcon
              icon={faCreditCard}
              className="text-xs text-[#125FE2]"
            />
            <span>Subscription</span>
          </h4>
          <div className="flex items-center gap-2 flex-wrap">
            {sub.planName ? (
              <>
                <ToneBadge tone="blue" dot={false}>
                  <span className="font-semibold">{sub.planName}</span>
                </ToneBadge>
                <SubscriptionStatusBadge
                  state={sub.state}
                  inGrace={sub.inGrace}
                />
                {cycleLabel && (
                  <span className="text-xs font-medium text-slate-500">
                    {cycleLabel}
                  </span>
                )}
                <AutoPayBadge status={autopay.status} />
              </>
            ) : (
              <ToneBadge tone="slate" dot={false}>
                No active plan
              </ToneBadge>
            )}
            {sub.pendingPlan && (
              <ToneBadge tone="amber" dot={false}>
                Staged: {sub.pendingPlan.name}
              </ToneBadge>
            )}
          </div>
          <p className="text-xs text-slate-500 tnum">{periodNote}</p>
        </div>

        {onOpenSubscription && !isDeleted && (
          <button
            type="button"
            onClick={() => {
              if (sub.planName) {
                onOpenSubscription("lifecycle", null);
              } else {
                onOpenSubscription("lifecycle", "ASSIGN");
              }
            }}
            className="btn-primary h-9 px-4 text-xs rounded-xl inline-flex items-center gap-2 shrink-0"
          >
            <span>{sub.planName ? "Manage Subscription" : "Assign Plan"}</span>
            <FontAwesomeIcon icon={faArrowRight} className="text-[11px]" />
          </button>
        )}
      </div>

      {/* 6. Account Governance */}
      <div className={CARD_SHELL}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
            <FontAwesomeIcon
              icon={faShieldAlt}
              className="text-xs text-[#125FE2]"
            />
            <span>Account Governance</span>
          </h4>
          <AccountStatusBadge status={account.status} />
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          Blocking immediately ends every active session for the owner and all
          team agents. Deleting is permanent: PENDING tenants with no billing
          history are hard-deleted; everyone else is soft-deleted with full
          workspace erasure.
        </p>

        {!isDeleted && (
          <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
            {isBlocked ? (
              <button
                type="button"
                onClick={handleUnblock}
                disabled={govBusy !== null}
                className="h-9 px-4 rounded-xl border border-emerald-200/80 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-700 text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                <FontAwesomeIcon
                  icon={govBusy === "unblock" ? faSyncAlt : faUnlockAlt}
                  className={`text-xs ${
                    govBusy === "unblock" ? "animate-spin" : ""
                  }`}
                />
                <span>
                  {govBusy === "unblock" ? "Unblocking..." : "Unblock Account"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openGovPanel(govPanel === "block" ? null : "block")
                }
                disabled={govBusy !== null}
                className={`h-9 px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 ${
                  govPanel === "block"
                    ? "border-amber-300 bg-amber-100/80 text-amber-800"
                    : "border-amber-200/80 bg-amber-50/60 hover:bg-amber-100/60 text-amber-700"
                }`}
              >
                <FontAwesomeIcon icon={faBan} className="text-xs" />
                <span>Block Account</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                openGovPanel(govPanel === "delete" ? null : "delete")
              }
              disabled={govBusy !== null}
              className={`h-9 px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 ${
                govPanel === "delete"
                  ? "border-rose-300 bg-rose-100/80 text-rose-800"
                  : "border-rose-200/80 bg-rose-50/60 hover:bg-rose-100/60 text-rose-600"
              }`}
            >
              <FontAwesomeIcon icon={faTrashAlt} className="text-xs" />
              <span>Delete Organization</span>
            </button>
          </div>
        )}

        {/* Animated Inline Governance Drawers */}
        <AnimatePresence mode="wait">
          {govPanel === "block" && !isBlocked && (
            <motion.div
              key="gov-block"
              initial={{ opacity: 0, y: -6, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.99 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 rounded-2xl border border-amber-200/90 bg-amber-50/70 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0">
                  <FontAwesomeIcon
                    icon={faExclamationTriangle}
                    className="text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-amber-950">
                    Block this account?
                  </p>
                  <p className="text-xs text-amber-800 leading-relaxed mt-0.5">
                    Every active session for the owner and all team agents ends
                    immediately and queued Razorpay mandates are cancelled. The
                    subscription itself is left untouched.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-amber-900 mb-1.5">
                  Block Reason <span className="text-rose-500">*</span>{" "}
                  <span className="text-amber-700/80 font-normal">
                    (3–500 characters)
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={blockReason}
                  maxLength={500}
                  placeholder="Why is this account being blocked?"
                  onChange={(e) => setBlockReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200/90 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-amber-500/15 focus:border-amber-400 transition-all resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openGovPanel(null)}
                  disabled={govBusy !== null}
                  className="btn-secondary h-9 px-4 text-xs rounded-xl disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBlock}
                  disabled={govBusy !== null || blockReason.trim().length < 3}
                  className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  <FontAwesomeIcon
                    icon={govBusy === "block" ? faSyncAlt : faBan}
                    className={`text-xs ${
                      govBusy === "block" ? "animate-spin" : ""
                    }`}
                  />
                  <span>
                    {govBusy === "block" ? "Blocking..." : "Confirm Block"}
                  </span>
                </button>
              </div>
            </motion.div>
          )}

          {govPanel === "delete" && (
            <motion.div
              key="gov-delete"
              initial={{ opacity: 0, y: -6, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.99 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="p-4 rounded-2xl border border-rose-200/90 bg-rose-50/70 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-100 border border-rose-200/80 text-rose-600 flex items-center justify-center shrink-0">
                  <FontAwesomeIcon
                    icon={faExclamationTriangle}
                    className="text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rose-950">
                    Delete this organization permanently?
                  </p>
                  <p className="text-xs text-rose-800 leading-relaxed mt-0.5">
                    Tenants still in PENDING onboarding with no payments or
                    invoices are hard-deleted. Everyone else is soft-deleted:
                    workspace data is erased, agents are tombstoned, and the
                    signup email is added to the trial registry. This action
                    cannot be undone.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-rose-900 mb-1.5">
                  Type{" "}
                  <span className="font-mono font-semibold text-rose-950 bg-rose-100/80 px-1.5 py-0.5 rounded-md">
                    {tenantData.tenantName ||
                      tenantData.name ||
                      tenantData.email}
                  </span>{" "}
                  to confirm <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={deleteConfirm}
                  placeholder={
                    tenantData.tenantName ||
                    tenantData.name ||
                    tenantData.email
                  }
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-rose-200/90 bg-white text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-rose-500/15 focus:border-rose-400 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openGovPanel(null)}
                  disabled={govBusy !== null}
                  className="btn-secondary h-9 px-4 text-xs rounded-xl disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={govBusy !== null || !deleteConfirmed}
                  className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  <FontAwesomeIcon
                    icon={govBusy === "delete" ? faSyncAlt : faTrashAlt}
                    className={`text-xs ${
                      govBusy === "delete" ? "animate-spin" : ""
                    }`}
                  />
                  <span>
                    {govBusy === "delete"
                      ? "Deleting..."
                      : "Permanently Delete"}
                  </span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default TenantOverviewTab;