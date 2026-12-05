// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantOverviewTab.jsx (do not remove this comment)
import React, { useState } from "react";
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
  "p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]";
const TILE_SHELL =
  "flex flex-col gap-1 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70";
const LABEL_SHELL =
  "text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5";

const InfoItem = ({ label, value, icon: Icon = null, mono = false }) => (
  <div className={TILE_SHELL}>
    <span className={LABEL_SHELL}>
      {Icon && (
        <FontAwesomeIcon icon={Icon} className="text-[10px] text-slate-400" />
      )}
      {label}
    </span>
    <span
      className={`text-xs sm:text-[13px] text-slate-800 font-semibold break-words ${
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
        className={`text-xs sm:text-[13px] text-slate-800 font-semibold break-words ${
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
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400">
          <FontAwesomeIcon icon={faLock} className="text-[9px]" />
          {field.lockNote}
        </span>
      )}
    </div>
  );
};

 
const EditableProfileField = ({ field, value, onChange, disabled = false }) => {
  const CONTROL_BASE =
    "w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[13px] text-slate-800 placeholder:text-slate-300 focus:outline-none focus:border-[#125FE2] focus:ring-[3px] focus:ring-[#125FE2]/10 transition disabled:opacity-60 disabled:cursor-not-allowed";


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
        className={`${CONTROL_BASE} resize-none leading-relaxed`}
      />
    );
  } else if (field.type === "select") {
    control = (
      <StyledSelect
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
        className="w-full text-[13px]"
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
        className={CONTROL_BASE}
      />
    );
  }


  return (
    <div className="flex flex-col gap-1 p-3 rounded-xl bg-white border border-[#125FE2]/25 focus-within:border-[#125FE2]/50 transition-colors">
      <label className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
        <FontAwesomeIcon
          icon={field.icon}
          className="text-[10px] text-slate-400"
        />
        {field.label}
        {field.required && <span className="text-rose-500">*</span>}
      </label>
      {control}
    </div>
  );
};

