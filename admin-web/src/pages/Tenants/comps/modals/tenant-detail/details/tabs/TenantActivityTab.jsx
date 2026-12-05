// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantActivityTab.jsx (do not remove this comment)
import React, { useState, useEffect, useCallback } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faHistory,
  faSearch,
  faFilter,
  faSyncAlt,
  faUserShield,
  faUser,
  faRobot,
  faClock,
  faChevronLeft,
  faChevronRight,
  faChevronDown,
  faChevronUp,
  faInfoCircle,
  faExclamationTriangle,
  faShieldAlt,
  faTag,
  faLaptopCode,
} from "@fortawesome/free-solid-svg-icons";
import { ToneBadge } from '../../../../TenantBadges';
import { formatDateTime } from '../../../../../tenant.constants';
import { useTabFeedback, TabFeedbackBanner } from '../../TenantDetailModal';
import { getTenantAuditLogs } from '../../../../../../../api/tenants';

const CARD_SHELL =
  "p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]";

const MODULE_OPTIONS = [
  { value: "", label: "All Modules" },
  { value: "TENANTS", label: "Tenants" },
  { value: "SUBSCRIPTIONS", label: "Subscriptions" },
  { value: "AUTH", label: "Authentication" },
  { value: "USERS", label: "Team & Agents" },
  { value: "BILLING", label: "Billing & Invoices" },
];

const getActorIcon = (actorType) => {
  switch (actorType) {
    case "SUPERADMIN":
      return faUserShield;
    case "SYSTEM":
      return faRobot;
    default:
      return faUser;
  }
};

const getActorTone = (actorType) => {
  switch (actorType) {
    case "SUPERADMIN":
      return "blue";
    case "SYSTEM":
      return "slate";
    case "TENANT_OWNER":
      return "emerald";
    default:
      return "slate";
  }
};

const getActionTone = (action = "") => {
  if (
    action.includes("BLOCKED") ||
    action.includes("DELETED") ||
    action.includes("REVOKED") ||
    action.includes("CANCELLED") ||
    action.includes("DEACTIVATED")
  ) {
    return "rose";
  }
  if (
    action.includes("CREATED") ||
    action.includes("ASSIGNED") ||
    action.includes("UNBLOCKED") ||
    action.includes("REACTIVATED") ||
    action.includes("GRANTED")
  ) {
    return "emerald";
  }
  if (
    action.includes("UPDATED") ||
    action.includes("EXTENDED") ||
    action.includes("MIGRATED")
  ) {
    return "blue";
  }
  return "slate";
};

