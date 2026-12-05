// admin-web/src/pages/Tenants/comps/modals/tabs/subscription/SubLimitsOverridesView.jsx (do not remove this comment)
import React, { useState, useEffect, useMemo } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faSlidersH,
  faSyncAlt,
  faSave,
  faUndo,
  faTrashAlt,
  faCheckCircle,
  faBan,
  faInfinity,
  faSearch,
  faExclamationTriangle,
  faInfoCircle,
  faLayerGroup,
} from '@fortawesome/free-solid-svg-icons';
import { ToneBadge } from '../../../../TenantBadges';
import {
  getPlansRegistry,
  updateSubscriptionLimits,
} from '../../../../../../../api/subscriptions';

const CARD_SHELL =
  'p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]';

const CATEGORY_LABELS = {
  TEAM: 'Team & Seats',
  AUDIENCE: 'Audience & Contacts',
  AUTOMATION: 'Automation & Flows',
  MESSAGING: 'Messaging & Broadcasts',
  STORAGE: 'Storage & Media',
  API: 'API & Webhooks',
  AI: 'AI & Copilot',
  CALLING: 'Voice & Calling',
  CHANNELS: 'Channels',
  INTEGRATIONS: 'Integrations',
  FEATURES: 'Platform Features',
  OTHER: 'Other Entitlements',
};

const USAGE_KEY_MAP = {
  MAX_AGENTS: ['agentCount', 'agents', 'totalAgents'],
  MAX_CONTACTS: ['contactCount', 'contacts'],
  MAX_BROADCASTS_PER_MONTH: ['broadcastsCount', 'broadcasts'],
  MAX_TEMPLATES: ['templatesCount', 'templates'],
  MAX_AUTOMATION_FLOWS: ['automationFlowsCount', 'automationFlows', 'flows'],
  MAX_STORAGE_MB: ['storageUsedMb', 'storageMb'],
  STORAGE_MB: ['storageUsedMb', 'storageMb'],
};

const inferType = (val) => {
  if (typeof val === 'boolean') return 'BOOLEAN';
  if (Array.isArray(val)) return 'STRING_ARRAY';
  return 'INT';
};

const humanizeKey = (key = '') =>
  key
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const unwrapEntitlementValue = (entry) => {
  if (entry && typeof entry === 'object' && !Array.isArray(entry) && 'value' in entry) {
    return entry.value;
  }
  return entry;
};

const getEntitlementEntry = (entitlements = {}, key) => {
  if (!entitlements || typeof entitlements !== 'object') return undefined;
  if (entitlements[key] !== undefined) return entitlements[key];
  const lower = String(key).toLowerCase();
  for (const k of Object.keys(entitlements)) {
    if (k.toLowerCase() === lower) return entitlements[k];
  }
  return undefined;
};

const normalizeRegistry = (rawRegistry, entitlements = {}, overrides = {}) => {
  const map = new Map();

  const ingestItem = (key, item = {}) => {
    if (!key) return;
    const rawSample =
      overrides[key] !== undefined ? overrides[key] : getEntitlementEntry(entitlements, key);
    const sampleVal = unwrapEntitlementValue(rawSample);
    map.set(key, {
      key,
      label: item.label || item.name || humanizeKey(key),
      description: item.description || '',
      category: item.category || 'OTHER',
      type: item.type || inferType(sampleVal),
      unit: item.unit || null,
      options: Array.isArray(item.options) ? item.options : null,
    });
  };

  const source =
    rawRegistry?.registry ||
    rawRegistry?.entitlements ||
    rawRegistry ||
    null;

  if (Array.isArray(source)) {
    source.forEach((entry) => ingestItem(entry.key || entry.code, entry));
  } else if (source && typeof source === 'object') {
    Object.entries(source).forEach(([k, v]) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        ingestItem(v.key || k, v);
      } else {
        ingestItem(k, { defaultValue: v });
      }
    });
  }

  // Ensure any keys present in tenant entitlements or custom overrides are also included
  Object.keys({ ...entitlements, ...overrides }).forEach((key) => {
    if (!map.has(key)) {
      ingestItem(key, {});
    }
  });

  return Array.from(map.values());
};

