// admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx (do not remove this comment)
import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faUsers,
  faUserCheck,
  faBolt,
  faMessage,
  faHardDrive,
  faCode,
  faRobot,
  faPhone,
  faShareNodes,
  faLayerGroup,
  faSliders,
  faCheck,
  faLock,
  faUnlock,
  faInfinity,
  faBan,
  faWandMagicSparkles,
  faSearch,
  faTimes,
  faRotateLeft,
  faFolderOpen,
  faBoxesStacked,
  faInfoCircle,
} from '@fortawesome/free-solid-svg-icons';
import {
  UNLIMITED_VALUE,
  ENTITLEMENT_CATEGORIES,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
  formatRupees,
} from '../plans.constants';

const CATEGORY_ICONS = {
  TEAM: faUsers,
  AUDIENCE: faUserCheck,
  AUTOMATION: faBolt,
  MESSAGING: faMessage,
  STORAGE: faHardDrive,
  API: faCode,
  AI: faRobot,
  CALLING: faPhone,
  CHANNELS: faShareNodes,
  INTEGRATIONS: faLayerGroup,
  FEATURES: faSliders,
  ADDONS: faBoxesStacked,
};

const USAGE_META = {
  STATIC: {
    label: 'Static DB',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200/80',
    tooltip: 'Checked live against database row counts',
  },
  METERED: {
    label: 'Metered / Mo',
    badgeClass: 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/20',
    tooltip: 'Resets monthly per billing cycle with Credit Pool rollover',
  },
  CONFIG: {
    label: 'Throughput',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200/80',
    tooltip: 'Configures worker speed / system parameter',
  },
};

const formatPriceDisplay = (priceInPaise, cycle, type) => {
  const formatted =
    typeof formatRupees === 'function'
      ? formatRupees(priceInPaise)
      : `₹${(Number(priceInPaise || 0) / 100).toLocaleString('en-IN')}`;

  if (type === 'ONE_TIME' || cycle === 'ONE_OFF') {
    return `${formatted} one-time`;
  }
  if (cycle === 'MONTHLY') return `${formatted} / mo`;
  if (cycle === 'QUARTERLY') return `${formatted} / quarter`;
  if (cycle === 'ANNUAL') return `${formatted} / year`;
  return formatted;
};

