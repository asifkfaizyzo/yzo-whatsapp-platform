// admin-web/src/pages/Tenants/comps/modals/tabs/subscription/SubAddOnsView.jsx (do not remove this comment)
import React, { useState, useEffect, useMemo } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faPuzzlePiece,
  faPlus,
  faTimes,
  faBan,
  faSyncAlt,
  faCheckCircle,
  faExclamationTriangle,
  faInfoCircle,
  faReceipt,
  faBolt,
  faShieldAlt,
  faSearch,
  faMinus,
  faCheck,
  faBoxesStacked,
} from '@fortawesome/free-solid-svg-icons';
import { ToneBadge } from '../../../../TenantBadges';
import { formatDate, formatDateTime } from '../../../../../tenant.constants';
import { getAddOnsCatalog } from '../../../../../../../api/tenants';
import {
  grantTenantAddOn,
  revokeTenantAddOn,
} from '../../../../../../../api/subscriptions';

const CARD_SHELL =
  'p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]';

const formatInr = (paise) => {
  if (paise === null || paise === undefined) return '—';
  return `₹${(Number(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const isOneTimeType = (item) => {
  const raw = String(item?.type || item?.billingType || '').toUpperCase();
  return (
    raw === 'ONE_TIME' ||
    raw === 'ONE_TIME_TOPUP' ||
    raw === 'ONE-TIME' ||
    raw === 'ONE-TIME-TOPUP' ||
    raw === 'TOPUP' ||
    raw === 'TOP_UP' ||
    raw.includes('ONE_TIME')
  );
};

const formatPriceDisplay = (pricePaise, billingCycle, item) => {
  if (pricePaise === null || pricePaise === undefined) return '—';
  const base = formatInr(pricePaise);
  if (isOneTimeType(item)) return `${base} one-time`;
  const cycle = String(billingCycle || item?.billingCycle || 'MONTHLY').toUpperCase();
  if (cycle === 'YEARLY' || cycle === 'ANNUAL' || cycle === 'YEAR' || cycle === 'YR') {
    return `${base} / year`;
  }
  if (cycle === 'QUARTERLY' || cycle === 'QUARTER') {
    return `${base} / quarter`;
  }
  if (cycle === 'HALF_YEARLY' || cycle === 'HALF-YEARLY' || cycle === 'SEMIANNUAL') {
    return `${base} / 6 mo`;
  }
  return `${base} / month`;
};

const humanizeKey = (key = '') =>
  String(key)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const getStatusTone = (status = '') => {
  switch (String(status).toUpperCase()) {
    case 'ACTIVE':
      return 'emerald';
    case 'EXPIRED':
      return 'amber';
    case 'REVOKED':
    case 'CANCELLED':
      return 'rose';
    default:
      return 'slate';
  }
};

const parseCatalogList = (res) => {
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.addOns)) return res.data.addOns;
  if (Array.isArray(res?.data?.items)) return res.data.items;
  if (Array.isArray(res?.data?.catalog)) return res.data.catalog;
  if (Array.isArray(res?.addOns)) return res.addOns;
  return [];
};

const getAddOnId = (item) => item?.id || item?.addOnId || item?.key || '';

const getCompatibility = (item = {}, subscription = {}) => {
  const applicable =
    item.applicablePlanIds || item.allowedPlanIds || item.planIds || item.eligiblePlanIds;
  const hasRestriction = Array.isArray(applicable) && applicable.length > 0;
  if (!hasRestriction) {
    return { key: 'UNIVERSAL', label: 'Universal', tone: 'blue' };
  }
  const currentPlanId = subscription?.planId || subscription?.plan?.id || null;
  const explicitlyAllowed = item.isAllowedForPlan === true;
  const inList = currentPlanId ? applicable.includes(currentPlanId) : false;
  if (explicitlyAllowed || inList) {
    return { key: 'COMPATIBLE', label: 'Plan Compatible', tone: 'emerald' };
  }
  return { key: 'RESTRICTED', label: 'Higher Plan Required', tone: 'amber' };
};

const getEntitlementPills = (item = {}) => {
  const pills = [];
  const entMap = item.entitlements;
  if (entMap && typeof entMap === 'object' && !Array.isArray(entMap)) {
    const keys = Object.keys(entMap);
    if (keys.length > 0) {
      keys.forEach((k) => {
        const v = entMap[k];
        const label = humanizeKey(k);
        if (typeof v === 'boolean') {
          pills.push(v ? `Unlock ${label}` : `Lock ${label}`);
        } else if (Array.isArray(v)) {
          pills.push(`+${v.length.toLocaleString('en-IN')} ${label}`);
        } else if (typeof v === 'number') {
          if (v === -1) pills.push(`Unlimited ${label}`);
          else pills.push(`+${v.toLocaleString('en-IN')} ${label}`);
        } else if (v !== null && v !== undefined) {
          pills.push(`${label}: ${String(v)}`);
        }
      });
      return pills;
    }
  }
  if (item.entitlementLabel) {
    const rawVal = Number(item.entitlementValue ?? 1);
    const unit = item.entitlementUnit || item.entitlementLabel;
    if (Number.isFinite(rawVal)) {
      pills.push(`+${rawVal.toLocaleString('en-IN')} ${unit}`);
    } else {
      pills.push(`${item.entitlementLabel}`);
    }
    return pills;
  }
  if (item.entitlementKey) {
    const rawVal = Number(item.entitlementValue ?? 1);
    const label = humanizeKey(item.entitlementKey);
    if (Number.isFinite(rawVal)) {
      if (rawVal === -1) pills.push(`Unlimited ${label}`);
      else pills.push(`+${rawVal.toLocaleString('en-IN')} ${label}`);
    } else {
      pills.push(label);
    }
    return pills;
  }
  return pills;
};

const getTypeLabel = (item = {}) => (isOneTimeType(item) ? 'One-Time Top-Up' : 'Recurring Add-on');

const SubAddOnsView = ({
  tenantId,
  addOns = [],
  availableAddOns = [],
  subscription = {},
  onUpdated,
  notify,
}) => {
  const [showGrantPanel, setShowGrantPanel] = useState(false);
  const [catalog, setCatalog] = useState(availableAddOns || []);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [selectedAddOnId, setSelectedAddOnId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [expiryType, setExpiryType] = useState('NEVER');
  const [expiresAt, setExpiresAt] = useState('');
  const [grantReason, setGrantReason] = useState('');
  const [granting, setGranting] = useState(false);
  const [grantError, setGrantError] = useState(null);

  const [catalogFilter, setCatalogFilter] = useState('ALL');
  const [catalogSearch, setCatalogSearch] = useState('');

  const [revokingId, setRevokingId] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeLoading, setRevokeLoading] = useState(false);

  useEffect(() => {
    if (availableAddOns && availableAddOns.length > 0) {
      setCatalog(availableAddOns);
      setSelectedAddOnId((prev) => prev || getAddOnId(availableAddOns[0]) || '');
    }
  }, [availableAddOns]);

  useEffect(() => {
    if (!showGrantPanel || (catalog && catalog.length > 0)) return;
    let mounted = true;
    const loadCatalog = async () => {
      setLoadingCatalog(true);
      try {
        const res = await getAddOnsCatalog();
        const list = parseCatalogList(res).filter((a) => {
          if (!a) return false;
          if (a.status && String(a.status).toUpperCase() === 'INACTIVE') return false;
          if (a.isActive === false) return false;
          return true;
        });
        if (mounted) {
          setCatalog(list);
          setSelectedAddOnId((prev) => prev || getAddOnId(list[0]) || '');
        }
      } catch {
        if (mounted) setCatalog([]);
      } finally {
        if (mounted) setLoadingCatalog(false);
      }
    };
    loadCatalog();
    return () => {
      mounted = false;
    };
  }, [showGrantPanel, catalog.length]);

  const selectedCatalogAddOn = useMemo(() => {
    return catalog.find((a) => getAddOnId(a) === selectedAddOnId);
  }, [catalog, selectedAddOnId]);

  const isOneTimeTopup = selectedCatalogAddOn ? isOneTimeType(selectedCatalogAddOn) : false;

  const catalogCounts = useMemo(() => {
    let recurring = 0;
    let oneTime = 0;
    catalog.forEach((a) => {
      if (isOneTimeType(a)) oneTime += 1;
      else recurring += 1;
    });
    return { all: catalog.length, recurring, oneTime };
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalog.filter((item) => {
      if (catalogFilter === 'RECURRING' && isOneTimeType(item)) return false;
      if (catalogFilter === 'ONE_TIME' && !isOneTimeType(item)) return false;
      if (!q) return true;
      const hay = [
        item.name,
        item.key,
        item.description,
        item.entitlementLabel,
        item.entitlementKey,
        item.type,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [catalog, catalogFilter, catalogSearch]);

  const isCatalogEmpty = !loadingCatalog && catalog.length === 0;
  const isFilteredEmpty = !loadingCatalog && catalog.length > 0 && filteredCatalog.length === 0;

  const parsedQty = useMemo(() => {
    const n = parseInt(quantity, 10);
    return Number.isFinite(n) ? n : 0;
  }, [quantity]);

  const selectedTotalPrice = useMemo(() => {
    if (!selectedCatalogAddOn) return null;
    const unit = Number(selectedCatalogAddOn.price);
    if (!Number.isFinite(unit)) return null;
    return unit * (parsedQty || 0);
  }, [selectedCatalogAddOn, parsedQty]);

  const selectedTotalGrantsLabel = useMemo(() => {
    if (!selectedCatalogAddOn) return null;
    const pills = getEntitlementPills(selectedCatalogAddOn);
    if (pills.length === 0) return null;
    const qty = parsedQty || 1;
    const entMap = selectedCatalogAddOn.entitlements;
    if (entMap && typeof entMap === 'object' && !Array.isArray(entMap)) {
      const parts = Object.entries(entMap).map(([k, v]) => {
        const label = humanizeKey(k);
        if (typeof v === 'number' && Number.isFinite(v)) {
          if (v === -1) return `Unlimited ${label}`;
          return `+${(v * qty).toLocaleString('en-IN')} ${label}`;
        }
        if (typeof v === 'boolean') return v ? `Unlock ${label}` : `Lock ${label}`;
        if (Array.isArray(v)) return `+${v.length.toLocaleString('en-IN')} ${label}`;
        return label;
      });
      return parts.join(' • ');
    }
    const singleVal = Number(
      selectedCatalogAddOn.entitlementValue ?? 1
    );
    const singleUnit =
      selectedCatalogAddOn.entitlementUnit ||
      selectedCatalogAddOn.entitlementLabel ||
      humanizeKey(selectedCatalogAddOn.entitlementKey || 'units');
    if (Number.isFinite(singleVal)) {
      return `+${(singleVal * qty).toLocaleString('en-IN')} ${singleUnit} total`;
    }
    return pills.join(' • ');
  }, [selectedCatalogAddOn, parsedQty]);

  const handleDecrementQty = () => {
    setQuantity((prev) => {
      const n = parseInt(prev, 10) || 1;
      return String(Math.max(1, n - 1));
    });
  };

  const handleIncrementQty = () => {
    setQuantity((prev) => {
      const n = parseInt(prev, 10) || 0;
      return String(Math.min(1000, n + 1));
    });
  };

  const handleGrantSubmit = async (e) => {
    e.preventDefault();
    if (!tenantId) return;
    setGrantError(null);

    if (!selectedAddOnId) {
      setGrantError('Please select an add-on package from the catalog below.');
      return;
    }

    const qty = parseInt(quantity, 10);
    if (Number.isNaN(qty) || qty < 1 || qty > 1000) {
      setGrantError('Quantity must be between 1 and 1000.');
      return;
    }

    setGranting(true);
    try {
      const payload = {
        addOnId: selectedAddOnId,
        quantity: qty,
      };

      if (!isOneTimeTopup && expiryType === 'DATE' && expiresAt) {
        const d = new Date(expiresAt);
        if (Number.isNaN(d.getTime())) {
          setGrantError('Expiration date is invalid.');
          setGranting(false);
          return;
        }
        payload.expiresAt = d.toISOString();
      }

      if (grantReason.trim()) payload.reason = grantReason.trim();

      const res = await grantTenantAddOn(tenantId, payload);
      if (res?.success) {
        setShowGrantPanel(false);
        setQuantity('1');
        setExpiryType('NEVER');
        setExpiresAt('');
        setGrantReason('');
        const successMsg = `Granted "${selectedCatalogAddOn?.name || 'Add-on'}" x${qty} successfully.`;
        if (typeof onUpdated === 'function') {
          await onUpdated(successMsg);
        } else {
          notify?.('success', successMsg);
        }
      } else {
        setGrantError(res?.message || 'Failed to grant add-on.');
      }
    } catch (err) {
      setGrantError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to grant add-on package.'
      );
    } finally {
      setGranting(false);
    }
  };

  const handleConfirmRevoke = async (tenantAddOnId, addOnName) => {
    if (!tenantId || !tenantAddOnId) return;
    setRevokeLoading(true);

    try {
      const payload = revokeReason.trim() ? { reason: revokeReason.trim() } : {};
      const res = await revokeTenantAddOn(tenantId, tenantAddOnId, payload);
      if (res?.success) {
        setRevokingId(null);
        setRevokeReason('');
        const msg = `Revoked "${addOnName || 'add-on'}" from workspace.`;
        if (typeof onUpdated === 'function') {
          await onUpdated(msg);
        } else {
          notify?.('success', msg);
        }
      } else {
        notify?.('error', res?.message || 'Failed to revoke add-on.');
      }
    } catch (err) {
      notify?.(
        'error',
        err?.response?.data?.message ||
          err?.message ||
          'Failed to revoke add-on.'
      );
    } finally {
      setRevokeLoading(false);
    }
  };

  const activeAddOnsCount = addOns.filter(
    (a) => String(a?.status || '').toUpperCase() === 'ACTIVE'
  ).length;

  return (
    <div className="space-y-4">
      <div className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EBF2FE] text-[#125FE2] flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faPuzzlePiece} className="text-sm" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900">
                Workspace Add-Ons &amp; Quota Packs
              </h4>
              <ToneBadge tone={activeAddOnsCount > 0 ? 'emerald' : 'slate'} dot={false}>
                {activeAddOnsCount} Active
              </ToneBadge>
              {addOns.length > activeAddOnsCount && (
                <span className="text-[10.5px] text-slate-400">
                  ({addOns.length} total recorded)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Grant complimentary quota packs, manage recurring add-on packages, or safely revoke admin grants.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowGrantPanel((prev) => !prev);
            setGrantError(null);
          }}
          className={`h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
            showGrantPanel
              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              : 'bg-[#125FE2] hover:bg-[#0F54D0] text-white shadow-sm'
          }`}
        >
          <FontAwesomeIcon
            icon={showGrantPanel ? faTimes : faPlus}
            className="text-xs"
          />
          <span>{showGrantPanel ? 'Close Grant Panel' : 'Grant Add-On'}</span>
        </button>
      </div>

      {showGrantPanel && (
        <form
          onSubmit={handleGrantSubmit}
          className={`${CARD_SHELL} border-[#125FE2]/30 bg-[#EBF2FE]/20 space-y-4`}
        >
          <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-200/70">
            <div>
              <h5 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <FontAwesomeIcon icon={faBolt} className="text-[#125FE2]" />
                <span>Grant Add-On Package to Workspace</span>
              </h5>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Select a package card, set quantity, then confirm the grant.
              </p>
            </div>
            {selectedCatalogAddOn && (
              <div className="flex items-center gap-2 flex-wrap">
                <ToneBadge
                  tone={getCompatibility(selectedCatalogAddOn, subscription).tone}
                  dot={false}
                >
                  {getCompatibility(selectedCatalogAddOn, subscription).label}
                </ToneBadge>
                <ToneBadge tone="blue" dot={false}>
                  {getTypeLabel(selectedCatalogAddOn)}
                </ToneBadge>
              </div>
            )}
          </div>

          <div className="bg-[#125FE2]/5 border border-[#125FE2]/15 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-slate-700">
            <FontAwesomeIcon
              icon={faInfoCircle}
              className="text-[#125FE2] text-sm mt-0.5 shrink-0"
            />
            <div>
              <span className="font-bold text-[#125FE2]">
                Admin Grant Flexibility:
              </span>{' '}
              Admins may grant any catalog package regardless of badges. Badges indicate
              tenant self-purchase eligibility: Universal works on every plan, Plan
              Compatible is tailored to this tier, Higher Plan Required is normally
              sold only on upper tiers.
            </div>
          </div>

          {grantError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
              <FontAwesomeIcon icon={faExclamationTriangle} className="shrink-0" />
              <span>{grantError}</span>
            </div>
          )}

          {loadingCatalog ? (
            <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2 rounded-xl bg-white border border-dashed border-slate-200">
              <FontAwesomeIcon
                icon={faSyncAlt}
                className="animate-spin text-base text-[#125FE2]"
              />
              <span>Loading add-on catalog...</span>
            </div>
          ) : isCatalogEmpty ? (
            <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2 rounded-xl bg-white border border-dashed border-slate-200">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                <FontAwesomeIcon icon={faBoxesStacked} className="text-[18px]" />
              </div>
              <p className="text-xs font-bold text-slate-700">
                No Add-Ons in Catalog
              </p>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                No active add-on packages were found. Create add-on packs in the Add-On Catalog to grant them to workspaces.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { key: 'ALL', label: `All (${catalogCounts.all})` },
                    { key: 'RECURRING', label: `Recurring (${catalogCounts.recurring})` },
                    { key: 'ONE_TIME', label: `One-Time (${catalogCounts.oneTime})` },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setCatalogFilter(tab.key)}
                      className={`h-8 px-3 rounded-xl text-[11px] font-bold border transition-colors ${
                        catalogFilter === tab.key
                          ? 'bg-[#125FE2] text-white border-[#125FE2]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <FontAwesomeIcon
                    icon={faSearch}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"
                  />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Search packages..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                  />
                </div>
              </div>

              {isFilteredEmpty ? (
                <div className="py-8 text-center rounded-xl bg-white border border-dashed border-slate-200">
                  <p className="text-xs font-semibold text-slate-600">
                    No packages match this filter.
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Try clearing search or switching tabs.
                  </p>
                </div>
              ) : (
                <div className="max-h-[380px] overflow-y-auto pr-0.5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {filteredCatalog.map((addon) => {
                      const addonId = getAddOnId(addon);
                      const isSelected = addonId === selectedAddOnId;
                      const oneTime = isOneTimeType(addon);
                      const compat = getCompatibility(addon, subscription);
                      const pills = getEntitlementPills(addon);
                      return (
                        <div
                          key={addonId || addon.key}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedAddOnId(addonId)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedAddOnId(addonId);
                            }
                          }}
                          className={`p-3.5 rounded-xl border transition-all cursor-pointer select-none text-left ${
                            isSelected
                              ? 'bg-[#125FE2]/[0.05] border-[#125FE2]/40 shadow-[0_2px_8px_-2px_rgba(18,95,226,0.18)]'
                              : 'bg-white border-slate-200/80 hover:border-[#125FE2]/30 hover:bg-slate-50/50'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={`w-5 h-5 rounded-full mt-0.5 flex items-center justify-center border transition-colors shrink-0 ${
                                isSelected
                                  ? 'bg-[#125FE2] border-[#125FE2] text-white'
                                  : 'bg-white border-slate-300 text-transparent'
                              }`}
                            >
                              <FontAwesomeIcon icon={faCheck} className="text-[10px]" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 leading-snug">
                                  {addon.name || 'Unnamed Package'}
                                </span>
                                <span className="text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                  {formatPriceDisplay(addon.price, addon.billingCycle, addon)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                                <span
                                  className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                    !oneTime
                                      ? 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/20'
                                      : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}
                                >
                                  {oneTime ? 'One-Time' : 'Recurring'}
                                </span>
                                <ToneBadge tone={compat.tone} dot={false}>
                                  {compat.label}
                                </ToneBadge>
                                {addon.isActive === false && (
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200/80">
                                    Inactive
                                  </span>
                                )}
                              </div>
                              {addon.description && (
                                <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed line-clamp-2">
                                  {addon.description}
                                </p>
                              )}
                              {pills.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-wrap mt-2 pt-2 border-t border-slate-100">
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    Grants:
                                  </span>
                                  {pills.map((pill, idx) => (
                                    <span
                                      key={`${addonId}-pill-${idx}`}
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EBF2FE] text-[#1E40AF] border border-[#125FE2]/15"
                                    >
                                      {pill}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedCatalogAddOn && (
                <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="text-xs">
                      <span className="text-slate-500 font-medium">Selected: </span>
                      <span className="font-bold text-slate-900">
                        {selectedCatalogAddOn.name}
                      </span>
                    </div>
                    {selectedTotalPrice !== null && (
                      <div className="text-xs font-bold text-[#125FE2] tabular-nums">
                        Total: {formatInr(selectedTotalPrice)}
                        <span className="font-medium text-slate-400 ml-1">
                          {isOneTimeTopup
                            ? 'one-time'
                            : `(${formatPriceDisplay(
                                selectedCatalogAddOn.price,
                                selectedCatalogAddOn.billingCycle,
                                selectedCatalogAddOn
                              )} × ${parsedQty || 0})`}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Quantity (Packs) <span className="text-rose-500">*</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDecrementQty}
                          disabled={granting || parsedQty <= 1}
                          className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center transition-colors"
                        >
                          <FontAwesomeIcon icon={faMinus} className="text-[11px]" />
                        </button>
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          disabled={granting}
                          className="w-16 h-9 px-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold text-center focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                          required
                        />
                        <button
                          type="button"
                          onClick={handleIncrementQty}
                          disabled={granting || parsedQty >= 1000}
                          className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center transition-colors"
                        >
                          <FontAwesomeIcon icon={faPlus} className="text-[11px]" />
                        </button>
                        <div className="flex gap-1 shrink-0 ml-1">
                          {['1', '5', '10'].map((qVal) => (
                            <button
                              key={qVal}
                              type="button"
                              onClick={() => setQuantity(qVal)}
                              className={`h-9 px-2 rounded-lg text-[11px] font-bold border transition-colors ${
                                quantity === qVal
                                  ? 'bg-[#125FE2] text-white border-[#125FE2]'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              +{qVal}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    {selectedTotalGrantsLabel && (
                      <div className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-[#EBF2FE] text-[#1E40AF] border border-[#125FE2]/15">
                        Grants: {selectedTotalGrantsLabel}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {isOneTimeTopup ? (
                <div className="p-3 rounded-xl bg-[#DBEAFE]/40 border border-[#125FE2]/20 text-xs text-[#1E40AF] flex items-start gap-2.5">
                  <FontAwesomeIcon icon={faInfoCircle} className="text-[#125FE2] mt-0.5 shrink-0" />
                  <div>
                    <span className="font-bold">Perpetual Top-Up Pack:</span>
                    <span className="text-[11.5px] ml-1">
                      Top-up credits never expire and are credited immediately into the tenant&apos;s perpetual pool.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Validity Period / Expiry
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer text-xs transition-colors ${
                        expiryType === 'NEVER'
                          ? 'border-[#125FE2] bg-[#EBF2FE]/40 text-[#125FE2] font-bold'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="expiryType"
                        value="NEVER"
                        checked={expiryType === 'NEVER'}
                        onChange={() => setExpiryType('NEVER')}
                        className="text-[#125FE2] focus:ring-[#125FE2]"
                      />
                      <span>Active Until Revoked (Default)</span>
                    </label>

                    <label
                      className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer text-xs transition-colors ${
                        expiryType === 'DATE'
                          ? 'border-[#125FE2] bg-[#EBF2FE]/40 text-[#125FE2] font-bold'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="expiryType"
                        value="DATE"
                        checked={expiryType === 'DATE'}
                        onChange={() => setExpiryType('DATE')}
                        className="text-[#125FE2] focus:ring-[#125FE2]"
                      />
                      <span>Set Expiration Date</span>
                    </label>
                  </div>

                  {expiryType === 'DATE' && (
                    <div className="pt-2">
                      <input
                        type="date"
                        value={expiresAt}
                        min={new Date().toISOString().split('T')[0]}
                        onChange={(e) => setExpiresAt(e.target.value)}
                        className="w-full sm:w-1/2 h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                        required
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Grant Reason / Audit Notes (Optional)
                </label>
                <input
                  type="text"
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="e.g. Approved extra seats for quarterly campaign"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
            <button
              type="button"
              onClick={() => setShowGrantPanel(false)}
              className="btn-secondary h-9 px-4 text-xs rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={granting || !selectedAddOnId || isCatalogEmpty}
              className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <FontAwesomeIcon
                icon={granting ? faSyncAlt : faCheckCircle}
                className={`text-xs ${granting ? 'animate-spin' : ''}`}
              />
              <span>{granting ? 'Granting Package...' : 'Confirm Grant Add-On'}</span>
            </button>
          </div>
        </form>
      )}

      <div className={`${CARD_SHELL} p-0 overflow-hidden`}>
        {addOns.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 space-y-1.5">
            <FontAwesomeIcon
              icon={faPuzzlePiece}
              className="text-2xl text-slate-300"
            />
            <p className="font-semibold text-slate-600">
              No add-ons granted or attached to this tenant
            </p>
            <p className="text-[11px] text-slate-400">
              Click &ldquo;Grant Add-On&rdquo; above to provision quota packs or modular features.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Add-On Package</th>
                  <th className="py-2.5 px-3">Type &amp; Origin</th>
                  <th className="py-2.5 px-3">Quantity</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Active Period</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {addOns.map((item) => {
                  const id = item.id || item.tenantAddOnId;
                  const name =
                    item.name || item.addOn?.name || item.addOnName || 'Add-On';
                  const key = item.key || item.addOn?.key || '';
                  const typeRaw = item.type || item.addOn?.type || 'RECURRING';
                  const typeLabel = getTypeLabel({ type: typeRaw });
                  const status = item.status || 'ACTIVE';
                  const isActive = String(status).toUpperCase() === 'ACTIVE';
                  const isAdminGrant = item.source === 'ADMIN_GRANT';
                  const isPurchase = item.source === 'PURCHASE';
                  const isConfirmingRevoke = revokingId === id;

                  const entitlementLabel = item.addOn?.entitlementLabel;
                  const entitlementVal = item.addOn?.entitlementValue;
                  const entitlementUnit = item.addOn?.entitlementUnit;

                  return (
                    <React.Fragment key={id}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-800">{name}</div>
                          <div className="flex items-center gap-2 mt-0.5">
                            {key && (
                              <span className="font-mono text-[10.5px] text-slate-400">
                                {key}
                              </span>
                            )}
                            {entitlementLabel && (
                              <span className="text-[11px] text-[#125FE2] font-medium">
                                • +{(entitlementVal || 1) * (item.quantity || 1)} {entitlementUnit || entitlementLabel}
                              </span>
                            )}
                          </div>
                          {item.reason && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Note: {item.reason}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            <ToneBadge tone={isAdminGrant ? 'blue' : 'slate'} dot={false}>
                              {isAdminGrant ? 'Admin Grant' : 'Tenant Purchased'}
                            </ToneBadge>
                            <span className="text-[10px] text-slate-400 font-medium">
                              {typeLabel}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-slate-800">
                          ×{item.quantity ?? 1}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <ToneBadge tone={getStatusTone(status)}>
                            {status}
                          </ToneBadge>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap text-[11px] text-slate-500 tnum">
                          <div>
                            Granted:{' '}
                            {formatDate(item.startsAt || item.grantedAt || item.createdAt)}
                          </div>
                          <div>
                            Expires:{' '}
                            {item.expiresAt ? (
                              formatDateTime(item.expiresAt)
                            ) : (
                              <span className="text-slate-400 font-normal">Until Revoked</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isActive ? (
                            isAdminGrant ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setRevokingId(isConfirmingRevoke ? null : id);
                                  setRevokeReason('');
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                              >
                                <FontAwesomeIcon
                                  icon={faBan}
                                  className="text-[10px]"
                                />
                                <span>Revoke</span>
                              </button>
                            ) : isPurchase ? (
                              <span
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-medium"
                                title="Tenant-purchased add-on. Managed automatically via tenant billing portal."
                              >
                                <FontAwesomeIcon icon={faReceipt} className="text-[10px] text-slate-400" />
                                <span>Paid Plan Add-On</span>
                              </span>
                            ) : null
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>

                      {isConfirmingRevoke && (
                        <tr className="bg-rose-50/70 border-y border-rose-200/80">
                          <td colSpan={6} className="p-3">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                                <span className="text-xs font-bold text-rose-900 whitespace-nowrap flex items-center gap-1.5">
                                  <FontAwesomeIcon icon={faShieldAlt} className="text-rose-600" />
                                  Confirm Revocation:
                                </span>
                                <input
                                  type="text"
                                  value={revokeReason}
                                  onChange={(e) => setRevokeReason(e.target.value)}
                                  placeholder="Reason for revoking grant (logged for audit)..."
                                  className="h-8 px-2.5 rounded-lg border border-rose-200 bg-white text-xs text-slate-800 flex-1 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setRevokingId(null)}
                                  className="btn-secondary h-8 px-3 text-xs rounded-lg"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={revokeLoading}
                                  onClick={() => handleConfirmRevoke(id, name)}
                                  className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors shadow-xs"
                                >
                                  <FontAwesomeIcon
                                    icon={revokeLoading ? faSyncAlt : faBan}
                                    className={revokeLoading ? 'animate-spin' : ''}
                                  />
                                  <span>
                                    {revokeLoading ? 'Revoking...' : 'Confirm Revoke'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default SubAddOnsView;