const resolveUsageForKey = (key, usage = {}) => {
  if (!usage || typeof usage !== 'object') return null;
  const unwrapUsed = (v) => {
    if (v && typeof v === 'object' && !Array.isArray(v) && 'used' in v) return v.used;
    return v;
  };
  const bucket = usage.entitlements;
  if (bucket && typeof bucket === 'object') {
    if (bucket[key] !== undefined) return unwrapUsed(bucket[key]);
    const candidates = USAGE_KEY_MAP[key] || [];
    for (const field of candidates) {
      if (bucket[field] !== undefined) return unwrapUsed(bucket[field]);
    }
    const lower = String(key).toLowerCase();
    for (const bk of Object.keys(bucket)) {
      if (bk.toLowerCase() === lower) return unwrapUsed(bucket[bk]);
    }
  }
  if (usage[key] !== undefined) return unwrapUsed(usage[key]);
  const candidates = USAGE_KEY_MAP[key] || [];
  for (const field of candidates) {
    if (usage[field] !== undefined) return unwrapUsed(usage[field]);
  }
  return null;
};

const formatEntitlementValue = (val, type) => {
  const unwrapped = unwrapEntitlementValue(val);
  if (unwrapped === undefined || unwrapped === null) return '—';
  if (type === 'BOOLEAN') return unwrapped === true ? 'Enabled' : 'Disabled';
  if (type === 'STRING_ARRAY') {
    return Array.isArray(unwrapped) && unwrapped.length > 0 ? unwrapped.join(', ') : 'None';
  }
  const n = Number(unwrapped);
  if (n === -1) return 'Unlimited';
  if (n === 0) return '0 (Blocked)';
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString();
};

