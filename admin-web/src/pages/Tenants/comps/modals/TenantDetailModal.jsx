// admin-web/src/pages/Tenants/comps/modals/TenantDetailModal.jsx (do not remove this comment)
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTimes,
  faCopy,
  faCheck,
  faPen,
  faSave,
  faSyncAlt,
  faCheckCircle,
  faIdCard,
  faCreditCard,
  faThLarge,
  faUsers,
  faShieldAlt,
  faPlug,
  faKey,
  faHistory,
} from '@fortawesome/free-solid-svg-icons';
import {
  AccountStatusBadge,
  SubscriptionStatusBadge,
  OnboardingStatusBadge,
} from '../TenantBadges';
import {
  formatDate,
  getTenantInitials,
  TENANT_MODES,
  TENANT_PROFILE_FIELDS_CONFIG,
  getTenantProfileValue,
} from '../../tenant.constants';
import { useTabFeedback, TabFeedbackBanner } from './tabs/useTabFeedback';
import { updateTenant, getTenantById } from '../../../../api/tenants';

import TenantOverviewTab from './tabs/TenantOverviewTab';
import TenantSubscriptionTab from './tabs/TenantSubscriptionTab';
import TenantTeamTab from './tabs/TenantTeamTab';
import TenantSessionsTab from './tabs/TenantSessionsTab';
import TenantIntegrationsTab from './tabs/TenantIntegrationsTab';
import TenantCredentialsTab from './tabs/TenantCredentialsTab';
import TenantActivityTab from './tabs/TenantActivityTab';

const DETAIL_TABS = [
  { key: 'overview', label: 'Overview', icon: faThLarge },
  { key: 'team', label: 'Team & Agents', icon: faUsers },
  { key: 'sessions', label: 'Sessions & Security', icon: faShieldAlt },
  { key: 'integrations', label: 'Integrations', icon: faPlug },
  { key: 'credentials', label: 'Credentials', icon: faKey },
  { key: 'activity', label: 'Activity', icon: faHistory },
];

const ALLOWED_PROFILE_KEYS = [
  'tenantName',
  'firstName',
  'lastName',
  'phone',
  'address',
  'websiteUrl',
  'industry',
  'companySize',
  'country',
  'useCase',
  'timezone',
];

