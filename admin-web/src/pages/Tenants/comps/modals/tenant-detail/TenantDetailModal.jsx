// admin-web/src/pages/Tenants/comps/modals/tenant-detail/TenantDetailModal.jsx (do not remove this comment)
import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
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
  faLayerGroup,
  faPuzzlePiece,
  faFileInvoiceDollar,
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
    wrap: "bg-emerald-50/90 border-emerald-200/80 text-emerald-800",
    icon: faCheckCircle,
    iconColor: "text-emerald-600",
  },
  error: {
    wrap: "bg-rose-50 border-rose-200/80 text-rose-700",
    icon: faExclamationTriangle,
    iconColor: "text-rose-600",
  },
  info: {
    wrap: "bg-[#125FE2]/[0.06] border-[#125FE2]/25 text-slate-800",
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
      className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2.5 transition-all ${tone.wrap} ${className}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <FontAwesomeIcon
          icon={tone.icon}
          className={`${tone.iconColor} shrink-0 text-sm`}
        />
        <span className="leading-snug break-words">{feedback.text}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-current opacity-60 hover:opacity-100 p-1 rounded-lg shrink-0 transition-opacity"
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
  lifecycle: faLayerGroup,
  limits: faSliders,
  addons: faPuzzlePiece,
  history: faFileInvoiceDollar,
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

  const scrollBodyRef = useRef(null);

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
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeMode, activeTab]);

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
    <AnimatePresence>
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

        {/* Modal Dialog — Locked Height so Tabs Never Jump */}
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 10 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] w-full max-w-6xl h-[90vh] max-h-[900px] shrink-0 flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Modal Header */}
          <div className="bg-white px-6 pt-5 pb-4 shrink-0">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center font-bold text-sm shrink-0">
                  {(tenant.name || "T").slice(0, 2).toUpperCase()}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900 tracking-tight truncate">
                      {tenant.name || "Tenant Workspace"}
                    </h2>
                    {tenant.companyCode && (
                      <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-lg">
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

                  <div className="flex items-center gap-2.5 mt-0.5 text-xs text-slate-500 flex-wrap">
                    {tenant.email && <span>{tenant.email}</span>}
                    {tenant.phone && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="tnum">{tenant.phone}</span>
                      </>
                    )}
                    {tenant.id && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="font-mono text-[11px] text-slate-400 tnum">
                          ID: {tenant.id}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Controls: Recessed Mode Switcher + Refresh + Close */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200/70">
                  {Object.values(TENANT_MODES).map((modeKey) => {
                    const meta = TENANT_MODE_META[modeKey];
                    const isActiveMode = activeMode === modeKey;
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => handleSwitchMode(modeKey)}
                        className={`relative h-7 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus:outline-none ${
                          isActiveMode
                            ? "text-white"
                            : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                        }`}
                      >
                        {isActiveMode && (
                          <motion.div
                            layoutId="tenantDetailModePill"
                            transition={{
                              type: "spring",
                              stiffness: 420,
                              damping: 32,
                            }}
                            className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
                          />
                        )}
                        <FontAwesomeIcon
                          icon={MODE_ICONS[modeKey]}
                          className="relative z-10 text-[11px] shrink-0"
                        />
                        <span className="relative z-10">
                          {meta.shortLabel || meta.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={fetchAll}
                  disabled={loadingDetail}
                  title="Refresh workspace data"
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 disabled:opacity-40"
                >
                  <FontAwesomeIcon
                    icon={faSyncAlt}
                    className={`text-xs ${
                      loadingDetail ? "animate-spin text-[#125FE2]" : ""
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                  aria-label="Close modal"
                >
                  <FontAwesomeIcon icon={faTimes} className="text-sm" />
                </button>
              </div>
            </div>
          </div>

          {/* Recessed Dock-Style Sub-Navigation Bar */}
          <div className="px-6 pb-3 bg-white border-b border-slate-200/80 shrink-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200/70 overflow-x-auto no-scrollbar min-w-0">
                {(activeMode === TENANT_MODES.DETAILS
                  ? detailsTabs
                  : TENANT_MODE_TABS[TENANT_MODES.BILLING] || []
                ).map((tab) => {
                  const isActive = activeTab === tab.key;
                  const icon = TAB_ICONS[tab.key] || faBuilding;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => handleSwitchDetailsTab(tab.key)}
                      className={`relative py-1.5 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors focus:outline-none ${
                        isActive
                          ? "text-white"
                          : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="tenantDetailSubTabPill"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 32,
                          }}
                          className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
                        />
                      )}
                      <FontAwesomeIcon
                        icon={icon}
                        className="relative z-10 text-[11px] shrink-0"
                      />
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Right Action: Profile Edit Controls (Overview tab) or Refresh Billing (Billing Mode) */}
              {activeMode === TENANT_MODES.DETAILS ? (
                activeTab === "overview" &&
                tenant.status !== "DELETED" &&
                tenant.accountStatus !== "DELETED" &&
                !tenant.deletedAt && (
                  <div className="flex items-center gap-2 shrink-0">
                    {isEditingProfile ? (
                      <>
                        <button
                          type="button"
                          onClick={handleCancelEditProfile}
                          disabled={profileSaving}
                          className="btn-secondary h-8 px-3 text-xs rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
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
                          className="btn-primary h-8 px-3.5 text-xs rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <FontAwesomeIcon
                            icon={profileSaving ? faSyncAlt : faCheckCircle}
                            className={`text-[11px] ${
                              profileSaving ? "animate-spin" : ""
                            }`}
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
                        className="h-8 px-3 rounded-xl border border-[#125FE2]/25 bg-[#125FE2]/[0.08] hover:bg-[#125FE2]/[0.14] text-[#125FE2] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FontAwesomeIcon
                          icon={faPen}
                          className="text-[11px]"
                        />
                        <span>Edit Profile</span>
                      </button>
                    )}
                  </div>
                )
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  
                </div>
              )}
            </div>
          </div>

          {/* Scrollable Modal Body (Stable Gutter) */}
          <div
            ref={scrollBodyRef}
            className="flex-1 min-h-0 overflow-y-scroll [scrollbar-gutter:stable] p-5 sm:p-6 bg-[#F8FAFC]"
          >
            <TabFeedbackBanner
              feedback={modalFeedback}
              onDismiss={clearModalFeedback}
              className="mb-4"
            />

            {error ? (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs font-medium flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FontAwesomeIcon
                    icon={faExclamationTriangle}
                    className="text-rose-600 shrink-0 text-sm"
                  />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={fetchAll}
                  className="h-8 px-3 rounded-xl bg-white border border-rose-200/80 text-rose-700 text-xs font-semibold hover:bg-rose-100/70 transition-colors shrink-0"
                >
                  Retry
                </button>
              </div>
            ) : (
              <motion.div
                key={`${activeMode}-${activeTab}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15 }}
              >
                {activeMode === TENANT_MODES.DETAILS ? (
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
                    activeSubView={activeTab}
                    initialSubView={activeTab}
                    onSubViewChange={setActiveTab}
                    onParentRefresh={fetchAll}
                    onTenantMutated={handleTenantMutated}
                    notify={notify}
                  />
                )}
              </motion.div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default TenantDetailModal;