// admin-web/src/pages/Tenants/comps/TenantsTable.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Building2,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { TABLE_CONFIG } from '../../../config/tableConfig';
import Pagination from '../../../components/common/Pagination';
import TableSkeleton from '../../../components/common/TableSkeleton';
import TableEmptyState from '../../../components/common/TableEmptyState';
import {
  AccountStatusBadge,
  OnboardingStatusBadge,
  PlanBadge,
} from './TenantBadges';
import ActionMenu from './ActionMenu';
import {
  getRelativeTime,
  formatDate,
  getOwnerFullName,
} from '../tenant.constants';

const COLUMNS = {
  slNo: { key: 'slNo', label: '#', width: 48, sortable: false, align: 'left' },
  organization: {
    key: 'organization',
    sortKey: 'tenantName',
    label: 'Organization',
    width: 265,
    sortable: true,
    align: 'left',
  },
  plan: {
    key: 'plan',
    label: 'Plan & Billing',
    width: 205,
    sortable: false,
    align: 'left',
  },
  status: {
    key: 'status',
    label: 'Status',
    width: 165,
    sortable: false,
    align: 'left',
  },
  activity: {
    key: 'activity',
    sortKey: 'lastLoginAt',
    label: 'Last Active',
    width: 155,
    sortable: true,
    align: 'left',
  },
  createdAt: {
    key: 'createdAt',
    sortKey: 'createdAt',
    label: 'Created',
    width: 120,
    sortable: true,
    align: 'left',
  },
  actions: {
    key: 'actions',
    label: '',
    width: 60,
    sortable: false,
    align: 'center',
  },
};

