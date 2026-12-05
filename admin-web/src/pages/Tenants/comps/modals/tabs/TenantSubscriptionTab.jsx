// admin-web/src/pages/Tenants/comps/modals/tabs/TenantSubscriptionTab.jsx (do not remove this comment)
import React, { useState, useEffect, useCallback } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faSyncAlt,
  faSlidersH,
  faPuzzlePiece,
  faReceipt,
  faCalendarCheck,
  faExclamationTriangle,
} from '@fortawesome/free-solid-svg-icons';
import { useTabFeedback, TabFeedbackBanner } from './useTabFeedback';
import { getSubscriptionByTenantId } from '../../../../../api/subscriptions';
import { getTenantById } from '../../../../../api/tenants';
import SubPlanLifecycleView from './subscription/SubPlanLifecycleView';
import SubLifecycleActionsPanel from './subscription/SubLifecycleActionsPanel';
import SubLimitsOverridesView from './subscription/SubLimitsOverridesView';
import SubAddOnsView from './subscription/SubAddOnsView';
import SubBillingHistoryView from './subscription/SubBillingHistoryView';

const SUB_TABS = [
  { id: 'lifecycle', label: 'Plan & Lifecycle', icon: faCalendarCheck },
  { id: 'limits', label: 'Limits & Overrides', icon: faSlidersH },
  { id: 'addons', label: 'Add-Ons', icon: faPuzzlePiece },
  { id: 'history', label: 'Billing History', icon: faReceipt },
];

const TenantSubscriptionTab = ({
  tenant,
  onTenantUpdated,
  notify,
  initialSubTab = 'lifecycle',
  initialAction = null,
}) => {
  const { push, banner, dismiss } = useTabFeedback(notify);

  const [activeSubTab, setActiveSubTab] = useState(initialSubTab);
  const [activeActionWorkspace, setActiveActionWorkspace] = useState(initialAction);

  const [loading, setLoading] = useState(false);
  const [subscriptionData, setSubscriptionData] = useState(null);
  const [fetchError, setFetchError] = useState(null);

  const tenantId = tenant?.id;

  // Sync state if props change while modal is open
  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    setActiveActionWorkspace(initialAction);
  }, [initialAction]);

  const loadSubscriptionData = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setFetchError(null);

    try {
      const res = await getSubscriptionByTenantId(tenantId);
      if (res?.success && res.data) {
        setSubscriptionData(res.data);
      } else {
        setFetchError(res?.message || 'Failed to load subscription details.');
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to load subscription details.';
      setFetchError(msg);
      push('error', msg);
    } finally {
      setLoading(false);
    }
  }, [tenantId, push]);

  useEffect(() => {
    loadSubscriptionData();
  }, [loadSubscriptionData]);

  // Sync back to parent tenant if a lifecycle change completes
  const handleLifecycleActionSuccess = async (message) => {
    push('success', message || 'Subscription updated successfully.');
    setActiveActionWorkspace(null);
    await loadSubscriptionData();

    if (typeof onTenantUpdated === 'function' && tenantId) {
      try {
        const fresh = await getTenantById(tenantId);
        if (fresh?.success && fresh.data) {
          onTenantUpdated(fresh.data);
        }
      } catch {
        // non-fatal
      }
    }
  };

  // Safe fallback data while loading
  const sub = subscriptionData?.subscription || tenant?.subscription || {};
  const autopay =
    subscriptionData?.subscription?.autopay ||
    sub?.autopay ||
    subscriptionData?.tenant?.autopay ||
    tenant?.autopay ||
    {};
  const addOns = subscriptionData?.addOns || [];
  const availableAddOnsForPlan = subscriptionData?.availableAddOnsForPlan || [];
  const entitlements = subscriptionData?.entitlements || {};
  const usage = subscriptionData?.usage || {};
  const recentPayments = subscriptionData?.recentPayments || [];
  const recentInvoices = subscriptionData?.recentInvoices || [];
  const effectiveGraceDays =
    subscriptionData?.effectiveGraceDays ?? sub?.graceDaysOverride ?? 14;

  return (
    <div className="space-y-4">
      <TabFeedbackBanner banner={banner} onDismiss={dismiss} />

      {/* Sub-Tab Navigation Header Strip */}
      <div className="flex items-center justify-between flex-wrap gap-3 pb-1 border-b border-slate-200/80">
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {SUB_TABS.map((tab) => {
            const isActive = activeSubTab === tab.id;
            let badgeCount = null;
            if (tab.id === 'addons') badgeCount = addOns.length;
            if (tab.id === 'history') badgeCount = recentInvoices.length;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveSubTab(tab.id);
                  setActiveActionWorkspace(null);
                }}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <FontAwesomeIcon icon={tab.icon} className="text-xs" />
                <span>{tab.label}</span>
                {badgeCount !== null && badgeCount > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      isActive
                        ? 'bg-[#125FE2]/10 text-[#125FE2]'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={loadSubscriptionData}
          disabled={loading}
          className="btn-secondary h-8 px-3 text-xs gap-1.5 rounded-xl ml-auto"
          title="Refresh subscription data"
        >
          <FontAwesomeIcon
            icon={faSyncAlt}
            className={`text-xs ${loading ? 'animate-spin' : ''}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* Error Notice */}
      {fetchError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FontAwesomeIcon icon={faExclamationTriangle} className="shrink-0" />
            <span>{fetchError}</span>
          </div>
          <button
            type="button"
            onClick={loadSubscriptionData}
            className="text-rose-800 font-bold hover:underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary Content View or Inline Slide-Over Workspace */}
      {activeActionWorkspace ? (
        <SubLifecycleActionsPanel
          tenantId={tenantId}
          tenantName={tenant?.tenantName || tenant?.email}
          currentSubscription={sub}
          effectiveGraceDays={effectiveGraceDays}
          initialActionKey={activeActionWorkspace}
          onClose={() => setActiveActionWorkspace(null)}
          onSuccess={handleLifecycleActionSuccess}
          notify={push}
        />
      ) : (
        <>
          {activeSubTab === 'lifecycle' && (
            <SubPlanLifecycleView
              tenant={tenant}
              subscription={sub}
              autopay={autopay}
              usage={usage}
              entitlements={entitlements}
              effectiveGraceDays={effectiveGraceDays}
              onTriggerAction={(actionKey) => setActiveActionWorkspace(actionKey)}
            />
          )}

          {activeSubTab === 'limits' && (
            <SubLimitsOverridesView
              tenantId={tenantId}
              subscription={sub}
              entitlements={entitlements}
              usage={usage}
              onUpdated={handleLifecycleActionSuccess}
              notify={push}
            />
          )}

          {activeSubTab === 'addons' && (
            <SubAddOnsView
              tenantId={tenantId}
              addOns={addOns}
              availableAddOns={availableAddOnsForPlan}
              subscription={sub}
              entitlements={entitlements}
              usage={usage}
              onUpdated={handleLifecycleActionSuccess}
              notify={push}
            />
          )}

          {activeSubTab === 'history' && (
            <SubBillingHistoryView
              recentPayments={recentPayments}
              recentInvoices={recentInvoices}
            />
          )}
        </>
      )}
    </div>
  );
};

export default TenantSubscriptionTab;
