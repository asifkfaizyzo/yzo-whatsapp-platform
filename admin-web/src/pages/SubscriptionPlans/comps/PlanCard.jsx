// admin-web/src/pages/SubscriptionPlans/comps/PlanCard.jsx (do not remove this comment)
import React, { useState, useMemo } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCheck,
  faWandMagicSparkles,
  faTag,
  faUsers,
  faGlobe,
  faLink,
  faLock,
  faInfinity,
  faBan,
  faShareNodes,
  faLayerGroup,
  faSliders,
  faCalendarDays,
  faPenToSquare,
  faBoxesStacked,
  faRotate,
  faBolt,
} from '@fortawesome/free-solid-svg-icons';
import { PlanActionsMenu } from './PlanActionsMenu';
import {
  formatRupees,
  formatIstDateTime,
  UNLIMITED_VALUE,
  ADDON_ENTITLEMENT_CATALOG,
} from '../plans.constants';

const VISIBILITY_META = {
  PUBLIC: {
    label: 'Public',
    icon: faGlobe,
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200/80',
  },
  HIDDEN: {
    label: 'Hidden',
    icon: faLink,
    color: 'text-amber-700 bg-amber-50 border-amber-200/80',
  },
  ADMIN_ONLY: {
    label: 'Admin Only',
    icon: faLock,
    color: 'text-violet-700 bg-violet-50 border-violet-200/80',
  },
};