const SubLimitsOverridesView = ({
  tenantId,
  subscription = {},
  entitlements = {},
  usage = {},
  onUpdated,
  notify,
}) => {
  const existingOverrides = useMemo(
    () => subscription?.customLimitsOverride || {},
    [subscription?.customLimitsOverride]
  );

  const [registryRaw, setRegistryRaw] = useState(null);
  const [loadingRegistry, setLoadingRegistry] = useState(false);

  const [draftOverrides, setDraftOverrides] = useState({ ...existingOverrides });
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showOverriddenOnly, setShowOverriddenOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setDraftOverrides({ ...(subscription?.customLimitsOverride || {}) });
  }, [subscription?.customLimitsOverride]);

  useEffect(() => {
    let mounted = true;
    const loadRegistry = async () => {
      setLoadingRegistry(true);
      try {
        const res = await getPlansRegistry();
        if (mounted && res?.success) {
          setRegistryRaw(res.data);
        }
      } catch {
        // Fallback to keys from entitlements if registry endpoint fails
      } finally {
        if (mounted) setLoadingRegistry(false);
      }
    };
    loadRegistry();
    return () => {
      mounted = false;
    };
  }, []);

  const registryItems = useMemo(
    () => normalizeRegistry(registryRaw, entitlements, draftOverrides),
    [registryRaw, entitlements, draftOverrides]
  );

  const categories = useMemo(() => {
    const set = new Set(registryItems.map((i) => i.category));
    return ['ALL', ...Array.from(set)];
  }, [registryItems]);

  const filteredItems = useMemo(() => {
    return registryItems.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false;
      }
      const hasOverride = draftOverrides[item.key] !== undefined;
      if (showOverriddenOnly && !hasOverride) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          item.key.toLowerCase().includes(q) ||
          item.label.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [registryItems, categoryFilter, showOverriddenOnly, search, draftOverrides]);

  const isDirty = useMemo(() => {
    return JSON.stringify(draftOverrides) !== JSON.stringify(existingOverrides);
  }, [draftOverrides, existingOverrides]);

  const activeOverrideCount = Object.keys(draftOverrides).length;

  const handleSetOverride = (key, value) => {
    setDraftOverrides((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleRemoveOverride = (key) => {
    setDraftOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleResetChanges = () => {
    setDraftOverrides({ ...existingOverrides });
    setError(null);
  };

  const handleClearAllOverrides = () => {
    setDraftOverrides({});
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!tenantId) return;
    setSaving(true);
    setError(null);

    try {
      const payload = {
        limits: draftOverrides,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      };
      const res = await updateSubscriptionLimits(tenantId, payload);
      if (res?.success) {
        setReason('');
        if (typeof onUpdated === 'function') {
          await onUpdated('Custom entitlement overrides saved successfully.');
        } else {
          notify?.('success', 'Custom entitlement overrides saved.');
        }
      } else {
        const msg = res?.message || 'Failed to update limits overrides.';
        setError(msg);
        notify?.('error', msg);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to update limits overrides.';
      setError(msg);
      notify?.('error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {/* Header & Filter Bar */}
      <div className={`${CARD_SHELL} space-y-3`}>
        <div className="flex items-center justify-between flex-wrap gap-3 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
              <FontAwesomeIcon icon={faSlidersH} className="text-sm" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  Entitlements, Quotas &amp; Custom Overrides
                </h4>
                <ToneBadge
                  tone={activeOverrideCount > 0 ? 'amber' : 'slate'}
                  dot={activeOverrideCount > 0}
                >
                  {activeOverrideCount} Active Override
                  {activeOverrideCount === 1 ? '' : 's'}
                </ToneBadge>
              </div>
              <p className="text-xs text-slate-500">
                Compare effective limits against live usage and configure per-tenant custom quota overrides.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeOverrideCount > 0 && (
              <button
                type="button"
                onClick={handleClearAllOverrides}
                className="btn-secondary h-8 px-3 text-xs text-rose-600 hover:text-rose-700 rounded-xl gap-1.5"
              >
                <FontAwesomeIcon icon={faTrashAlt} className="text-[11px]" />
                <span>Clear All Overrides</span>
              </button>
            )}
            {isDirty && (
              <button
                type="button"
                onClick={handleResetChanges}
                className="btn-secondary h-8 px-3 text-xs rounded-xl gap-1.5"
              >
                <FontAwesomeIcon icon={faUndo} className="text-[11px]" />
                <span>Discard Draft</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Category Filter Toolbar */}
        <div className="flex items-center justify-between flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <FontAwesomeIcon
              icon={faSearch}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search entitlement key or name..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL'
                  ? 'All Categories'
                  : CATEGORY_LABELS[cat] || cat}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <input
              type="checkbox"
              checked={showOverriddenOnly}
              onChange={(e) => setShowOverriddenOnly(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-[#125FE2] focus:ring-[#125FE2]"
            />
            <span>Overridden only</span>
          </label>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
          <FontAwesomeIcon icon={faExclamationTriangle} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Entitlements Table */}
      <div className={`${CARD_SHELL} p-0 overflow-hidden`}>
        {loadingRegistry && registryItems.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
            <FontAwesomeIcon
              icon={faSyncAlt}
              className="animate-spin text-base text-[#125FE2]"
            />
            <span>Loading entitlement registry...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 space-y-1">
            <FontAwesomeIcon
              icon={faLayerGroup}
              className="text-xl text-slate-300"
            />
            <p className="font-semibold text-slate-600">
              No matching entitlements found
            </p>
            <p>Try clearing your search or category filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50/95 sticky top-0 z-10 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Entitlement</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Live Usage</th>
                  <th className="py-2.5 px-3">Effective Limit</th>
                  <th className="py-2.5 px-4 w-[320px]">
                    Custom Override Editor
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item) => {
                  const hasOverride = draftOverrides[item.key] !== undefined;
                  const overrideVal = draftOverrides[item.key];
                  const effectiveRaw = hasOverride
                    ? overrideVal
                    : getEntitlementEntry(entitlements, item.key);
                  const effectiveVal = unwrapEntitlementValue(effectiveRaw);
                  const currentUsage = resolveUsageForKey(item.key, usage);

                  return (
                    <tr
                      key={item.key}
                      className={
                        hasOverride
                          ? 'bg-amber-50/35 hover:bg-amber-50/60 transition-colors'
                          : 'hover:bg-slate-50/70 transition-colors'
                      }
                    >
                      {/* Name & Key */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <span>{item.label}</span>
                          {hasOverride && (
                            <ToneBadge tone="amber" dot={false}>
                              Overridden
                            </ToneBadge>
                          )}
                        </div>
                        <div className="font-mono text-[10.5px] text-slate-400 mt-0.5">
                          {item.key}
                        </div>
                        {item.description && (
                          <div className="text-[11px] text-slate-500 mt-0.5 max-w-xs">
                            {item.description}
                          </div>
                        )}
                      </td>

                      {/* Category */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <ToneBadge tone="slate" dot={false}>
                          {CATEGORY_LABELS[item.category] || item.category}
                        </ToneBadge>
                      </td>

                      {/* Usage */}
                      <td className="py-3 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {(() => {
                          if (currentUsage === null || currentUsage === undefined) return '—';
                          const n = Number(unwrapEntitlementValue(currentUsage));
                          if (!Number.isFinite(n)) return '—';
                          return n.toLocaleString();
                        })()}
                      </td>

                      {/* Effective Limit */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`font-semibold tnum ${
                            hasOverride ? 'text-amber-800' : 'text-slate-800'
                          }`}
                        >
                          {formatEntitlementValue(effectiveVal, item.type)}
                        </span>
                      </td>

                      {/* Custom Override Control */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          {item.type === 'BOOLEAN' ? (
                            <select
                              value={
                                hasOverride ? String(Boolean(overrideVal)) : ''
                              }
                              onChange={(e) => {
                                if (e.target.value === '') {
                                  handleRemoveOverride(item.key);
                                } else {
                                  handleSetOverride(
                                    item.key,
                                    e.target.value === 'true'
                                  );
                                }
                              }}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 flex-1"
                            >
                              <option value="">Use Plan Default</option>
                              <option value="true">Force Enabled (true)</option>
                              <option value="false">
                                Force Disabled (false)
                              </option>
                            </select>
                          ) : item.type === 'STRING_ARRAY' ? (
                            <input
                              type="text"
                              value={
                                hasOverride && Array.isArray(overrideVal)
                                  ? overrideVal.join(', ')
                                  : ''
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (!raw.trim()) {
                                  handleRemoveOverride(item.key);
                                } else {
                                  handleSetOverride(
                                    item.key,
                                    raw
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean)
                                  );
                                }
                              }}
                              placeholder="Comma-separated values (or empty for default)"
                              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-800 flex-1"
                            />
                          ) : (
                            <div className="flex items-center gap-1.5 flex-1">
                              <input
                                type="number"
                                min="-1"
                                value={hasOverride ? overrideVal : ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === '') {
                                    handleRemoveOverride(item.key);
                                  } else {
                                    const parsed = parseInt(val, 10);
                                    if (!Number.isNaN(parsed)) {
                                      handleSetOverride(item.key, parsed);
                                    }
                                  }
                                }}
                                placeholder="Plan default"
                                className="w-28 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-800"
                              />
                              <button
                                type="button"
                                onClick={() => handleSetOverride(item.key, -1)}
                                className={`h-8 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                  hasOverride && Number(overrideVal) === -1
                                    ? 'bg-[#125FE2] text-white border-[#125FE2]'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                                title="Set Unlimited (-1)"
                              >
                                <FontAwesomeIcon
                                  icon={faInfinity}
                                  className="text-[10px]"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetOverride(item.key, 0)}
                                className={`h-8 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                  hasOverride && Number(overrideVal) === 0
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                                title="Block / Set 0"
                              >
                                <FontAwesomeIcon
                                  icon={faBan}
                                  className="text-[10px]"
                                />
                              </button>
                            </div>
                          )}

                          {hasOverride && (
                            <button
                              type="button"
                              onClick={() => handleRemoveOverride(item.key)}
                              className="h-8 px-2 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 text-[11px] transition-colors"
                              title="Reset to Plan Default"
                            >
                              <FontAwesomeIcon icon={faUndo} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Save Bar */}
      <div
        className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}
      >
        <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
          <FontAwesomeIcon
            icon={faInfoCircle}
            className="text-slate-400 text-xs shrink-0"
          />
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Audit reason for limit overrides (optional)..."
            className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
          />
        </div>

        <button
          type="submit"
          disabled={!isDirty || saving}
          className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors shadow-sm disabled:opacity-40"
        >
          <FontAwesomeIcon
            icon={saving ? faSyncAlt : faSave}
            className={`text-xs ${saving ? 'animate-spin' : ''}`}
          />
          <span>
            {saving ? 'Saving Overrides...' : 'Save Limit Overrides'}
          </span>
        </button>
      </div>
    </form>
  );
};

export default SubLimitsOverridesView;