const CapabilityPill = ({ ok, label }) => (
  <span
    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
      ok ? "text-emerald-700" : "text-rose-600"
    }`}
  >
    <FontAwesomeIcon
      icon={ok ? faCheckCircle : faTimesCircle}
      className="text-[13px]"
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
      <div className="py-12 text-center text-xs text-slate-400">
        <FontAwesomeIcon
          icon={faSyncAlt}
          className="animate-spin text-lg text-[#125FE2] mb-2"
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
        <div className="p-4 rounded-2xl bg-rose-50/90 border border-rose-200 flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faBan} className="text-[15px]" />
          </div>
          <div className="space-y-0.5 text-xs min-w-0">
            <p className="font-bold text-rose-900 text-sm">
              {isDeleted ? "Organization Deleted" : "Account Access Blocked"}
            </p>
            {account.blockedReason && (
              <p className="text-rose-700 font-medium">
                Reason: {account.blockedReason}
              </p>
            )}
            <p className="text-rose-500 tnum">
              {isDeleted
                ? `Deleted on ${formatDateTime(account.deletedAt)}`
                : `Blocked on ${formatDateTime(account.blockedAt)}`}
            </p>
          </div>
        </div>
      )}

      <TabFeedbackBanner feedback={feedback} onDismiss={clearFeedback} />

      {/* 1. Resource Usage Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {usageItems.map((item) => (
          <div
            key={item.label}
            className="p-3.5 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400 truncate">
                {item.label}
              </span>
              <div className="w-7 h-7 rounded-lg bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
                <FontAwesomeIcon icon={item.icon} className="text-[13px]" />
              </div>
            </div>
            <div>
              <div className="text-xl font-bold text-slate-900 leading-none tnum">
                {item.value.toLocaleString()}
              </div>
              <div className="text-[10.5px] text-slate-400 mt-1">
                {item.sub}
              </div>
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
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <FontAwesomeIcon
                  icon={group.icon}
                  className="text-[11px] text-[#125FE2]"
                />
                {group.label}
              </h4>
              {editReady && group.note && (
                <span className="text-[10px] italic text-slate-400">
                  {group.note}
                </span>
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
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
          <FontAwesomeIcon
            icon={faShieldAlt}
            className="text-[11px] text-[#125FE2]"
          />
          Owner Identity & Access Verdict
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <InfoItem label="Owner" value={getOwnerFullName(tenantData)} />

          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>Access State</span>
            <div>
              {access.state ? (
                <ToneBadge tone={accessTone}>{access.state}</ToneBadge>
              ) : (
                <span className="text-xs text-slate-800 font-semibold">—</span>
              )}
            </div>
          </div>

          <InfoItem label="Verdict Code" value={access.code} mono />

          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>App Capabilities</span>
            <div className="flex items-center gap-3 flex-wrap mt-0.5">
              <CapabilityPill ok={!!access.canLogin} label="Login" />
              <CapabilityPill ok={!!access.canUseApp} label="Workspace" />
              <CapabilityPill ok={!!access.canUseBilling} label="Billing" />
            </div>
          </div>
        </div>
        {(access.reason || access.billingOnly) && (
          <div className="mt-2.5 flex flex-col gap-1">
            {access.reason && (
              <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
                <FontAwesomeIcon
                  icon={faExclamationTriangle}
                  className="text-[10px] text-amber-500 mt-0.5"
                />
                <span>
                  <span className="font-semibold">Reason:</span> {access.reason}
                </span>
              </p>
            )}
            {access.billingOnly && (
              <p className="text-[11px] text-amber-600 font-medium">
                Billing-only access: the owner can settle invoices but cannot
                use the workspace.
              </p>
            )}
          </div>
        )}
      </div>

      {/* 4. Onboarding & Lifecycle */}
      <div className={CARD_SHELL}>
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
          <FontAwesomeIcon
            icon={faExclamationTriangle}
            className="text-[11px] text-[#125FE2] hidden"
          />
          Onboarding &amp; Lifecycle
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>Onboarding Stage</span>
            <div className="flex items-center gap-2">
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
          <p className="mt-2.5 text-[11px] text-amber-600 flex items-center gap-1.5">
            <FontAwesomeIcon
              icon={faExclamationTriangle}
              className="text-[10px]"
            />
            Stale onboarding warning sent{" "}
            {formatDateTime(onboarding.staleWarningSentAt)}
          </p>
        )}
      </div>

      {/* 5. Subscription summary jump strip */}
      <div
        className={`${CARD_SHELL} flex items-center justify-between gap-4 flex-wrap`}
      >
        <div className="min-w-0">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
            <FontAwesomeIcon
              icon={faCreditCard}
              className="text-[11px] text-[#125FE2]"
            />
            Subscription
          </h4>
          <div className="flex items-center gap-1.5 flex-wrap">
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
                  <span className="text-[11px] font-medium text-slate-500">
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
          <p className="text-[11px] text-slate-400 mt-1.5">{periodNote}</p>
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
            className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors shrink-0"
          >
            {sub.planName ? "Manage Subscription" : "Assign Plan"}
            <FontAwesomeIcon icon={faArrowRight} className="text-[11px]" />
          </button>
        )}
      </div>

      {/* 6. Account Governance */}
      <div className={CARD_SHELL}>
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <FontAwesomeIcon
              icon={faShieldAlt}
              className="text-[11px] text-[#125FE2]"
            />
            Account Governance
          </h4>
          <AccountStatusBadge status={account.status} />
        </div>

        <p className="text-[11.5px] text-slate-500 leading-relaxed mb-3">
          Blocking immediately ends every active session for the owner and all
          team agents. Deleting is permanent: PENDING tenants with no billing
          history are hard-deleted; everyone else is soft-deleted with full
          workspace erasure.
        </p>

        {!isDeleted && (
          <div className="flex items-center gap-2 flex-wrap">
            {isBlocked ? (
              <button
                type="button"
                onClick={handleUnblock}
                disabled={govBusy !== null}
                className="h-9 px-3.5 rounded-xl border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <FontAwesomeIcon icon={faUnlockAlt} className="text-[12px]" />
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
                className="h-9 px-3.5 rounded-xl border border-amber-200 text-amber-700 hover:bg-amber-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <FontAwesomeIcon icon={faBan} className="text-[12px]" />
                <span>Block Account</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                openGovPanel(govPanel === "delete" ? null : "delete")
              }
              disabled={govBusy !== null}
              className="h-9 px-3.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <FontAwesomeIcon icon={faTrashAlt} className="text-[12px]" />
              <span>Delete Organization</span>
            </button>
          </div>
        )}

        {/* Inline block confirmation */}
        {govPanel === "block" && !isBlocked && (
          <div className="mt-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2.5">
            <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
              <FontAwesomeIcon
                icon={faExclamationTriangle}
                className="text-[12px]"
              />
              Block this account?
            </p>
            <p className="text-[11.5px] text-amber-700 leading-relaxed">
              Every active session for the owner and all team agents ends
              immediately and queued Razorpay mandates are cancelled. The
              subscription itself is left untouched.
            </p>
            <div className="space-y-1.5">
              <label className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-800">
                Reason (required, 3-500 characters)
              </label>
              <textarea
                rows={2}
                value={blockReason}
                maxLength={500}
                placeholder="Why is this account being blocked?"
                onChange={(e) => setBlockReason(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-amber-200 bg-white text-[13px] text-slate-800 placeholder:text-amber-300 focus:outline-none focus:border-amber-400 focus:ring-[3px] focus:ring-amber-400/15 transition resize-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => openGovPanel(null)}
                disabled={govBusy !== null}
                className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBlock}
                disabled={govBusy !== null || blockReason.trim().length < 3}
                className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                {govBusy === "block" ? "Blocking..." : "Confirm Block"}
              </button>
            </div>
          </div>
        )}

        {/* Inline delete confirmation */}
        {govPanel === "delete" && (
          <div className="mt-3 p-3.5 rounded-xl border border-rose-200 bg-rose-50/70 space-y-2.5">
            <p className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
              <FontAwesomeIcon
                icon={faExclamationTriangle}
                className="text-[12px]"
              />
              Delete this organization permanently?
            </p>
            <p className="text-[11.5px] text-rose-700 leading-relaxed">
              Tenants still in PENDING onboarding with no payments or invoices
              are hard-deleted. Everyone else is soft-deleted: workspace data is
              erased, agents are tombstoned, and the signup email is added to
              the trial registry. This action cannot be undone.
            </p>
            <div className="space-y-1.5">
              <label className="text-[10.5px] font-semibold uppercase tracking-wider text-rose-800">
                Type "
                {tenantData.tenantName || tenantData.name || tenantData.email}"
                to confirm
              </label>
              <input
                type="text"
                value={deleteConfirm}
                placeholder={
                  tenantData.tenantName || tenantData.name || tenantData.email
                }
                onChange={(e) => setDeleteConfirm(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-rose-200 bg-white text-[13px] text-slate-800 placeholder:text-rose-300 focus:outline-none focus:border-rose-400 focus:ring-[3px] focus:ring-rose-400/15 transition"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => openGovPanel(null)}
                disabled={govBusy !== null}
                className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={govBusy !== null || !deleteConfirmed}
                className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                {govBusy === "delete" ? "Deleting..." : "Permanently Delete"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TenantOverviewTab;