const humanizeKey = (key = '') =>
  key
    .replace(/^(max|enable|allowed)/, '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .trim();

const formatQuotaNumber = (val, suffix = '') => {
  if (val === UNLIMITED_VALUE || val === -1) return 'Unlimited';
  if (val === undefined || val === null) return '0';
  const num = Number(val);
  if (isNaN(num)) return String(val);
  return `${num.toLocaleString('en-IN')}${suffix ? ` ${suffix}` : ''}`;
};

export const PlanCard = ({
  plan,
  onEdit,
  onToggleStatus,
  onArchive,
  onDelete,
  onClone,
}) => {
  const [activeTab, setActiveTab] = useState('QUOTAS'); // 'QUOTAS' | 'ADDONS' | 'FEATURES' | 'ALL'

  const isCustom = plan.planType === 'CUSTOM';
  const isPromo = Boolean(plan.isPromo);
  const isActive = plan.status === 'ACTIVE';
  const isInactive = plan.status === 'INACTIVE';
  const isArchived = plan.status === 'ARCHIVED';
  const isEditLocked = Boolean(plan.locks?.editLocked);

  const resolved = useMemo(
    () => plan.resolvedEntitlements || plan.entitlements || {},
    [plan.resolvedEntitlements, plan.entitlements]
  );

  const allowedAddOns = useMemo(
    () => (Array.isArray(plan.allowedAddOns) ? plan.allowedAddOns : []),
    [plan.allowedAddOns]
  );

  // CUSTOM plans are always hidden from the catalog
  const visMeta = isCustom
    ? VISIBILITY_META.ADMIN_ONLY
    : VISIBILITY_META[plan.visibility] || VISIBILITY_META.PUBLIC;

  // Promo discount percentage
  const discountPercent = useMemo(() => {
    const orig = Number(plan.originalPrice);
    const curr = Number(plan.monthlyPrice);
    if (orig > 0 && curr >= 0 && orig > curr) {
      return Math.round(((orig - curr) / orig) * 100);
    }
    return null;
  }, [plan.originalPrice, plan.monthlyPrice]);

  // Core 6 Quotas for the primary grid
  const primaryQuotas = useMemo(() => {
    return [
      {
        key: 'maxAgents',
        label: 'Agent Seats',
        val: resolved.maxAgents ?? 0,
      },
      {
        key: 'maxContacts',
        label: 'Contacts',
        val: resolved.maxContacts ?? 0,
      },
      {
        key: 'maxAutomations',
        label: 'Automation Flows',
        val: resolved.maxAutomations ?? 0,
      },
      {
        key: 'maxBroadcasts',
        label: 'Broadcasts / Mo',
        val: resolved.maxBroadcasts ?? 0,
      },
      {
        key: 'maxAiCredits',
        label: 'AI Credits / Mo',
        val:
          resolved.maxAiCredits ??
          resolved.aiCredits ??
          resolved.maxChatbots ??
          0,
      },
      {
        key: 'maxStorageMB',
        label:
          resolved.maxStorageMB !== undefined
            ? 'Storage Limit'
            : 'Queue Throughput',
        val:
          resolved.maxStorageMB !== undefined
            ? resolved.maxStorageMB
            : resolved.messagingSpeed ?? 0,
        suffix:
          resolved.maxStorageMB !== undefined
            ? 'MB'
            : resolved.messagingSpeed !== undefined
            ? 'msg/s'
            : '',
      },
    ];
  }, [resolved]);

  // Extract Channels, Integrations, and Enabled Booleans
  const { channels, integrations, enabledFlags, allEntries } = useMemo(() => {
    const ch = Array.isArray(resolved.allowedChannels)
      ? resolved.allowedChannels
      : [];
    const intg = Array.isArray(resolved.allowedIntegrations)
      ? resolved.allowedIntegrations
      : [];
    const flags = [];
    const entries = [];

    Object.entries(resolved).forEach(([key, value]) => {
      entries.push({ key, value });
      if (typeof value === 'boolean' && value === true) {
        flags.push({
          key,
          label: humanizeKey(key),
        });
      }
    });

    return {
      channels: ch,
      integrations: intg,
      enabledFlags: flags,
      allEntries: entries,
    };
  }, [resolved]);

  return (
    <div
      className={`group bg-white rounded-xl border transition-all duration-150 flex flex-col justify-between relative overflow-hidden ${
        isArchived
          ? 'border-slate-200/80 bg-slate-50/60 opacity-80'
          : isInactive
          ? 'border-amber-200/90 bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.04)]'
          : isCustom
          ? 'border-violet-200/90 shadow-[0_2px_12px_-4px_rgba(124,58,237,0.08)] hover:border-violet-300'
          : 'border-slate-200/85 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)] hover:border-[#125FE2]/40 hover:shadow-[0_8px_24px_-6px_rgba(15,23,42,0.1)]'
      }`}
    >
      {/* Top Accent Bar by Plan State */}
      <div
        className={`h-1 w-full ${
          isArchived
            ? 'bg-slate-300'
            : isInactive
            ? 'bg-amber-400'
            : isCustom
            ? 'bg-violet-500'
            : isPromo
            ? 'bg-fuchsia-500'
            : 'bg-[#125FE2]'
        }`}
      />

      {/* 1. Card Header */}
      <div className="p-5 pb-3.5">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Lifecycle Status Pill */}
            {(() => {
              const hasSubscribers = Boolean(
                (plan.activeSubscribers && plan.activeSubscribers > 0) ||
                  plan.locks?.editLocked ||
                  (plan.locks?.liveSubscriptions && plan.locks.liveSubscriptions > 0) ||
                  plan.hasHistory
              );

              return (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-bold rounded-full border ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : isInactive && hasSubscribers
                      ? 'bg-amber-50 text-amber-700 border-amber-200/80'
                      : isInactive
                      ? 'bg-slate-100 text-slate-700 border-slate-200/80'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isActive
                        ? 'bg-emerald-500'
                        : isInactive && hasSubscribers
                        ? 'bg-amber-500'
                        : isInactive
                        ? 'bg-slate-400'
                        : 'bg-slate-400'
                    }`}
                  />
                  {plan.statusLabel ||
                    (isActive
                      ? 'Active'
                      : isInactive
                      ? hasSubscribers
                        ? 'Deprecated'
                        : 'Inactive'
                      : 'Archived')}
                </span>
              );
            })()}

            {/* Plan Type Pill */}
            {isCustom && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full bg-violet-50 text-violet-700 border border-violet-200/80">
                <FontAwesomeIcon icon={faWandMagicSparkles} className="w-2.5 h-2.5" /> Custom
              </span>
            )}

            {isPromo && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200/80">
                <FontAwesomeIcon icon={faWandMagicSparkles} className="w-2.5 h-2.5" /> Promo
              </span>
            )}

            {/* Marketing Ribbon Badge */}
            {plan.badgeText && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20">
                <FontAwesomeIcon icon={faTag} className="w-2.5 h-2.5" /> {plan.badgeText}
              </span>
            )}

            {/* Edit Locked Shield */}
            {isEditLocked && (
              <span
                title="Prices and quotas are locked because this plan has active subscribers or payment mandates"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-600 border border-slate-200/80"
              >
                <FontAwesomeIcon icon={faLock} className="w-2.5 h-2.5 text-slate-500" /> Locked
              </span>
            )}
          </div>

          <PlanActionsMenu
            plan={plan}
            onEdit={onEdit}
            onToggleStatus={onToggleStatus}
            onArchive={onArchive}
            onDelete={onDelete}
            onClone={onClone}
          />
        </div>

        {/* Title & Slug Row */}
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 tracking-tight truncate">
            {plan.name}
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            {plan.slug && (
              <code className="text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 border border-slate-200/70 px-1.5 py-0.5 rounded">
                {plan.slug}
              </code>
            )}
            <span
              title="Catalog Sort Order"
              className="text-[10px] font-bold text-slate-400 tabular-nums"
            >
              #{plan.sortOrder ?? 0}
            </span>
          </div>
        </div>

        {/* Description */}
        {plan.description ? (
          <p className="text-xs text-slate-500 mt-1 line-clamp-1">
            {plan.description}
          </p>
        ) : (
          <p className="text-xs text-slate-400 italic mt-1">
            No description provided
          </p>
        )}

        {/* Offer Validity Banner */}
        {(plan.offerValidUntil || plan.isOfferExpired) && (
          <div
            className={`mt-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border ${
              plan.isOfferExpired
                ? 'bg-rose-50/80 text-rose-700 border-rose-200/80'
                : 'bg-amber-50/80 text-amber-800 border-amber-200/80'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <FontAwesomeIcon icon={faCalendarDays} className="w-3.5 h-3.5 shrink-0" />
              <span>
                {plan.isOfferExpired ? 'Offer Expired:' : 'Valid Until:'}{' '}
                <strong>{formatIstDateTime(plan.offerValidUntil)}</strong>
              </span>
            </div>
            {plan.isOfferExpired && (
              <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                Expired
              </span>
            )}
          </div>
        )}
      </div>

      {/* 2. Recessed Pricing & Billing Cycles Matrix */}
      <div className="mx-5 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/85">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-baseline gap-1.5">
            {plan.originalPrice != null &&
              Number(plan.originalPrice) > Number(plan.monthlyPrice) && (
                <span className="text-xs font-semibold text-slate-400 line-through tabular-nums">
                  {formatRupees(plan.originalPrice)}
                </span>
              )}
            <span className="text-xl font-extrabold text-slate-900 tracking-tight tabular-nums">
              {Number(plan.monthlyPrice) === 0
                ? 'Free (₹0)'
                : formatRupees(plan.monthlyPrice)}
            </span>
            <span className="text-xs font-medium text-slate-500">/ mo</span>

            {discountPercent && (
              <span className="ml-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-md tabular-nums">
                {discountPercent}% OFF
              </span>
            )}
          </div>

          {plan.hasTrial ? (
            <span className="text-[11px] font-bold text-[#125FE2] bg-[#125FE2]/10 border border-[#125FE2]/20 px-2 py-0.5 rounded-md shrink-0">
              {plan.trialDays}d Free Trial
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-slate-400">
              No Trial
            </span>
          )}
        </div>

        {/* Quarterly & Annual Cycle Strip */}
        <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2 border-t border-slate-200/70 text-[11px]">
          <div className="flex items-center justify-between bg-white px-2.5 py-1 rounded-lg border border-slate-200/70">
            <span className="text-slate-500 font-medium">Quarterly</span>
            <strong className="font-bold text-slate-800 tabular-nums">
              {plan.quarterlyPrice != null
                ? formatRupees(plan.quarterlyPrice)
                : 'Not offered'}
            </strong>
          </div>
          <div className="flex items-center justify-between bg-white px-2.5 py-1 rounded-lg border border-slate-200/70">
            <span className="text-slate-500 font-medium">Annual</span>
            <strong className="font-bold text-slate-800 tabular-nums">
              {plan.annualPrice != null
                ? formatRupees(plan.annualPrice)
                : 'Not offered'}
            </strong>
          </div>
        </div>
      </div>

      {/* 3. Built-In 4-Tab Capability Inspector */}
      <div className="p-5 pt-3.5 flex-1 flex flex-col">
        {/* Recessed Tab Bar */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F7FB] border border-slate-200/80 w-full">
            <button
              type="button"
              onClick={() => setActiveTab('QUOTAS')}
              className={`flex-1 py-1 px-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                activeTab === 'QUOTAS'
                  ? 'bg-white text-[#125FE2] shadow-2xs border border-slate-200/60'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Quotas
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ADDONS')}
              className={`flex-1 py-1 px-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
                activeTab === 'ADDONS'
                  ? 'bg-white text-[#125FE2] shadow-2xs border border-slate-200/60'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Add-Ons</span>
              <span
                className={`text-[10px] px-1 rounded tabular-nums ${
                  activeTab === 'ADDONS'
                    ? 'bg-[#EBF2FE] text-[#125FE2] font-extrabold'
                    : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {allowedAddOns.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('FEATURES')}
              className={`flex-1 py-1 px-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
                activeTab === 'FEATURES'
                  ? 'bg-white text-[#125FE2] shadow-2xs border border-slate-200/60'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>Channels & Apps</span>
              <span className="text-[10px] px-1 rounded bg-slate-100 text-slate-600 tabular-nums">
                {channels.length + integrations.length + enabledFlags.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ALL')}
              className={`flex-1 py-1 px-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
                activeTab === 'ALL'
                  ? 'bg-white text-[#125FE2] shadow-2xs border border-slate-200/60'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>All Rules</span>
              <span className="text-[10px] px-1 rounded bg-slate-100 text-slate-600 tabular-nums">
                {allEntries.length}
              </span>
            </button>
          </div>
        </div>

        {/* Locked-Height Tab Viewport so Cards Never Jump */}
        <div className="h-[210px] flex flex-col justify-between overflow-hidden">
          {/* TAB 1: CORE QUOTAS */}
          {activeTab === 'QUOTAS' && (
            <div className="flex flex-col justify-between h-full">
              <div className="grid grid-cols-2 gap-2">
                {primaryQuotas.map((q) => {
                  const isUnlim =
                    q.val === UNLIMITED_VALUE || Number(q.val) === -1;
                  const isZero = !isUnlim && Number(q.val) <= 0;

                  return (
                    <div
                      key={q.key}
                      className={`p-2 rounded-lg border flex flex-col justify-between ${
                        isZero
                          ? 'bg-slate-50/70 border-slate-200/60 text-slate-400'
                          : 'bg-[#F8FAFC] border-slate-200/80'
                      }`}
                    >
                      <span className="text-[10px] font-semibold text-slate-500 truncate">
                        {q.label}
                      </span>
                      <div className="flex items-center gap-1 mt-0.5">
                        {isUnlim ? (
                          <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#125FE2]">
                            <FontAwesomeIcon icon={faInfinity} className="w-3.5 h-3.5 shrink-0" />
                            Unlimited
                          </span>
                        ) : isZero ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400">
                            <FontAwesomeIcon icon={faBan} className="w-3 h-3 shrink-0" />
                            Blocked (0)
                          </span>
                        ) : (
                          <span className="text-xs font-extrabold text-slate-900 tabular-nums truncate">
                            {formatQuotaNumber(q.val, q.suffix)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Summary Strip */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <FontAwesomeIcon icon={faBoxesStacked} className="w-3.5 h-3.5 text-[#125FE2] shrink-0" />
                  <span className="text-slate-600 font-semibold truncate">
                    {allowedAddOns.length > 0
                      ? `${allowedAddOns.length} add-on pack(s) linked`
                      : 'No add-ons linked'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('ADDONS')}
                  className="text-[11px] font-bold text-[#125FE2] hover:underline shrink-0 cursor-pointer"
                >
                  View Add-Ons →
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: ALLOWED ADD-ONS */}
          {activeTab === 'ADDONS' && (
            <div className="h-full overflow-y-auto pr-1 space-y-1.5">
              {allowedAddOns.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mb-2">
                    <FontAwesomeIcon icon={faBoxesStacked} className="text-sm" />
                  </div>
                  <p className="text-xs font-bold text-slate-700">No Add-Ons Linked</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 max-w-xs leading-relaxed">
                    Tenants on this plan cannot discover or purchase add-on or top-up packs.
                  </p>
                </div>
              ) : (
                allowedAddOns.map((addon) => {
                  const isRecurring = addon.type === 'RECURRING';
                  const isTopUp = addon.type === 'ONE_TIME_TOPUP';
                  const meta = ADDON_ENTITLEMENT_CATALOG?.find(
                    (m) => m.key === addon.entitlementKey
                  );
                  const label = meta?.label || humanizeKey(addon.entitlementKey);
                  const isBool = typeof addon.entitlementValue === 'boolean';

                  return (
                    <div
                      key={addon.id || addon.key}
                      className={`p-2 rounded-lg border flex items-center justify-between gap-2.5 transition-all ${
                        addon.isActive
                          ? 'bg-[#F8FAFC] border-slate-200/80 hover:border-[#125FE2]/30'
                          : 'bg-slate-50/70 border-slate-200/60 opacity-75'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isTopUp
                              ? 'bg-amber-100/70 text-amber-700'
                              : 'bg-[#EBF2FE] text-[#125FE2]'
                          }`}
                        >
                          <FontAwesomeIcon icon={isTopUp ? faBolt : faRotate} className="text-xs" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="text-xs font-bold text-slate-900 truncate"
                              title={addon.name}
                            >
                              {addon.name}
                            </span>
                            {!addon.isActive && (
                              <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold shrink-0">
                                Inactive
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-medium">
                            <span className="font-mono text-slate-400">{addon.key}</span>
                            <span>•</span>
                            <span className="font-semibold text-slate-700">
                              {formatRupees(addon.price)}
                              {isRecurring
                                ? ` / ${
                                    addon.billingCycle === 'ANNUAL'
                                      ? 'yr'
                                      : addon.billingCycle === 'QUARTERLY'
                                      ? 'qtr'
                                      : 'mo'
                                  }`
                                : ' (one-off)'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#EBF2FE] text-[#125FE2] border border-[#BFDBFE]/70">
                          {isBool
                            ? `Unlocks ${label}`
                            : `+${Number(addon.entitlementValue).toLocaleString('en-IN')} ${
                                meta?.unit || label
                              }`}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: CHANNELS, INTEGRATIONS & BOOLEAN FLAGS */}
          {activeTab === 'FEATURES' && (
            <div className="h-full overflow-y-auto pr-1 space-y-2.5">
              {/* Channels */}
              <div>
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  <FontAwesomeIcon icon={faShareNodes} className="w-3 h-3" />
                  <span>Allowed Channels ({channels.length})</span>
                </div>
                {channels.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {channels.map((ch) => (
                      <span
                        key={ch}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20"
                      >
                        <FontAwesomeIcon icon={faCheck} className="w-2.5 h-2.5" />
                        {ch.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    No messaging channels whitelisted
                  </p>
                )}
              </div>

              {/* Integrations */}
              <div>
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  <FontAwesomeIcon icon={faLayerGroup} className="w-3 h-3" />
                  <span>Integrations ({integrations.length})</span>
                </div>
                {integrations.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {integrations.map((intg) => (
                      <span
                        key={intg}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200/80"
                      >
                        <FontAwesomeIcon icon={faCheck} className="w-2.5 h-2.5" />
                        {intg.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    No third-party integrations whitelisted
                  </p>
                )}
              </div>

              {/* Unlocked Feature Flags */}
              <div>
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  <FontAwesomeIcon icon={faSliders} className="w-3 h-3" />
                  <span>Unlocked Capabilities ({enabledFlags.length})</span>
                </div>
                {enabledFlags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {enabledFlags.map((flag) => (
                      <span
                        key={flag.key}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                      >
                        <FontAwesomeIcon icon={faCheck} className="w-2.5 h-2.5" />
                        {flag.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    No boolean feature flags unlocked
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: ALL CONFIGURED RULES AUDIT LIST */}
          {activeTab === 'ALL' && (
            <div className="h-full overflow-y-auto pr-1 divide-y divide-slate-100 border border-slate-200/70 rounded-lg bg-[#F8FAFC] px-2.5">
              {allEntries.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No resolved entitlements available
                </div>
              ) : (
                allEntries.map(({ key, value }) => {
                  const isUnlim = value === UNLIMITED_VALUE || value === -1;
                  const isBool = typeof value === 'boolean';
                  const isArr = Array.isArray(value);

                  return (
                    <div
                      key={key}
                      className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span
                        className="font-medium text-slate-600 truncate"
                        title={key}
                      >
                        {humanizeKey(key)}
                      </span>
                      <span className="font-bold shrink-0 tabular-nums">
                        {isUnlim ? (
                          <span className="text-[#125FE2] inline-flex items-center gap-0.5">
                            <FontAwesomeIcon icon={faInfinity} className="w-3 h-3" /> Unlimited
                          </span>
                        ) : isBool ? (
                          <span
                            className={
                              value ? 'text-emerald-600' : 'text-slate-400'
                            }
                          >
                            {value ? 'Unlocked' : 'Locked'}
                          </span>
                        ) : isArr ? (
                          <span className="text-slate-800">
                            {value.length > 0 ? `${value.length} allowed` : 'None'}
                          </span>
                        ) : Number(value) === 0 ? (
                          <span className="text-rose-500">Blocked (0)</span>
                        ) : (
                          <span className="text-slate-900">
                            {Number(value).toLocaleString('en-IN')}
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4. Card Footer Strip */}
      <div className="px-5 py-3 bg-[#F8FAFC] border-t border-slate-200/80 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 tabular-nums">
            <FontAwesomeIcon icon={faUsers} className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{plan.activeSubscribers || 0} active</span>
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${visMeta.color}`}
          >
            <FontAwesomeIcon icon={visMeta.icon} className="w-3 h-3" />
            <span>{visMeta.label}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => onEdit && onEdit(plan)}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#125FE2] hover:text-[#0e4ec0] transition-colors cursor-pointer shrink-0"
        >
          <FontAwesomeIcon icon={faPenToSquare} className="w-3 h-3" />
          <span>{isArchived ? 'View' : 'Configure'}</span>
        </button>
      </div>
    </div>
  );
};

export default PlanCard;