const TenantActivityTab = ({ tenant, notify }) => {
  const { push, banner, dismiss } = useTabFeedback(notify);

  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filters
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [expandedLogId, setExpandedLogId] = useState(null);

  const fetchLogs = useCallback(
    async (pageToLoad = 1) => {
      if (!tenant?.id) return;
      setLoading(true);
      setError(null);

      try {
        const params = {
          page: pageToLoad,
          limit: 15,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(moduleFilter ? { module: moduleFilter } : {}),
        };

        const res = await getTenantAuditLogs(tenant.id, params);
        if (res?.success && res.data) {
          setLogs(res.data.logs || []);
          setPagination(
            res.data.pagination || {
              total: (res.data.logs || []).length,
              page: pageToLoad,
              limit: 15,
              totalPages: 1,
            },
          );
        } else {
          setError(res?.message || "Failed to fetch activity logs.");
        }
      } catch (err) {
        const msg =
          err?.response?.data?.message ||
          err?.message ||
          "Failed to load tenant audit logs.";
        setError(msg);
        push("error", msg);
      } finally {
        setLoading(false);
      }
    },
    [tenant?.id, search, moduleFilter, push],
  );

  useEffect(() => {
    fetchLogs(1);
  }, [fetchLogs]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchLogs(1);
  };

  const toggleExpand = (logId) => {
    setExpandedLogId((prev) => (prev === logId ? null : logId));
  };

  return (
    <div className="space-y-4">
      <TabFeedbackBanner banner={banner} onDismiss={dismiss} />

      {/* Header & Filter Controls */}
      <div className={`${CARD_SHELL} space-y-3`}>
        <div className="flex items-center justify-between flex-wrap gap-3 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
              <FontAwesomeIcon icon={faHistory} className="text-sm" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Tenant Audit &amp; Activity Timeline
              </h4>
              <p className="text-xs text-slate-500">
                Immutable 90-day governance log of superadmin, owner, and system
                actions.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchLogs(pagination.page)}
            disabled={loading}
            className="btn-secondary h-8 px-3 text-xs gap-1.5 rounded-xl"
            title="Refresh logs"
          >
            <FontAwesomeIcon
              icon={faSyncAlt}
              className={`text-xs ${loading ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>

        {/* Filter Toolbar */}
        <form
          onSubmit={handleSearchSubmit}
          className="flex items-center gap-2.5 flex-wrap"
        >
          <div className="relative flex-1 min-w-[200px]">
            <FontAwesomeIcon
              icon={faSearch}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action or description..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
            />
          </div>

          <div className="min-w-[140px]">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
            >
              {MODULE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <FontAwesomeIcon icon={faFilter} className="text-xs" />
            <span>Apply</span>
          </button>
        </form>
      </div>

      {/* Error Notice */}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FontAwesomeIcon
              icon={faExclamationTriangle}
              className="shrink-0"
            />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchLogs(pagination.page)}
            className="text-rose-800 font-bold hover:underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Log Entries List */}
      <div className={`${CARD_SHELL} space-y-2 p-3`}>
        {loading && logs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-2">
            <FontAwesomeIcon
              icon={faSyncAlt}
              className="animate-spin text-lg text-[#125FE2]"
            />
            <span>Loading audit timeline...</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-2">
            <FontAwesomeIcon
              icon={faHistory}
              className="text-2xl text-slate-300"
            />
            <span className="font-semibold text-slate-600">
              No audit logs recorded
            </span>
            <span className="text-[11px] text-slate-400 max-w-sm">
              Actions performed on this tenant (plan changes, credentials,
              profile updates, account blocks) will appear here.
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {logs.map((log) => {
              const isExpanded = expandedLogId === log.id;
              const hasMetadata =
                log.metadata &&
                typeof log.metadata === "object" &&
                Object.keys(log.metadata).length > 0;

              return (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200/70 bg-[#F8FAFC]/60 hover:bg-[#F8FAFC] transition-all p-3 space-y-2"
                >
                  <div className="flex items-start justify-between flex-wrap gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0 mt-0.5 shadow-xs">
                        <FontAwesomeIcon
                          icon={getActorIcon(log.actorType)}
                          className="text-[11px]"
                        />
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <ToneBadge tone={getActionTone(log.action)}>
                            {log.action}
                          </ToneBadge>
                          <ToneBadge
                            tone={getActorTone(log.actorType)}
                            dot={false}
                          >
                            {log.actorName || log.actorType}
                          </ToneBadge>
                          {log.module && (
                            <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider">
                              • {log.module}
                            </span>
                          )}
                        </div>

                        <p className="text-xs font-semibold text-slate-800 break-words pt-0.5">
                          {log.description || "Action performed."}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-medium text-slate-400 tnum flex items-center gap-1">
                        <FontAwesomeIcon
                          icon={faClock}
                          className="text-[10px]"
                        />
                        {formatDateTime(log.createdAt)}
                      </span>

                      {hasMetadata && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(log.id)}
                          className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-[10px] transition-colors"
                          title={
                            isExpanded ? "Collapse payload" : "Expand payload"
                          }
                        >
                          <FontAwesomeIcon
                            icon={isExpanded ? faChevronUp : faChevronDown}
                          />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Metadata Payload Viewer */}
                  {isExpanded && hasMetadata && (
                    <div className="pt-2 border-t border-slate-200/60 mt-2">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                        <FontAwesomeIcon
                          icon={faLaptopCode}
                          className="text-[10px]"
                        />
                        Event Metadata &amp; Diff
                      </div>
                      <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-48 scrollbar-thin">
                        {JSON.stringify(log.metadata, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Footer */}
        {pagination.totalPages > 1 && (
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing Page {pagination.page} of {pagination.totalPages} (
              {pagination.total} total logs)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={pagination.page <= 1 || loading}
                onClick={() => fetchLogs(pagination.page - 1)}
                className="btn-secondary h-7 px-2.5 text-xs rounded-lg disabled:opacity-40"
              >
                <FontAwesomeIcon icon={faChevronLeft} className="text-[10px]" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => fetchLogs(pagination.page + 1)}
                className="btn-secondary h-7 px-2.5 text-xs rounded-lg disabled:opacity-40"
              >
                <span>Next</span>
                <FontAwesomeIcon
                  icon={faChevronRight}
                  className="text-[10px]"
                />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TenantActivityTab;
