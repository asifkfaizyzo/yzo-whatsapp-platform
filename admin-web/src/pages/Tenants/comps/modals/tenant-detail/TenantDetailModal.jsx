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
  faPen,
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
  getTenantProfileValue,
  getEditableProfileFields,
} from "../../../tenant.constants";
import { getTenantById, updateTenant } from "../../../../../api/tenants";
import { getSubscriptionByTenantId as getTenantSubscription } from "../../../../../api/subscriptions";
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
  isOpen,
  tenantId,
  tenant: tenantProp,
  initialSnapshot = null,
  initialMode = TENANT_MODES.DETAILS,
  initialTab = "overview",
  onClose,
  onTenantMutated,
  onTenantUpdated,
  onTenantDeleted,
  notify,
}) => {
  const isModalOpen = open ?? isOpen ?? false;
  const resolvedTenantId = tenantId || tenantProp?.id || initialSnapshot?.id;
  const resolvedSnapshot =
    initialSnapshot ||
    (tenantProp && typeof tenantProp === "object" ? tenantProp : null);
  const handleTenantMutated = onTenantMutated || onTenantUpdated;

  const initialResolved = resolveInitialModeAndTab(initialMode, initialTab);

  const [activeMode, setActiveMode] = useState(initialResolved.mode);
  const [activeTab, setActiveTab] = useState(initialResolved.tab);
  const [detail, setDetail] = useState(resolvedSnapshot);
  const [subscription, setSubscription] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState(null);

  // Profile Inline Edit State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState(null);
  const [profileSaving, setProfileSaving] = useState(false);

  const {
    feedback: modalFeedback,
    notify: modalNotify,
    clearFeedback: clearModalFeedback,
  } = useTabFeedback();
  const notifyFn = notify || modalNotify;

  useEffect(() => {
    if (isModalOpen) {
      const next = resolveInitialModeAndTab(initialMode, initialTab);
      setActiveMode(next.mode);
      setActiveTab(next.tab);
      setIsEditingProfile(false);
      setProfileDraft(null);
    }
  }, [isModalOpen, initialMode, initialTab, resolvedTenantId]);

  useEffect(() => {
    if (resolvedSnapshot && (!detail || detail.id !== resolvedSnapshot.id)) {
      setDetail(resolvedSnapshot);
    }
  }, [resolvedSnapshot, detail]);

  const fetchAll = useCallback(async () => {
    if (!resolvedTenantId) return;
    setLoadingDetail(true);
    setError(null);
    try {
      const [tenantRes, subRes] = await Promise.all([
        getTenantById(resolvedTenantId).catch((err) => ({
          __error:
            err?.response?.data?.message ||
            err?.message ||
            "Failed to load tenant details",
        })),
        getTenantSubscription(resolvedTenantId).catch(() => null),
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
  }, [resolvedTenantId]);

  useEffect(() => {
    if (isModalOpen && resolvedTenantId) {
      fetchAll();
    }
  }, [isModalOpen, resolvedTenantId, fetchAll]);

  useEffect(() => {
    if (!isModalOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isModalOpen, onClose]);

  const handleSwitchMode = (nextMode, preferredTab) => {
    if (isEditingProfile) {
      setIsEditingProfile(false);
      setProfileDraft(null);
    }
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

  const handleSwitchDetailsTab = (tabKey) => {
    if (isEditingProfile) {
      setIsEditingProfile(false);
      setProfileDraft(null);
    }
    setActiveTab(tabKey);
  };

  const handleStartEditProfile = () => {
    const currentTenant = detail || resolvedSnapshot || {};
    const editableFields = getEditableProfileFields();
    const draft = {};
    editableFields.forEach((field) => {
      draft[field.key] = getTenantProfileValue(currentTenant, field.key) ?? "";
    });
    setProfileDraft(draft);
    setIsEditingProfile(true);
  };

  const handleCancelEditProfile = () => {
    setIsEditingProfile(false);
    setProfileDraft(null);
  };

  const handleProfileFieldChange = (key, value) => {
    setProfileDraft((prev) => ({
      ...(prev || {}),
      [key]: value,
    }));
  };

  const handleSaveProfile = async () => {
    if (!resolvedTenantId || !profileDraft) return;

    if (
      profileDraft.tenantName !== undefined &&
      profileDraft.tenantName.trim().length < 2
    ) {
      notifyFn("error", "Organization name must be at least 2 characters.");
      return;
    }

    const payload = {};
    Object.entries(profileDraft).forEach(([key, val]) => {
      if (typeof val === "string") {
        const trimmed = val.trim();
        payload[key] = trimmed === "" ? null : trimmed;
      } else {
        payload[key] = val;
      }
    });

    if (payload.tenantName === null) {
      notifyFn("error", "Organization name is required.");
      return;
    }

    setProfileSaving(true);
    try {
      const res = await updateTenant(resolvedTenantId, payload);
      if (!res.success) {
        notifyFn("error", res.message || "Failed to update profile.");
        return;
      }
      const updatedTenant = res.data?.tenant || res.data;
      if (updatedTenant && typeof updatedTenant === "object") {
        setDetail(updatedTenant);
      }
      handleTenantMutated?.(updatedTenant || payload);
      setIsEditingProfile(false);
      setProfileDraft(null);
      notifyFn("success", "Organization profile updated successfully.");
      fetchAll();
    } catch (err) {
      notifyFn("error", err?.message || "Failed to save profile changes.");
    } finally {
      setProfileSaving(false);
    }
  };

  if (!isModalOpen) return null;

  const tenant = detail || resolvedSnapshot || {};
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
                      <span>{meta.shortLabel || meta.label}</span>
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
            <div className="flex items-center justify-between gap-3 overflow-x-auto no-scrollbar -mb-px">
              <div className="flex items-center gap-1 min-w-0">
                {detailsTabs.map((tab) => {
                  const isActive = activeTab === tab.key;
                  const icon = TAB_ICONS[tab.key] || faBuilding;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => handleSwitchDetailsTab(tab.key)}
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

              {/* Profile Edit Trigger Controls (Overview tab only) */}
              {activeTab === "overview" &&
                tenant.status !== "DELETED" &&
                tenant.accountStatus !== "DELETED" &&
                !tenant.deletedAt && (
                  <div className="flex items-center gap-2 pb-1.5 shrink-0">
                    {isEditingProfile ? (
                      <>
                        <button
                          type="button"
                          onClick={handleCancelEditProfile}
                          disabled={profileSaving}
                          className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <FontAwesomeIcon
                            icon={faTimes}
                            className="text-[11px]"
                          />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveProfile}
                          disabled={profileSaving}
                          className="h-7 px-3 rounded-lg bg-[#125FE2] hover:bg-[#0E4FC3] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs disabled:opacity-50"
                        >
                          <FontAwesomeIcon
                            icon={profileSaving ? faSyncAlt : faCheckCircle}
                            className={`text-[11px] ${profileSaving ? "animate-spin" : ""}`}
                          />
                          <span>
                            {profileSaving ? "Saving..." : "Save Changes"}
                          </span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartEditProfile}
                        className="h-7 px-3 rounded-lg border border-[#125FE2]/30 bg-[#EBF2FE]/60 hover:bg-[#EBF2FE] text-[#125FE2] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FontAwesomeIcon icon={faPen} className="text-[11px]" />
                        <span>Edit Profile</span>
                      </button>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          <TabFeedbackBanner
            feedback={modalFeedback}
            onDismiss={clearModalFeedback}
            className="mb-4"
          />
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
              tenantId={resolvedTenantId}
              detail={detail}
              subscription={subscription}
              loading={loadingDetail}
              isEditingProfile={isEditingProfile}
              profileDraft={profileDraft}
              onProfileFieldChange={handleProfileFieldChange}
              profileSaving={profileSaving}
              onRefresh={fetchAll}
              onTenantMutated={handleTenantMutated}
              onTenantDeleted={onTenantDeleted}
              onOpenSubscription={(subTab) =>
                handleSwitchMode(
                  TENANT_MODES.BILLING,
                  typeof subTab === "string" ? subTab : "lifecycle",
                )
              }
              notify={notifyFn}
            />
          ) : (
            <TenantSubscriptionTab
              tenantId={resolvedTenantId}
              detail={detail}
              initialSubView={activeTab}
              onSubViewChange={setActiveTab}
              onParentRefresh={fetchAll}
              onTenantMutated={handleTenantMutated}
              notify={notify}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default TenantDetailModal;
