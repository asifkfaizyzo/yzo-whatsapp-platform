// admin-web/src/pages/Tenants/comps/modals/tabs/subscription/SubAddOnsView.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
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
} from '@fortawesome/free-solid-svg-icons';
import { ToneBadge } from '../../../TenantBadges';
import { formatDate, formatDateTime } from '../../../../tenant.constants';
import { getAddOnsCatalog } from '../../../../../../api/tenants';
import {
  grantTenantAddOn,
  revokeTenantAddOn,
} from '../../../../../../api/subscriptions';

const CARD_SHELL =
  'p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]';

const formatInr = (paise) => {
  if (paise === null || paise === undefined) return '—';
  return `₹${(Number(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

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

const SubAddOnsView = ({
  tenantId,
  addOns = [],
  onUpdated,
  notify,
}) => {
  // Grant Panel State
  const [showGrantPanel, setShowGrantPanel] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [selectedAddOnId, setSelectedAddOnId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [expiresAt, setExpiresAt] = useState('');
  const [grantReason, setGrantReason] = useState('');
  const [granting, setGranting] = useState(false);
  const [grantError, setGrantError] = useState(null);

  // Revoke Inline State
  const [revokingId, setRevokingId] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeLoading, setRevokeLoading] = useState(false);

  useEffect(() => {
    if (!showGrantPanel) return;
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
          setSelectedAddOnId((prev) => prev || list[0]?.id || '');
        }
      } catch {
        if (mounted) {
          setCatalog([]);
        }
      } finally {
        if (mounted) setLoadingCatalog(false);
      }
    };
    loadCatalog();
    return () => {
      mounted = false;
    };
  }, [showGrantPanel]);

  const selectedCatalogAddOn = catalog.find((a) => a.id === selectedAddOnId);
  const isOneTimeTopup =
    selectedCatalogAddOn?.type === 'ONE_TIME_TOPUP' ||
    selectedCatalogAddOn?.billingType === 'ONE_TIME_TOPUP';

  const isCatalogEmpty = !loadingCatalog && catalog.length === 0;

  const handleGrantSubmit = async (e) => {
    e.preventDefault();
    if (!tenantId) return;
    setGrantError(null);

    if (!selectedAddOnId) {
      setGrantError('No add-on catalog items configured yet.');
      return;
    }

    const parsedQty = parseInt(quantity, 10);
    if (Number.isNaN(parsedQty) || parsedQty < 1 || parsedQty > 1000) {
      setGrantError('Quantity must be between 1 and 1000.');
      return;
    }

    setGranting(true);
    try {
      const payload = {
        addOnId: selectedAddOnId,
        quantity: parsedQty,
      };
      if (!isOneTimeTopup && expiresAt) {
        const d = new Date(expiresAt);
        if (Number.isNaN(d.getTime())) {
          setGrantError('Expiry date is invalid.');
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
        setExpiresAt('');
        setGrantReason('');
        if (typeof onUpdated === 'function') {
          await onUpdated('Add-on granted to workspace.');
        } else {
          notify?.('success', 'Add-on granted to workspace.');
        }
      } else {
        const msg = res?.message || 'Failed to grant add-on.';
        setGrantError(msg);
      }
    } catch (err) {
      setGrantError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to grant add-on.'
      );
    } finally {
      setGranting(false);
    }
  };

  const handleConfirmRevoke = async (tenantAddOnId) => {
    if (!tenantId || !tenantAddOnId) return;
    setRevokeLoading(true);

    try {
      const payload = revokeReason.trim()
        ? { reason: revokeReason.trim() }
        : {};
      const res = await revokeTenantAddOn(tenantId, tenantAddOnId, payload);
      if (res?.success) {
        setRevokingId(null);
        setRevokeReason('');
        if (typeof onUpdated === 'function') {
          await onUpdated('Add-on revoked successfully.');
        } else {
          notify?.('success', 'Add-on revoked.');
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

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faPuzzlePiece} className="text-sm" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900">
                Workspace Add-Ons &amp; Quota Packs
              </h4>
              <ToneBadge tone={addOns.length > 0 ? 'blue' : 'slate'} dot={false}>
                {addOns.length} Total
              </ToneBadge>
            </div>
            <p className="text-xs text-slate-500">
              View active add-on subscriptions, grant complimentary quota packs, or revoke existing add-ons.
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

      {/* Inline Grant Add-On Panel */}
      {showGrantPanel && (
        <form
          onSubmit={handleGrantSubmit}
          className={`${CARD_SHELL} border-[#125FE2]/30 bg-[#125FE2]/[0.02] space-y-4`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-200/70">
            <div>
              <h5 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Grant Add-On Package to Tenant
              </h5>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Immediately provisions add-on entitlements to this workspace.
              </p>
            </div>
            {selectedCatalogAddOn?.type && (
              <ToneBadge tone="blue" dot={false}>
                Type: {selectedCatalogAddOn.type}
              </ToneBadge>
            )}
          </div>

          {grantError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
              <FontAwesomeIcon icon={faExclamationTriangle} className="shrink-0" />
              <span>{grantError}</span>
            </div>
          )}

          {isCatalogEmpty ? (
            <div className="py-8 text-center space-y-1.5 rounded-xl bg-white border border-dashed border-slate-200">
              <FontAwesomeIcon icon={faPuzzlePiece} className="text-2xl text-slate-300" />
              <p className="text-xs font-semibold text-slate-600">
                No add-on catalog items configured yet.
              </p>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                The dedicated Add-Ons catalog module is not configured yet. Active grants for this tenant are still listed below.
              </p>
            </div>
          ) : (
            <>
              <div
                className={`grid grid-cols-1 ${
                  isOneTimeTopup ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                } gap-3`}
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Add-On <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedAddOnId}
                    onChange={(e) => setSelectedAddOnId(e.target.value)}
                    disabled={loadingCatalog || isCatalogEmpty}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                    required
                  >
                    {loadingCatalog ? (
                      <option value="">Loading catalog...</option>
                    ) : (
                      catalog.map((addon) => (
                        <option key={addon.id} value={addon.id}>
                          {addon.name}{' '}
                          {addon.pricePaise !== undefined
                            ? `(${formatInr(addon.pricePaise)})`
                            : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity (1 – 1000) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                    required
                  />
                </div>

                {!isOneTimeTopup && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Expires At (Optional)
                    </label>
                    <input
                      type="date"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                    />
                  </div>
                )}
              </div>

              {isOneTimeTopup && (
                <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] text-slate-600 flex items-center gap-2">
                  <FontAwesomeIcon icon={faInfoCircle} className="text-slate-400" />
                  <span>
                    This add-on is a <strong>ONE_TIME_TOPUP</strong> and does not use an expiration date.
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Grant Reason / Notes (Optional)
                </label>
                <input
                  type="text"
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="e.g. Complimentary extra agent pack for Q3 campaign"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                />
              </div>
            </>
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
              <span>{granting ? 'Granting...' : 'Confirm Grant Add-On'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Active & Historical Add-Ons Table */}
      <div className={`${CARD_SHELL} p-0 overflow-hidden`}>
        {addOns.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 space-y-1.5">
            <FontAwesomeIcon
              icon={faPuzzlePiece}
              className="text-2xl text-slate-300"
            />
            <p className="font-semibold text-slate-600">
              No add-ons attached to this tenant
            </p>
            <p className="text-[11px] text-slate-400">
              Use &ldquo;Grant Add-On&rdquo; above to assign additional quota packs or feature add-ons.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Add-On Package</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Qty</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Granted / Expires</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {addOns.map((item) => {
                  const id = item.id || item.tenantAddOnId;
                  const name =
                    item.name || item.addOn?.name || item.addOnName || 'Add-On';
                  const code = item.code || item.addOn?.code || '';
                  const type =
                    item.type || item.addOn?.type || 'RECURRING';
                  const status = item.status || 'ACTIVE';
                  const isActive = String(status).toUpperCase() === 'ACTIVE';
                  const isConfirmingRevoke = revokingId === id;

                  return (
                    <React.Fragment key={id}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-800">{name}</div>
                          {code && (
                            <div className="font-mono text-[10.5px] text-slate-400">
                              {code}
                            </div>
                          )}
                          {item.reason && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Note: {item.reason}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <ToneBadge tone="slate" dot={false}>
                            {type}
                          </ToneBadge>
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
                            {formatDate(item.grantedAt || item.createdAt)}
                          </div>
                          <div>
                            Expires:{' '}
                            {item.expiresAt
                              ? formatDateTime(item.expiresAt)
                              : 'Never / Period Bound'}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isActive ? (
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
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              —
                            </span>
                          )}
                        </td>
                      </tr>

                      {isConfirmingRevoke && (
                        <tr className="bg-rose-50/60">
                          <td colSpan={6} className="p-3">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                                <span className="text-xs font-bold text-rose-900 whitespace-nowrap">
                                  Confirm Revoke:
                                </span>
                                <input
                                  type="text"
                                  value={revokeReason}
                                  onChange={(e) =>
                                    setRevokeReason(e.target.value)
                                  }
                                  placeholder="Optional reason for revoking this add-on..."
                                  className="h-8 px-2.5 rounded-lg border border-rose-200 bg-white text-xs text-slate-800 flex-1"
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
                                  onClick={() => handleConfirmRevoke(id)}
                                  className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                                >
                                  <FontAwesomeIcon
                                    icon={revokeLoading ? faSyncAlt : faBan}
                                    className={
                                      revokeLoading ? 'animate-spin' : ''
                                    }
                                  />
                                  <span>
                                    {revokeLoading
                                      ? 'Revoking...'
                                      : 'Confirm Revoke'}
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
