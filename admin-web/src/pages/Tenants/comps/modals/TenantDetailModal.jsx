// admin-web/src/pages/Tenants/comps/modals/TenantDetailModal.jsx
import { useState, useEffect } from 'react';
import {
  X,
  Copy,
  Check,
  LayoutGrid,
  CreditCard,
  Users,
  Shield,
  KeyRound,
  Pencil,
  ShieldBan,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  AccountStatusBadge,
  SubscriptionStatusBadge,
  OnboardingStatusBadge,
} from '../TenantBadges';
import { getTenantInitials, formatDate } from '../../tenant.constants';
import TenantOverviewTab from './tabs/TenantOverviewTab';
import TenantSubscriptionTab from './tabs/TenantSubscriptionTab';
import TenantTeamTab from './tabs/TenantTeamTab';
import TenantSessionsTab from './tabs/TenantSessionsTab';
import TenantCredentialsTab from './tabs/TenantCredentialsTab';

const TABS = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid },
  { key: 'subscription', label: 'Subscription & Billing', icon: CreditCard },
  { key: 'team', label: 'Team & Agents', icon: Users },
  { key: 'sessions', label: 'Sessions & Security', icon: Shield },
  { key: 'credentials', label: 'Credentials', icon: KeyRound },
];

const TenantDetailModal = ({
  isOpen,
  onClose,
  tenant,
  loading = false,
  onEdit,
  onBlock,
  onUnblock,
  onDelete,
  onForceLogout,
  onRevealTempPassword,
  onRegenerateTempPassword,
  onToggleAgentStatus,
}) => {
  const [activeTab, setActiveTab] = useState('overview');
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('overview');
    }
  }, [isOpen, tenant?.id]);

  if (!isOpen || !tenant) return null;

  const accountStatus = (tenant.account?.status || 'ACTIVE').toUpperCase();
  const isBlocked = accountStatus === 'BLOCKED';
  const isDeleted = accountStatus === 'DELETED';
  const agentCount = tenant.agents?.length ?? tenant.counts?.agents ?? 0;

  const handleCopyId = async () => {
    if (!tenant.id) return;
    await navigator.clipboard.writeText(tenant.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] bg-white rounded-2xl border border-[#E5E9F0] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Summary Header */}
        <div className="px-6 pt-5 pb-4 border-b border-[#E5E9F0] flex items-start justify-between gap-4 bg-white flex-shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#125FE2]/[0.08] text-[#125FE2] text-sm font-bold flex items-center justify-center flex-shrink-0">
              {getTenantInitials(tenant)}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold text-slate-900 truncate">
                  {tenant.tenantName || 'Unnamed Organization'}
                </h2>
                <AccountStatusBadge status={accountStatus} />
                <SubscriptionStatusBadge
                  state={tenant.subscription?.state}
                  inGrace={tenant.subscription?.inGrace}
                />
                {tenant.onboarding?.status &&
                  tenant.onboarding.status !== 'COMPLETED' && (
                    <OnboardingStatusBadge status={tenant.onboarding.status} />
                  )}
              </div>

              <div className="flex items-center gap-2.5 flex-wrap text-xs text-slate-400 mt-1 tnum">
                <button
                  type="button"
                  onClick={handleCopyId}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 hover:text-[#125FE2] transition-colors"
                  title="Copy Organization ID"
                >
                  <span>ID: {tenant.id}</span>
                  {copiedId ? (
                    <Check size={12} className="text-emerald-600" />
                  ) : (
                    <Copy size={12} />
                  )}
                </button>
                <span>·</span>
                <span>{tenant.email || '—'}</span>
                <span>·</span>
                <span>Created {formatDate(tenant.createdAt)}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors flex-shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Underline Tab Bar */}
        <div className="px-6 border-b border-[#E5E9F0] bg-[#F8FAFD] flex items-center gap-6 overflow-x-auto flex-shrink-0">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`py-3 text-xs font-semibold border-b-2 inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-[#125FE2] text-[#125FE2]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
                {tab.key === 'team' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[11px] tnum ${
                      isActive
                        ? 'bg-[#125FE2]/10 text-[#125FE2]'
                        : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {agentCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 bg-white">
          {loading && !tenant.counts ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-20 bg-slate-100 rounded-xl" />
              <div className="h-40 bg-slate-100 rounded-xl" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && <TenantOverviewTab tenant={tenant} />}
              {activeTab === 'subscription' && (
                <TenantSubscriptionTab tenant={tenant} />
              )}
              {activeTab === 'team' && (
                <TenantTeamTab
                  tenant={tenant}
                  onToggleAgentStatus={onToggleAgentStatus}
                  onForceLogoutAgent={onForceLogout}
                />
              )}
              {activeTab === 'sessions' && (
                <TenantSessionsTab
                  tenant={tenant}
                  onForceLogout={onForceLogout}
                />
              )}
              {activeTab === 'credentials' && (
                <TenantCredentialsTab
                  tenant={tenant}
                  onRevealTempPassword={onRevealTempPassword}
                  onRegenerateTempPassword={onRegenerateTempPassword}
                />
              )}
            </>
          )}
        </div>

        {/* Footer Quick Actions */}
        <div className="px-6 py-3.5 border-t border-[#E5E9F0] bg-[#F8FAFD] flex items-center justify-between flex-wrap gap-3 flex-shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDelete?.(tenant)}
              className="px-3.5 h-9 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 size={14} />
              <span>{isDeleted ? 'Permanently Delete' : 'Delete Organization'}</span>
            </button>

            {!isDeleted && (
              isBlocked ? (
                <button
                  type="button"
                  onClick={() => onUnblock?.(tenant.id)}
                  className="px-3.5 h-9 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <ShieldCheck size={14} />
                  <span>Unblock Account</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onBlock?.(tenant)}
                  className="px-3.5 h-9 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <ShieldBan size={14} />
                  <span>Block Account</span>
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-4 text-xs"
            >
              Close
            </button>
            {!isDeleted && (
              <button
                type="button"
                onClick={() => onEdit?.(tenant)}
                className="btn-primary h-9 px-4 text-xs gap-1.5"
              >
                <Pencil size={13} />
                <span>Edit Profile</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TenantDetailModal;