const TenantDetailModal = ({
  isOpen,
  onClose,
  tenant,
  loading = false,
  onTenantUpdated,
  onTenantDeleted,
  onForceLogout,
  onRevealTempPassword,
  onRegenerateTempPassword,
  onToggleAgentStatus,
  notify,
}) => {
  const { push, banner, dismiss } = useTabFeedback(notify);

  // Primary Modal Mode: Mode 1 (details) | Mode 2 (billing)
  const [mode, setMode] = useState(TENANT_MODES.DETAILS);
  const [activeDetailTab, setActiveDetailTab] = useState('overview');
  const [initialBillingTab, setInitialBillingTab] = useState('lifecycle');
  const [initialBillingAction, setInitialBillingAction] = useState(null);

  // Inline Profile Editing State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);

  const [copiedId, setCopiedId] = useState(false);
  const scrollBodyRef = useRef(null);

  // Reset tab and draft on modal open or tenant change
  useEffect(() => {
    if (isOpen) {
      setMode(TENANT_MODES.DETAILS);
      setActiveDetailTab('overview');
      setInitialBillingTab('lifecycle');
      setInitialBillingAction(null);
      setIsEditingProfile(false);
      setProfileDraft({});
    }
  }, [isOpen, tenant?.id]);

  // Scroll to top whenever tab or mode changes
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [mode, activeDetailTab]);

  // Close on Escape key (unless actively editing profile)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isEditingProfile) {
          setIsEditingProfile(false);
        } else {
          onClose?.();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isEditingProfile, onClose]);

  const handleCopyId = async () => {
    if (!tenant?.id) return;
    try {
      await navigator.clipboard.writeText(tenant.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
      push('success', 'Organization ID copied to clipboard.');
    } catch {
      push('error', 'Failed to copy ID.');
    }
  };

  // Start Inline Profile Editing with pre-filled fields
  const handleStartEdit = () => {
    const draft = {};
    TENANT_PROFILE_FIELDS_CONFIG.forEach((field) => {
      draft[field.key] = getTenantProfileValue(tenant, field.key) ?? '';
    });
    setProfileDraft(draft);
    setMode(TENANT_MODES.DETAILS);
    setActiveDetailTab('overview');
    setIsEditingProfile(true);
  };

  const handleCancelEdit = () => {
    setIsEditingProfile(false);
    setProfileDraft({});
  };

  const handleProfileFieldChange = (key, value) => {
    setProfileDraft((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSaveProfile = async () => {
    if (!tenant?.id) return;

    const rawTenantName = profileDraft.tenantName?.trim();
    if (!rawTenantName || rawTenantName.length < 2) {
      push('error', 'Organization name is required (at least 2 characters).');
      return;
    }

    setSavingProfile(true);
    try {
      const payload = {};
      ALLOWED_PROFILE_KEYS.forEach((key) => {
        if (profileDraft[key] !== undefined) {
          const val = profileDraft[key];
          if (typeof val === 'string') {
            const trimmed = val.trim();
            payload[key] = trimmed === '' ? (key === 'tenantName' ? '' : null) : trimmed;
          } else {
            payload[key] = val ?? null;
          }
        }
      });

      payload.tenantName = rawTenantName;

      const res = await updateTenant(tenant.id, payload);
      if (res?.success && res.data) {
        setIsEditingProfile(false);
        setProfileDraft({});
        push('success', 'Organization profile updated successfully.');
        
        // Refresh full tenant detail to ensure all sub-tabs are up to date
        try {
          const fresh = await getTenantById(tenant.id);
          if (fresh?.success && fresh.data) {
            onTenantUpdated?.(fresh.data);
          } else {
            onTenantUpdated?.(res.data);
          }
        } catch {
          onTenantUpdated?.(res.data);
        }
      } else {
        push('error', res?.message || 'Failed to update organization profile.');
      }
    } catch (err) {
      push(
        'error',
        err?.response?.data?.message ||
          err?.message ||
          'Failed to update organization profile.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  // Switch to Mode 2 from Overview "Manage Subscription" or "Assign Plan" jump button
  const handleOpenSubscription = (targetSubTab = 'lifecycle', targetAction = null) => {
    setIsEditingProfile(false);
    setInitialBillingTab(targetSubTab);
    setInitialBillingAction(targetAction);
    setMode(TENANT_MODES.BILLING);
  };

  const accountStatus = (tenant?.account?.status || 'ACTIVE').toUpperCase();
  const isDeleted = accountStatus === 'DELETED';
  const agentCount =
    tenant?.counts?.totalAgents ??
    tenant?.counts?.agents ??
    tenant?.agents?.length ??
    0;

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

          {/* Wide Command Center Shell */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] w-full max-w-6xl h-[88vh] min-h-[560px] shrink-0 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Command Bar */}
            <div className="px-6 pt-5 pb-3.5 bg-white border-b border-slate-200/80 flex items-center justify-between gap-4 shrink-0 flex-wrap">
              {/* Tenant Initials Badge & Typographic Hierarchy (NO Avatar / Logo) */}
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20 font-bold text-sm flex items-center justify-center shrink-0 tracking-wider">
                  {getTenantInitials(tenant)}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900 tracking-tight truncate">
                      {tenant.tenantName || tenant.name || tenant.companyName || 'Unnamed Organization'}
                    </h2>

                    {tenant.isEmailVerified && (
                      <FontAwesomeIcon
                        icon={faCheckCircle}
                        className="text-[#125FE2] text-xs shrink-0"
                        title="Verified Email"
                      />
                    )}

                    {tenant.username && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200/70 font-mono">
                        @{tenant.username}
                      </span>
                    )}

                    <AccountStatusBadge status={accountStatus} />
                    <SubscriptionStatusBadge
                      state={tenant.subscription?.state}
                      inGrace={tenant.subscription?.inGrace}
                    />
                    {tenant.onboarding?.status &&
                      tenant.onboarding.status !== 'COMPLETED' && (
                        <OnboardingStatusBadge
                          status={tenant.onboarding.status}
                        />
                      )}
                  </div>

                  {/* Metadata Row */}
                  <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400 tnum">
                    <button
                      type="button"
                      onClick={handleCopyId}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-50 hover:bg-[#125FE2]/[0.07] border border-slate-200/80 hover:border-[#125FE2]/25 font-mono text-[11px] text-slate-500 hover:text-[#125FE2] transition-colors"
                      title="Copy Organization ID"
                    >
                      <span>ID: {tenant.id}</span>
                      <FontAwesomeIcon
                        icon={copiedId ? faCheck : faCopy}
                        className={
                          copiedId ? 'text-emerald-600 text-[10px]' : 'text-[10px]'
                        }
                      />
                    </button>
                    <span className="text-slate-300">•</span>
                    <span className="text-slate-500 font-medium">
                      {tenant.email || '—'}
                    </span>
                    <span className="text-slate-300">•</span>
                    <span>Created {formatDate(tenant.createdAt)}</span>
                  </div>
                </div>
              </div>

              {/* Mode Toggle & Header Action Controls */}
              <div className="flex items-center gap-2.5 ml-auto">
                {/* Mode Pill Switcher */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                  <button
                    type="button"
                    onClick={() => {
                      setMode(TENANT_MODES.DETAILS);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap ${
                      mode === TENANT_MODES.DETAILS
                        ? 'bg-white text-[#125FE2] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FontAwesomeIcon icon={faIdCard} className="text-xs" />
                    <span>Tenant Details</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMode(TENANT_MODES.BILLING);
                      setInitialBillingTab('lifecycle');
                      setInitialBillingAction(null);
                      if (isEditingProfile) setIsEditingProfile(false);
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap ${
                      mode === TENANT_MODES.BILLING
                        ? 'bg-white text-[#125FE2] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FontAwesomeIcon icon={faCreditCard} className="text-xs" />
                    <span>Subscription &amp; Billing</span>
                  </button>
                </div>

                {/* Inline Edit Profile Toggle Bar */}
                {mode === TENANT_MODES.DETAILS && !isDeleted && (
                  <>
                    {!isEditingProfile ? (
                      <button
                        type="button"
                        onClick={handleStartEdit}
                        className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                      >
                        <FontAwesomeIcon
                          icon={faPen}
                          className="text-[11px] text-slate-500"
                        />
                        <span>Edit Profile</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCancelEdit}
                          disabled={savingProfile}
                          className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveProfile}
                          disabled={savingProfile}
                          className="h-8 px-3.5 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
                        >
                          <FontAwesomeIcon
                            icon={savingProfile ? faSyncAlt : faSave}
                            className={`text-[11px] ${
                              savingProfile ? 'animate-spin' : ''
                            }`}
                          />
                          <span>
                            {savingProfile ? 'Saving...' : 'Save Profile'}
                          </span>
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* Modal Close Button */}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors shrink-0 ml-1"
                  title="Close modal (Esc)"
                >
                  <FontAwesomeIcon icon={faTimes} className="text-sm" />
                </button>
              </div>
            </div>

            {/* Recessed Sub-Tab Bar (Mode 1 Only) */}
            {mode === TENANT_MODES.DETAILS && (
              <div className="px-6 py-2.5 bg-[#F8FAFC] border-b border-slate-200/80 shrink-0">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200/70 overflow-x-auto shadow-2xs">
                  {DETAIL_TABS.map((tab) => {
                    const isActive = activeDetailTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveDetailTab(tab.key)}
                        className={`py-1.5 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-all ${
                          isActive
                            ? 'bg-[#125FE2] text-white shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                        }`}
                      >
                        <FontAwesomeIcon icon={tab.icon} className="text-xs" />
                        <span>{tab.label}</span>

                        {tab.key === 'team' && agentCount > 0 && (
                          <span
                            className={`px-1.5 py-0.2 rounded-md text-[10.5px] font-bold tnum ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-100 text-slate-600'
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
            )}

            {/* Scrollable Tab Body (Zero Modal Footer) */}
            <div
              ref={scrollBodyRef}
              className="flex-1 min-h-0 overflow-y-scroll [scrollbar-gutter:stable] p-5 sm:p-6 bg-[#F8FAFC]"
            >
              <TabFeedbackBanner banner={banner} onDismiss={dismiss} />

              {loading && !tenant.counts ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-24 bg-white rounded-2xl border border-slate-200/60" />
                  <div className="h-48 bg-white rounded-2xl border border-slate-200/60" />
                </div>
              ) : (
                <div className="min-h-full">
                  {/* Mode 1: Tenant Details Sub-Tabs */}
                  {mode === TENANT_MODES.DETAILS && (
                    <>
                      {activeDetailTab === 'overview' && (
                        <TenantOverviewTab
                          tenant={tenant}
                          isEditingProfile={isEditingProfile}
                          profileDraft={profileDraft}
                          onProfileFieldChange={handleProfileFieldChange}
                          profileSaving={savingProfile}
                          onTenantUpdated={onTenantUpdated}
                          onTenantDeleted={onTenantDeleted}
                          onOpenSubscription={handleOpenSubscription}
                          notify={push}
                        />
                      )}

                      {activeDetailTab === 'team' && (
                        <TenantTeamTab
                          tenant={tenant}
                          onToggleAgentStatus={onToggleAgentStatus}
                          onForceLogoutAgent={onForceLogout}
                          onTenantUpdated={onTenantUpdated}
                          notify={push}
                        />
                      )}

                      {activeDetailTab === 'sessions' && (
                        <TenantSessionsTab
                          tenant={tenant}
                          onForceLogout={onForceLogout}
                          notify={push}
                        />
                      )}

                      {activeDetailTab === 'integrations' && (
                        <TenantIntegrationsTab tenant={tenant} />
                      )}

                      {activeDetailTab === 'credentials' && (
                        <TenantCredentialsTab
                          tenant={tenant}
                          onRevealTempPassword={onRevealTempPassword}
                          onRegenerateTempPassword={onRegenerateTempPassword}
                          onTenantUpdated={onTenantUpdated}
                          notify={push}
                        />
                      )}

                      {activeDetailTab === 'activity' && (
                        <TenantActivityTab
                          tenant={tenant}
                          notify={push}
                        />
                      )}
                    </>
                  )}

                  {/* Mode 2: Subscription & Billing Orchestrator */}
                  {mode === TENANT_MODES.BILLING && (
                    <TenantSubscriptionTab
                      tenant={tenant}
                      onTenantUpdated={onTenantUpdated}
                      notify={push}
                      initialSubTab={initialBillingTab}
                      initialAction={initialBillingAction}
                    />
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default TenantDetailModal;
