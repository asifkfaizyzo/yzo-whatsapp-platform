// admin-web/src/pages/Tenants/comps/modals/tabs/TenantOverviewTab.jsx
import {
  Users,
  Contact,
  Send,
  FileText,
  GitBranch,
  ShieldAlert,
  Globe,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  formatDate,
  formatDateTime,
  getOwnerFullName,
} from '../../../tenant.constants';
import {
  AccountStatusBadge,
  OnboardingStatusBadge,
} from '../../TenantBadges';

const InfoItem = ({ label, value, icon: Icon = null, mono = false }) => (
  <div className="flex flex-col gap-1 p-3 rounded-lg bg-[#F8FAFD] border border-[#EEF1F6]">
    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
      {Icon && <Icon size={12} className="text-slate-400" />}
      {label}
    </span>
    <span className={`text-sm text-slate-800 font-medium break-words ${mono ? 'tnum font-mono text-xs' : ''}`}>
      {value || '—'}
    </span>
  </div>
);

const TenantOverviewTab = ({ tenant }) => {
  if (!tenant) return null;

  const account = tenant.account || {};
  const onboarding = tenant.onboarding || {};
  const company = tenant.company || {};
  const counts = tenant.counts || {};
  const access = tenant.access || {};
  const isBlocked = account.status === 'BLOCKED';
  const isDeleted = account.status === 'DELETED';

  const usageItems = [
    {
      label: 'Team Agents',
      value: `${counts.activeAgents ?? 0} / ${counts.agents ?? 0}`,
      sub: 'Active / Total',
      icon: Users,
    },
    {
      label: 'Contacts',
      value: counts.contacts ?? 0,
      sub: 'Stored records',
      icon: Contact,
    },
    {
      label: 'Broadcasts',
      value: counts.broadcasts ?? 0,
      sub: 'Campaigns',
      icon: Send,
    },
    {
      label: 'Templates',
      value: counts.templates ?? 0,
      sub: 'Message templates',
      icon: FileText,
    },
    {
      label: 'Automation Flows',
      value: counts.flows ?? 0,
      sub: 'Configured workflows',
      icon: GitBranch,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Blocked / Deleted Banner */}
      {(isBlocked || isDeleted) && (
        <div className="p-4 rounded-xl bg-rose-50/80 border border-rose-200 flex items-start gap-3">
          <ShieldAlert size={18} className="text-rose-600 flex-shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-rose-800">
              {isDeleted ? 'Organization Soft-Deleted' : 'Account Access Blocked'}
            </p>
            {account.blockedReason && (
              <p className="text-rose-700">Reason: {account.blockedReason}</p>
            )}
            <p className="text-xs text-rose-500 tnum">
              {isDeleted
                ? `Deleted on ${formatDateTime(account.deletedAt)}`
                : `Blocked on ${formatDateTime(account.blockedAt)}`}
            </p>
          </div>
        </div>
      )}

      {/* Usage Counters */}
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
          Resource Usage
        </h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {usageItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="p-3 rounded-xl bg-white border border-[#E5E9F0] flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-500">
                    {item.label}
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-[#125FE2]/[0.07] text-[#125FE2] flex items-center justify-center">
                    <Icon size={14} />
                  </div>
                </div>
                <div>
                  <div className="text-lg font-semibold text-slate-900 tnum">
                    {item.value}
                  </div>
                  <div className="text-[11px] text-slate-400">{item.sub}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Organization & Owner Profile */}
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
          Organization & Owner Profile
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <InfoItem label="Organization Name" value={tenant.tenantName} icon={Briefcase} />
          <InfoItem label="Owner Name" value={getOwnerFullName(tenant)} />
          <InfoItem label="Username" value={tenant.username ? `@${tenant.username}` : '—'} mono />
          <InfoItem label="Primary Email" value={tenant.email} icon={Mail} />
          <InfoItem label="Phone Number" value={tenant.phone || company.phone} icon={Phone} mono />
          <InfoItem label="Company Size" value={company.companySize || tenant.companySize} />
          <InfoItem label="Industry" value={company.industry || tenant.industry} />
          <InfoItem label="Country / Timezone" value={[company.country || tenant.country, company.timezone || tenant.timezone].filter(Boolean).join(' · ') || '—'} icon={Clock} />
          <InfoItem label="Website" value={company.websiteUrl || tenant.websiteUrl} icon={Globe} />
          <div className="sm:col-span-2 lg:col-span-3">
            <InfoItem label="Address" value={company.address || tenant.address} icon={MapPin} />
          </div>
        </div>
      </div>

      {/* Account & Access Metadata */}
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
          Access & Lifecycle
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="flex flex-col gap-1.5 p-3 rounded-lg bg-[#F8FAFD] border border-[#EEF1F6]">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Account Status
            </span>
            <div>
              <AccountStatusBadge status={account.status} />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 p-3 rounded-lg bg-[#F8FAFD] border border-[#EEF1F6]">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Onboarding Stage
            </span>
            <div className="flex items-center gap-2">
              <OnboardingStatusBadge status={onboarding.status} />
              {onboarding.step && (
                <span className="text-xs text-slate-500 tnum">Step {onboarding.step}</span>
              )}
            </div>
          </div>

          <InfoItem
            label="Created Via"
            value={`${tenant.createdVia || 'SELF_SIGNUP'} (${tenant.authProvider || 'LOCAL'})`}
          />

          <InfoItem
            label="Email Verification"
            value={tenant.isEmailVerified ? 'Verified' : 'Unverified'}
          />

          <InfoItem label="Created At" value={formatDateTime(tenant.createdAt)} mono />
          <InfoItem label="Last Login" value={formatDateTime(tenant.lastLoginAt)} mono />
          <InfoItem label="Onboarding Completed" value={formatDate(onboarding.completedAt)} mono />

          <div className="flex flex-col gap-1 p-3 rounded-lg bg-[#F8FAFD] border border-[#EEF1F6]">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              App Capabilities
            </span>
            <div className="flex items-center gap-3 text-xs font-medium mt-0.5">
              <span className={`inline-flex items-center gap-1 ${access.canLogin ? 'text-emerald-700' : 'text-rose-600'}`}>
                {access.canLogin ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                Login
              </span>
              <span className={`inline-flex items-center gap-1 ${access.canUseApp ? 'text-emerald-700' : 'text-rose-600'}`}>
                {access.canUseApp ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                Workspace
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TenantOverviewTab;