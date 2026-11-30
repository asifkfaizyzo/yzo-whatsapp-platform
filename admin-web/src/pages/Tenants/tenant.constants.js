// admin-web/src/pages/Tenants/tenant.constants.js (do not remove this comment)

export const ACCOUNT_STATUS_META = {
  ACTIVE: { label: 'Active', tone: 'emerald' },
  BLOCKED: { label: 'Blocked', tone: 'rose' },
  DELETED: { label: 'Deleted', tone: 'rose' },
};

export const ONBOARDING_STATUS_META = {
  PENDING: { label: 'Pending Setup', tone: 'amber' },
  ONBOARDING: { label: 'In Progress', tone: 'blue' },
  COMPLETED: { label: 'Completed', tone: 'emerald' },
};

export const SUBSCRIPTION_STATE_META = {
  ACTIVE: { label: 'Active', tone: 'emerald' },
  TRIALING: { label: 'Trialing', tone: 'blue' },
  GRACE_PERIOD: { label: 'Grace Period', tone: 'amber' },
  GRACE: { label: 'Grace Period', tone: 'amber' },
  BLOCKED: { label: 'Billing Blocked', tone: 'rose' },
  EXPIRED: { label: 'Expired', tone: 'rose' },
  NONE: { label: 'No Plan', tone: 'slate' },
};

export const AUTOPAY_STATUS_META = {
  ENABLED: { label: 'AutoPay On', tone: 'emerald' },
  PENDING: { label: 'Mandate Pending', tone: 'amber' },
  PAUSED: { label: 'AutoPay Paused', tone: 'amber' },
  FAILED: { label: 'AutoPay Failed', tone: 'rose' },
  CANCELLED: { label: 'Cancelled', tone: 'slate' },
  NOT_APPLICABLE: { label: 'Manual', tone: 'slate' },
};

export const PLAN_SOURCE_LABELS = {
  TRIAL: 'Free Trial',
  PURCHASE: 'Purchased',
  ADMIN_ASSIGNED: 'Admin Assigned',
};

export const BILLING_CYCLE_LABELS = {
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
  QUARTERLY: 'Quarterly',
  CUSTOM: 'Custom',
  TRIAL: 'Trial',
};

export const ACCOUNT_FILTER_OPTIONS = [
  { value: '', label: 'All Account Status' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'DELETED', label: 'Deleted' },
];

export const SUBSCRIPTION_FILTER_OPTIONS = [
  { value: '', label: 'All Subscriptions' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'TRIALING', label: 'Trialing' },
  { value: 'GRACE_PERIOD', label: 'Grace Period' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'NONE', label: 'No Plan' },
];

export const ONBOARDING_FILTER_OPTIONS = [
  { value: '', label: 'All Onboarding' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'ONBOARDING', label: 'In Progress' },
  { value: 'PENDING', label: 'Pending Setup' },
];

export const AUTOPAY_FILTER_OPTIONS = [
  { value: '', label: 'All AutoPay' },
  { value: 'ENABLED', label: 'Enabled' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'NOT_APPLICABLE', label: 'Not Applicable' },
];

export const COMPANY_SIZE_OPTIONS = [
  { value: '', label: 'Select company size...' },
  { value: '1-10', label: '1 - 10 employees' },
  { value: '11-50', label: '11 - 50 employees' },
  { value: '51-200', label: '51 - 200 employees' },
  { value: '201-500', label: '201 - 500 employees' },
  { value: '500+', label: '500+ employees' },
];

export const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const formatDateTime = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const getRelativeTime = (dateStr) => {
  if (!dateStr) return 'Never';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Never';

  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;

  return formatDate(dateStr);
};

export const getDaysRemaining = (dateStr) => {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
};

export const getTenantInitials = (tenant) => {
  if (!tenant) return 'OR';
  const source =
    tenant.tenantName ||
    [tenant.firstName, tenant.lastName].filter(Boolean).join(' ') ||
    tenant.username ||
    tenant.email ||
    'OR';
  const parts = source.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
};

export const getOwnerFullName = (tenant) => {
  if (!tenant) return '—';
  const full = [tenant.firstName, tenant.lastName].filter(Boolean).join(' ').trim();
  return full || tenant.username || '—';
};