const TenantsTable = ({
  tenants = [],
  loading = false,
  currentPage = 1,
  setCurrentPage,
  rowsPerPage = 10,
  totalItems = 0,
  sortConfig = { sortBy: 'createdAt', sortOrder: 'desc' },
  onSortChange,
  onRowClick,
  onEdit,
  onForceLogout,
  onBlock,
  onUnblock,
  onDelete,
  hasActiveFilters = false,
  onClearFilters,
}) => {
  const { heights } = TABLE_CONFIG;

  const [columnWidths, setColumnWidths] = useState(() => {
    const widths = {};
    Object.values(COLUMNS).forEach((col) => {
      widths[col.key] = col.width;
    });
    return widths;
  });
  const [resizing, setResizing] = useState(null);

  const handleMouseDown = (columnKey, e) => {
    e.preventDefault();
    e.stopPropagation();
    setResizing({
      column: columnKey,
      startX: e.clientX,
      startWidth: columnWidths[columnKey],
    });
  };

  useEffect(() => {
    if (!resizing) return;
    const handleMouseMove = (e) => {
      const diff = e.clientX - resizing.startX;
      const newWidth = Math.max(48, resizing.startWidth + diff);
      setColumnWidths((prev) => ({ ...prev, [resizing.column]: newWidth }));
    };
    const handleMouseUp = () => setResizing(null);

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizing]);

  const startIndex = (currentPage - 1) * rowsPerPage;
  const hasData = tenants.length > 0;
  const showTable = loading || hasData;
  const showEmptyState = !loading && !hasData;
  const showPagination = !loading && hasData;

  const renderHeaderCell = (colKey) => {
    const config = COLUMNS[colKey];
    const isSortable = config.sortable && config.sortKey;
    const isActive = isSortable && sortConfig?.sortBy === config.sortKey;
    const isAsc = isActive && sortConfig?.sortOrder === 'asc';
    const isDesc = isActive && sortConfig?.sortOrder === 'desc';
    const isResizingCol = resizing?.column === colKey;

    return (
      <th
        key={colKey}
        style={{ width: columnWidths[colKey], minWidth: 48 }}
        className={`relative group border-b border-slate-200/85 bg-[#F8FAFC]/95 backdrop-blur-[2px] ${
          config.align === 'center' ? 'text-center' : 'text-left'
        }`}
      >
        <div
          onClick={() => isSortable && onSortChange?.(config.sortKey)}
          className={`flex items-center h-10 px-4 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
            isActive ? 'text-[#125FE2]' : 'text-slate-600'
          } ${
            config.align === 'center' ? 'justify-center' : 'justify-between'
          } ${
            isSortable
              ? 'cursor-pointer select-none hover:text-slate-800'
              : ''
          }`}
        >
          <span>{config.label}</span>
          {isSortable && (
            <div
              className={`flex flex-col gap-0.5 ml-1.5 p-0.5 rounded transition-colors ${
                isActive ? 'bg-[#125FE2]/10' : 'group-hover:bg-slate-200/60'
              }`}
            >
              <ChevronUp
                size={10}
                strokeWidth={2.5}
                className={`transition-colors ${
                  isAsc ? 'text-[#125FE2]' : 'text-slate-500'
                }`}
              />
              <ChevronDown
                size={10}
                strokeWidth={2.5}
                className={`-mt-1 transition-colors ${
                  isDesc ? 'text-[#125FE2]' : 'text-slate-500'
                }`}
              />
            </div>
          )}
        </div>

        {colKey !== 'actions' && (
          <div
            onMouseDown={(e) => handleMouseDown(colKey, e)}
            className={`absolute right-0 top-2 bottom-2 cursor-col-resize transition-all ${
              isResizingCol
                ? 'w-[3px] bg-[#125FE2]'
                : 'w-[1px] bg-slate-200/70 hover:w-[3px] hover:bg-[#125FE2]/80'
            }`}
          />
        )}
      </th>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full">
      {showTable && (
        <div className="flex-1 min-h-0 overflow-auto">
          <table
            className="w-full border-collapse text-sm"
            style={{ minWidth: '860px' }}
          >
            <thead className="sticky top-0 z-10">
              <tr>
                {Object.keys(COLUMNS).map((colKey) => renderHeaderCell(colKey))}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100/90">
              {loading ? (
                <TableSkeleton
                  rows={rowsPerPage}
                  columns={Object.keys(COLUMNS).filter(
                    (k) => k !== 'slNo' && k !== 'actions'
                  )}
                />
              ) : (
                tenants.map((tenant, index) => {
                  const accountStatus = (
                    tenant.account?.status || 'ACTIVE'
                  ).toUpperCase();
                  const isDisabled =
                    accountStatus === 'BLOCKED' || accountStatus === 'DELETED';
                  const onboardingStatus = (
                    tenant.onboarding?.status || 'COMPLETED'
                  ).toUpperCase();
                  const activeAgents = tenant.counts?.activeAgents ?? 0;
                  const autopayStatus = tenant.autopay?.status;
                  const ownerName = getOwnerFullName(tenant);

                  return (
                    <tr
                      key={tenant.id || index}
                      onClick={() => onRowClick?.(tenant)}
                      style={{ height: `${heights.bodyRow}px` }}
                      className={`group transition-colors duration-150 cursor-pointer ${
                        isDisabled
                          ? 'bg-slate-50/60 opacity-75 hover:opacity-100 hover:bg-slate-100/70'
                          : 'bg-white hover:bg-[#125FE2]/[0.025]'
                      }`}
                    >
                      {/* # with Left Hover Indicator Bar */}
                      <td className="relative px-4 py-2 text-xs text-slate-400 font-medium tnum">
                        <span
                          className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full transition-opacity duration-150 ${
                            isDisabled ? 'bg-rose-400' : 'bg-[#125FE2]'
                          } opacity-0 group-hover:opacity-100`}
                        />
                        {startIndex + index + 1}
                      </td>

                      {/* Organization (Clean Typographic Hierarchy — No Fake PFP) */}
                      <td className="px-4 py-2">
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-[13px] text-slate-900 group-hover:text-[#125FE2] transition-colors truncate">
                              {tenant.tenantName || 'Unnamed Organization'}
                            </span>

                            {tenant.isEmailVerified && (
                              <CheckCircle2
                                size={13}
                                className="text-[#125FE2] shrink-0"
                                title="Verified Email"
                              />
                            )}

                            {tenant.username && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200/70 shrink-0">
                                @{tenant.username}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 text-[11.5px] text-slate-400 truncate mt-0.5">
                            <span className="truncate">
                              {tenant.email || '—'}
                            </span>
                            {ownerName &&
                              ownerName !== '—' &&
                              ownerName !== tenant.username && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-slate-400/90 truncate">
                                    {ownerName}
                                  </span>
                                </>
                              )}
                          </div>
                        </div>
                      </td>

                      {/* Plan & Billing */}
                      <td className="px-4 py-2">
                        <PlanBadge
                          subscription={tenant.subscription}
                          autopayStatus={autopayStatus}
                        />
                      </td>

                      {/* Status */}
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <AccountStatusBadge status={accountStatus} />
                          {onboardingStatus !== 'COMPLETED' && (
                            <OnboardingStatusBadge status={onboardingStatus} />
                          )}
                        </div>
                      </td>

                      {/* Last Active + Active Agents Pill */}
                      <td className="px-4 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-xs font-medium text-slate-700 leading-none tnum">
                            {getRelativeTime(tenant.lastLoginAt)}
                          </span>

                          <div className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md bg-slate-50 border border-slate-200/60">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                activeAgents > 0
                                  ? 'bg-emerald-500'
                                  : 'bg-slate-300'
                              }`}
                            />
                            <Users size={10} className="text-slate-400" />
                            <span className="text-[10.5px] font-medium text-slate-500 leading-none tnum">
                              {activeAgents} agent{activeAgents === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Created */}
                      <td className="px-4 py-2 text-xs text-slate-500 font-medium tnum">
                        {formatDate(tenant.createdAt)}
                      </td>

                      {/* Actions */}
                      <td
                        className="px-3 py-2 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ActionMenu
                          tenant={tenant}
                          onView={onRowClick}
                          onEdit={onEdit}
                          onForceLogout={onForceLogout}
                          onBlock={onBlock}
                          onUnblock={onUnblock}
                          onDelete={onDelete}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {showEmptyState && (
        <TableEmptyState
          icon={Building2}
          title="No organizations found"
          subtitle={
            hasActiveFilters
              ? 'No organizations match your current search or filter criteria.'
              : 'Get started by creating your first client organization.'
          }
          action={
            hasActiveFilters && onClearFilters ? (
              <button
                type="button"
                onClick={onClearFilters}
                className="btn-secondary h-9 px-3.5 text-xs"
              >
                Reset Filters
              </button>
            ) : null
          }
        />
      )}

      {showPagination && (
        <div className="shrink-0 border-t border-slate-200/80 bg-[#F8FAFC]">
          <Pagination
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
            totalItems={totalItems}
            rowsPerPage={rowsPerPage}
          />
        </div>
      )}
    </div>
  );
};

export default TenantsTable;