export const EntitlementEditor = ({
  entitlements = {},
  onChange,
  allowedAddOnIds = [],
  onAllowedAddOnsChange,
  availableAddOns = [],
  registry,
  disabled = false,
}) => {
  const registryEntitlements = registry?.entitlements || [];
  const baseCategories =
    registry?.categories || Object.keys(ENTITLEMENT_CATEGORIES);
  const categoriesList = useMemo(() => {
    if (!baseCategories.includes('ADDONS')) {
      return [...baseCategories, 'ADDONS'];
    }
    return baseCategories;
  }, [baseCategories]);

  const [activeCategory, setActiveCategory] = useState(
    categoriesList[0] || 'TEAM'
  );
  const [searchQuery, setSearchQuery] = useState('');

  const isAddonsCategory = !searchQuery && activeCategory === 'ADDONS';

  const getEntitlementValue = (key, meta) => {
    if (entitlements[key] !== undefined && entitlements[key] !== null) {
      return entitlements[key];
    }
    return (
      meta?.default ??
      (meta?.type === 'BOOLEAN'
        ? false
        : meta?.type === 'STRING_ARRAY'
        ? []
        : 0)
    );
  };

  const isCapabilityEnabled = (item) => {
    const val = getEntitlementValue(item.key, item);
    if (item.type === 'BOOLEAN') return Boolean(val);
    if (item.type === 'STRING_ARRAY')
      return Array.isArray(val) && val.length > 0;
    if (item.type === 'INT') return val === UNLIMITED_VALUE || Number(val) > 0;
    return false;
  };

  const handleEntitlementChange = (key, value) => {
    if (disabled) return;
    onChange({
      ...entitlements,
      [key]: value,
    });
  };

  const handleResetCategoryDefaults = () => {
    if (disabled) return;
    const updated = { ...entitlements };
    currentCategoryEntitlements.forEach((item) => {
      updated[item.key] =
        item.default ??
        (item.type === 'BOOLEAN'
          ? false
          : item.type === 'STRING_ARRAY'
          ? []
          : 0);
    });
    onChange(updated);
  };

  const handleToggleAddOn = (addonId) => {
    const isSelected = allowedAddOnIds.includes(addonId);
    const next = isSelected
      ? allowedAddOnIds.filter((id) => id !== addonId)
      : [...allowedAddOnIds, addonId];
    onAllowedAddOnsChange?.(next);
  };

  const isSearching = searchQuery.trim().length > 0;

  const currentCategoryEntitlements = useMemo(() => {
    if (isSearching) {
      const q = searchQuery.trim().toLowerCase();
      return registryEntitlements.filter(
        (e) =>
          e.label?.toLowerCase().includes(q) ||
          e.key?.toLowerCase().includes(q) ||
          e.description?.toLowerCase().includes(q) ||
          e.category?.toLowerCase().includes(q)
      );
    }
    return registryEntitlements.filter((e) => e.category === activeCategory);
  }, [registryEntitlements, activeCategory, searchQuery, isSearching]);

  const activeCategoryIcon = CATEGORY_ICONS[activeCategory] || faSliders;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5">
      {/* Edit Locked Notice */}
      {disabled && (
        <div className="bg-amber-50/90 border border-amber-200/90 rounded-2xl p-4 flex items-center gap-3.5 text-xs text-amber-900 shadow-[0_1px_3px_rgba(15,23,42,0.03)] shrink-0">
          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faLock} className="text-sm" />
          </div>
          <div>
            <span className="font-bold">Entitlement Quotas Locked:</span>{' '}
            <span className="text-amber-800 text-[11px] leading-relaxed">
              Base quotas and feature flags cannot be modified while this plan
              has active subscribers or mandates. Allowed Add-Ons can still be
              linked or unlinked at any time.
            </span>
          </div>
        </div>
      )}

      {/* Split-Pane Directory + Expanded Capability Inspector */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden flex flex-col md:flex-row flex-1 min-h-0">
        {/* LEFT PANE: Vertical Category Directory Sidebar */}
        <div className="w-full md:w-56 lg:w-64 bg-[#F8FAFC] border-b md:border-b-0 md:border-r border-slate-200/80 flex flex-col shrink-0 min-h-0">
          {/* Quick Search Bar */}
          <div className="p-3 border-b border-slate-200/80">
            <div className="relative">
              <FontAwesomeIcon
                icon={faSearch}
                className="text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter capabilities..."
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200/90 rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
              />
              {isSearching && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <FontAwesomeIcon icon={faTimes} className="text-xs" />
                </button>
              )}
            </div>
          </div>

          {/* Directory Section Label */}
          <div className="px-3.5 pt-3 pb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Capability Folders
            </span>
            <span className="text-[10px] font-bold text-slate-400 tnum font-mono">
              {categoriesList.length}
            </span>
          </div>

          {/* Vertical Folder List */}
          <div className="p-2 space-y-1 flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable]">
            {categoriesList.map((catKey) => {
              const isAddonsFolder = catKey === 'ADDONS';
              const catMeta = isAddonsFolder
                ? { label: 'Allowed Add-Ons' }
                : ENTITLEMENT_CATEGORIES[catKey] || { label: catKey };
              const catIcon = CATEGORY_ICONS[catKey] || faSliders;
              const isSelected = !isSearching && activeCategory === catKey;

              const catItems = isAddonsFolder
                ? []
                : registryEntitlements.filter((e) => e.category === catKey);
              const enabledCount = isAddonsFolder
                ? allowedAddOnIds.length
                : catItems.filter(isCapabilityEnabled).length;
              const totalCount = isAddonsFolder
                ? availableAddOns.length
                : catItems.length;

              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory(catKey);
                  }}
                  className={`relative w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer group ${
                    isSelected
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                >
                  {isSelected && (
                    <motion.div
                      layoutId="entitlementDirectoryActivePill"
                      transition={{
                        type: 'spring',
                        stiffness: 450,
                        damping: 35,
                      }}
                      className="absolute inset-0 bg-[#125FE2] rounded-xl shadow-xs"
                    />
                  )}

                  <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-white/15 text-white'
                          : 'bg-white border border-slate-200/80 text-slate-500 group-hover:text-[#125FE2] group-hover:border-[#125FE2]/30'
                      }`}
                    >
                      <FontAwesomeIcon icon={catIcon} className="text-xs" />
                    </div>
                    <span className="text-xs font-bold truncate">
                      {catMeta.label}
                    </span>
                  </div>

                  <span
                    className={`relative z-10 px-1.5 py-0.5 rounded-md text-[10px] font-bold tnum font-mono shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : enabledCount > 0
                        ? 'bg-[#125FE2]/10 text-[#125FE2]'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                    title={`${enabledCount} of ${totalCount} enabled`}
                  >
                    {enabledCount}/{totalCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT PANE: Expanded Capability Inspector */}
        <div className="flex-1 min-w-0 flex flex-col bg-white min-h-0">
          {/* Inspector Header Bar */}
          <div className="px-5 py-3.5 bg-white border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
                <FontAwesomeIcon
                  icon={isSearching ? faSearch : activeCategoryIcon}
                  className="text-xs"
                />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {isSearching
                    ? `Search Results (${currentCategoryEntitlements.length})`
                    : isAddonsCategory
                    ? 'Allowed Add-Ons'
                    : ENTITLEMENT_CATEGORIES[activeCategory]?.label ||
                      activeCategory}
                </h4>
                <p className="text-[11px] text-slate-500 truncate">
                  {isSearching
                    ? `Filtering capabilities across all folders for "${searchQuery}"`
                    : isAddonsCategory
                    ? 'Select which catalog add-ons can be discovered and purchased on this plan'
                    : ENTITLEMENT_CATEGORIES[activeCategory]?.description ||
                      'Configure capability limits and feature flags'}
                </p>
              </div>
            </div>

            {/* Right Action Header */}
            {!isSearching && !isAddonsCategory && !disabled && (
              <button
                type="button"
                onClick={handleResetCategoryDefaults}
                className="btn-secondary h-8 px-2.5 rounded-xl border border-slate-200/80 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <FontAwesomeIcon icon={faRotateLeft} className="text-[10px]" />
                <span>Reset Defaults</span>
              </button>
            )}

            {!isSearching && isAddonsCategory && availableAddOns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const allSelected =
                    allowedAddOnIds.length === availableAddOns.length;
                  onAllowedAddOnsChange?.(
                    allSelected ? [] : availableAddOns.map((a) => a.id)
                  );
                }}
                className="h-8 px-3 rounded-xl border border-[#125FE2]/25 bg-[#125FE2]/[0.08] hover:bg-[#125FE2]/[0.14] text-[#125FE2] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FontAwesomeIcon icon={faCheck} className="text-[11px]" />
                <span>
                  {allowedAddOnIds.length === availableAddOns.length
                    ? 'Clear All'
                    : 'Select All'}
                </span>
              </button>
            )}
          </div>

          {/* Inspector Content Body */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 [scrollbar-gutter:stable]">
            {isAddonsCategory ? (
              /* ADDONS SECTION */
              <div className="p-5 space-y-4">
                <div className="bg-[#125FE2]/5 border border-[#125FE2]/15 rounded-xl p-3.5 flex items-start gap-3 text-xs text-slate-700">
                  <FontAwesomeIcon
                    icon={faInfoCircle}
                    className="text-[#125FE2] text-sm mt-0.5 shrink-0"
                  />
                  <div>
                    <span className="font-bold text-[#125FE2]">
                      Add-On Linking Flexibility:
                    </span>{' '}
                    Tenants subscribed to this plan will only be permitted to
                    discover and purchase the add-ons selected below. Add-on
                    linking can be modified at any time, even on edit-locked
                    plans.
                  </div>
                </div>

                {availableAddOns.length === 0 ? (
                  <div className="py-12 px-4 text-center flex flex-col items-center justify-center gap-2">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                      <FontAwesomeIcon
                        icon={faBoxesStacked}
                        className="text-base"
                      />
                    </div>
                    <p className="text-xs font-bold text-slate-700">
                      No Add-Ons in Catalog
                    </p>
                    <p className="text-[11px] text-slate-400 max-w-xs">
                      Create add-on packs in the Add-On Catalog to link them to
                      subscription plans.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {availableAddOns.map((addon) => {
                      const isSelected = allowedAddOnIds.includes(addon.id);
                      const isRecurring = addon.type === 'RECURRING';

                      return (
                        <div
                          key={addon.id}
                          onClick={() => handleToggleAddOn(addon.id)}
                          className={`p-4 rounded-xl border transition-all cursor-pointer select-none ${
                            isSelected
                              ? 'bg-[#125FE2]/[0.03] border-[#125FE2]/35 shadow-xs'
                              : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/50'
                          }`}
                        >
                          <div className="flex items-start gap-3.5">
                            <div
                              className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center border transition-colors shrink-0 ${
                                isSelected
                                  ? 'bg-[#125FE2] border-[#125FE2] text-white'
                                  : 'bg-white border-slate-300 text-transparent'
                              }`}
                            >
                              <FontAwesomeIcon
                                icon={faCheck}
                                className="text-[10px]"
                              />
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-bold text-slate-900">
                                    {addon.name}
                                  </span>
                                  <span
                                    className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                      isRecurring
                                        ? 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/20'
                                        : 'bg-slate-100 text-slate-600 border-slate-200/80'
                                    }`}
                                  >
                                    {isRecurring ? 'Recurring' : 'One-Time'}
                                  </span>
                                  {!addon.isActive && (
                                    <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200/80">
                                      Inactive
                                    </span>
                                  )}
                                </div>

                                <span className="text-xs font-bold text-slate-900 tnum font-mono">
                                  {formatPriceDisplay(
                                    addon.price,
                                    addon.billingCycle,
                                    addon.type
                                  )}
                                </span>
                              </div>

                              {addon.description && (
                                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                                  {addon.description}
                                </p>
                              )}

                              {addon.entitlements &&
                                Object.keys(addon.entitlements).length > 0 && (
                                  <div className="flex items-center gap-1.5 flex-wrap mt-2.5 pt-2 border-t border-slate-100">
                                    <span className="text-[10px] font-semibold text-slate-400">
                                      Grants:
                                    </span>
                                    {Object.entries(addon.entitlements).map(
                                      ([k, v]) => {
                                        const regMeta =
                                          registryEntitlements.find(
                                            (e) => e.key === k
                                          );
                                        const label = regMeta?.label || k;
                                        let deltaStr = `+${v} ${label}`;
                                        if (typeof v === 'boolean') {
                                          deltaStr = v
                                            ? `Unlock ${label}`
                                            : `Lock ${label}`;
                                        } else if (Array.isArray(v)) {
                                          deltaStr = `+${v.length} ${label}`;
                                        }
                                        return (
                                          <span
                                            key={k}
                                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#F8FAFC] text-slate-700 border border-slate-200/80 tnum font-mono"
                                          >
                                            {deltaStr}
                                          </span>
                                        );
                                      }
                                    )}
                                  </div>
                                )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : currentCategoryEntitlements.length === 0 ? (
              /* EMPTY CAPABILITIES */
              <div className="py-16 px-4 text-center flex flex-col items-center justify-center gap-2">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <FontAwesomeIcon
                    icon={faFolderOpen}
                    className="text-base"
                  />
                </div>
                <p className="text-xs font-bold text-slate-600">
                  No matching capabilities found
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs">
                  {isSearching
                    ? 'Try clearing your search filter or searching by another capability keyword.'
                    : 'No entitlement definitions exist in this folder.'}
                </p>
              </div>
            ) : (
              /* STANDARD ENTITLEMENTS LIST */
              currentCategoryEntitlements.map((item) => {
                const val = getEntitlementValue(item.key, item);
                const isUnlimited =
                  item.type === 'INT' && val === UNLIMITED_VALUE;
                const isZeroBlocked = item.type === 'INT' && Number(val) === 0;
                const usageInfo = USAGE_META[item.usage];
                const isArrayType = item.type === 'STRING_ARRAY';

                return (
                  <div
                    key={item.key}
                    className={`px-5 py-4 transition-colors ${
                      disabled
                        ? 'bg-slate-50/40 opacity-85'
                        : 'hover:bg-slate-50/50'
                    }`}
                  >
                    <div
                      className={`flex flex-col ${
                        isArrayType
                          ? 'gap-3'
                          : 'lg:flex-row lg:items-center lg:justify-between gap-3.5'
                      }`}
                    >
                      {/* Left Column: Label, Metadata Badges, Description */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">
                            {item.label}
                          </span>

                          {isSearching && (
                            <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200/80">
                              {ENTITLEMENT_CATEGORIES[item.category]?.label ||
                                item.category}
                            </span>
                          )}

                          {usageInfo && (
                            <span
                              title={usageInfo.tooltip}
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border uppercase tracking-wider ${usageInfo.badgeClass}`}
                            >
                              {usageInfo.label}
                            </span>
                          )}

                          {item.implemented === false && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80 px-1.5 py-0.5 rounded-md uppercase tracking-wider"
                              title="Roadmap placeholder capability (not yet enforced in backend)"
                            >
                              <FontAwesomeIcon
                                icon={faWandMagicSparkles}
                                className="text-[9px]"
                              />
                              Roadmap
                            </span>
                          )}
                        </div>

                        {item.description && (
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            {item.description}
                          </p>
                        )}

                        <div className="flex items-center gap-2 pt-0.5 text-[10px] text-slate-400 font-medium">
                          <code className="font-mono text-[10px] text-slate-500 bg-[#F4F7FB] px-1.5 py-0.5 rounded border border-slate-200/60">
                            {item.key}
                          </code>
                          {item.default !== undefined && (
                            <span>
                              • Default:{' '}
                              <strong className="text-slate-600 tnum font-mono">
                                {item.default === UNLIMITED_VALUE
                                  ? 'Unlimited'
                                  : Array.isArray(item.default)
                                  ? `${item.default.length} selected`
                                  : String(item.default)}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right Column / Value Controls */}
                      <div className="shrink-0">
                        {/* 1. INT QUOTA CONTROLS */}
                        {item.type === 'INT' && (
                          <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                            <div className="relative w-36 sm:w-40">
                              {isUnlimited ? (
                                <div className="w-full h-8 px-3 bg-[#125FE2]/10 border border-[#125FE2]/25 rounded-xl text-xs font-bold text-[#125FE2] flex items-center gap-1.5">
                                  <FontAwesomeIcon
                                    icon={faInfinity}
                                    className="text-xs shrink-0"
                                  />
                                  <span>Unlimited</span>
                                </div>
                              ) : (
                                <div className="relative">
                                  <input
                                    type="number"
                                    disabled={disabled}
                                    value={val}
                                    min="0"
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      if (raw === '-1') {
                                        handleEntitlementChange(
                                          item.key,
                                          UNLIMITED_VALUE
                                        );
                                        return;
                                      }
                                      const numVal = parseInt(raw, 10);
                                      handleEntitlementChange(
                                        item.key,
                                        isNaN(numVal) ? 0 : Math.max(0, numVal)
                                      );
                                    }}
                                    className={`w-full h-8 pl-3 pr-14 text-xs font-bold bg-[#F8FAFC] border rounded-xl focus:bg-white focus:outline-none focus:ring-2 transition-all tnum font-mono ${
                                      isZeroBlocked
                                        ? 'border-rose-300 text-rose-600 focus:border-rose-500 focus:ring-rose-500/15'
                                        : 'border-slate-200/90 text-slate-900 focus:border-[#125FE2] focus:ring-[#125FE2]/15'
                                    } disabled:bg-slate-100 disabled:text-slate-400`}
                                  />
                                  {isZeroBlocked ? (
                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-rose-500 pointer-events-none">
                                      Blocked
                                    </span>
                                  ) : (
                                    item.unit && (
                                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none truncate max-w-[52px]">
                                        {item.unit}
                                      </span>
                                    )
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Quick Block (0) Button */}
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(
                                  item.key,
                                  isZeroBlocked
                                    ? item.default > 0
                                      ? item.default
                                      : 1
                                    : 0
                                )
                              }
                              title="Set quota to 0 (Blocked)"
                              className={`h-8 px-2.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 transition-all ${
                                isZeroBlocked
                                  ? 'bg-rose-50 text-rose-700 border-rose-200/90 shadow-xs'
                                  : 'bg-white text-slate-600 border-slate-200/90 hover:text-slate-900 hover:border-slate-300'
                              } ${
                                disabled
                                  ? 'opacity-50 cursor-not-allowed'
                                  : 'cursor-pointer'
                              }`}
                            >
                              <FontAwesomeIcon
                                icon={faBan}
                                className="text-[10px]"
                              />
                              <span>Block</span>
                            </button>

                            {/* Unlimited (-1) Pill Button */}
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(
                                  item.key,
                                  isUnlimited
                                    ? item.default > 0
                                      ? item.default
                                      : 1
                                    : UNLIMITED_VALUE
                                )
                              }
                              title="Set quota to Unlimited (-1)"
                              className={`h-8 px-2.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1.5 transition-all ${
                                isUnlimited
                                  ? 'bg-[#125FE2] text-white border-[#125FE2] shadow-xs'
                                  : 'bg-white text-slate-600 border-slate-200/90 hover:text-slate-900 hover:border-slate-300'
                              } ${
                                disabled
                                  ? 'opacity-50 cursor-not-allowed'
                                  : 'cursor-pointer'
                              }`}
                            >
                              <FontAwesomeIcon
                                icon={faInfinity}
                                className="text-xs"
                              />
                              <span>Unlimited</span>
                            </button>
                          </div>
                        )}

                        {/* 2. BOOLEAN SEGMENTED SWITCH */}
                        {item.type === 'BOOLEAN' && (
                          <div className="inline-flex items-center p-0.5 rounded-xl bg-[#F4F7FB] border border-slate-200/80">
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(item.key, false)
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                                !val
                                  ? 'bg-white text-slate-800 shadow-xs border border-slate-200/70'
                                  : 'text-slate-500 hover:text-slate-700'
                              } ${
                                disabled
                                  ? 'cursor-not-allowed'
                                  : 'cursor-pointer'
                              }`}
                            >
                              <FontAwesomeIcon
                                icon={faLock}
                                className="text-[10px]"
                              />
                              <span>Locked</span>
                            </button>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(item.key, true)
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                                val
                                  ? 'bg-[#125FE2] text-white shadow-xs'
                                  : 'text-slate-500 hover:text-slate-700'
                              } ${
                                disabled
                                  ? 'cursor-not-allowed'
                                  : 'cursor-pointer'
                              }`}
                            >
                              <FontAwesomeIcon
                                icon={faUnlock}
                                className="text-[10px]"
                              />
                              <span>Unlocked</span>
                            </button>
                          </div>
                        )}

                        {/* 3. STRING_ARRAY CATALOG WHITELIST */}
                        {item.type === 'STRING_ARRAY' &&
                          (() => {
                            const catalogOptions =
                              item.catalog ||
                              (item.key === 'allowedIntegrations'
                                ? INTEGRATION_CATALOG
                                : CHANNEL_CATALOG);
                            const currentArray = Array.isArray(val) ? val : [];
                            const allSelected =
                              catalogOptions.length > 0 &&
                              catalogOptions.every((opt) =>
                                currentArray.includes(opt)
                              );

                            return (
                              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3.5 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Allowed Whitelist ({currentArray.length} of{' '}
                                    {catalogOptions.length} active)
                                  </span>
                                  {!disabled && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleEntitlementChange(
                                          item.key,
                                          allSelected
                                            ? []
                                            : [...catalogOptions]
                                        )
                                      }
                                      className="text-[11px] font-bold text-[#125FE2] hover:underline cursor-pointer"
                                    >
                                      {allSelected
                                        ? 'Clear All'
                                        : 'Select All'}
                                    </button>
                                  )}
                                </div>

                                <div className="flex flex-wrap gap-1.5">
                                  {catalogOptions.map((option) => {
                                    const isSelected =
                                      currentArray.includes(option);

                                    return (
                                      <button
                                        key={option}
                                        type="button"
                                        disabled={disabled}
                                        onClick={() => {
                                          const nextArray = isSelected
                                            ? currentArray.filter(
                                                (o) => o !== option
                                              )
                                            : [...currentArray, option];
                                          handleEntitlementChange(
                                            item.key,
                                            nextArray
                                          );
                                        }}
                                        className={`px-3 py-1.5 text-xs font-bold rounded-xl border inline-flex items-center gap-1.5 transition-all ${
                                          isSelected
                                            ? 'bg-[#125FE2] text-white border-[#125FE2] shadow-xs'
                                            : 'bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:text-slate-900'
                                        } ${
                                          disabled
                                            ? 'opacity-50 cursor-not-allowed'
                                            : 'cursor-pointer'
                                        }`}
                                      >
                                        <div
                                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                            isSelected
                                              ? 'bg-white/20 border-white/40 text-white'
                                              : 'bg-slate-100 border-slate-300 text-transparent'
                                          }`}
                                        >
                                          <FontAwesomeIcon
                                            icon={faCheck}
                                            className="text-[9px]"
                                          />
                                        </div>
                                        <span>{option.replace(/_/g, ' ')}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EntitlementEditor;