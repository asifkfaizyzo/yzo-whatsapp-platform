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


export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST +05:30)' },
  { value: 'UTC', label: 'UTC (+00:00)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'America/Chicago', label: 'America/Chicago (CST/CDT)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET/CEST)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST +04:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT +08:00)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST +09:00)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)' },
];


export const COUNTRIES = [
  { name: 'India', code: 'IN', dialCode: '+91' },
  { name: 'United States', code: 'US', dialCode: '+1' },
  { name: 'United Kingdom', code: 'GB', dialCode: '+44' },
  { name: 'Canada', code: 'CA', dialCode: '+1' },
  { name: 'Australia', code: 'AU', dialCode: '+61' },
  { name: 'United Arab Emirates', code: 'AE', dialCode: '+971' },
  { name: 'Singapore', code: 'SG', dialCode: '+65' },
  { name: 'Germany', code: 'DE', dialCode: '+49' },
  { name: 'France', code: 'FR', dialCode: '+33' },
  { name: 'Saudi Arabia', code: 'SA', dialCode: '+966' },
  { name: 'Netherlands', code: 'NL', dialCode: '+31' },
  { name: 'Spain', code: 'ES', dialCode: '+34' },
  { name: 'Italy', code: 'IT', dialCode: '+39' },
  { name: 'Switzerland', code: 'CH', dialCode: '+41' },
  { name: 'Sweden', code: 'SE', dialCode: '+46' },
  { name: 'Ireland', code: 'IE', dialCode: '+353' },
  { name: 'New Zealand', code: 'NZ', dialCode: '+64' },
  { name: 'Japan', code: 'JP', dialCode: '+81' },
  { name: 'South Korea', code: 'KR', dialCode: '+82' },
  { name: 'Brazil', code: 'BR', dialCode: '+55' },
  { name: 'Mexico', code: 'MX', dialCode: '+52' },
  { name: 'South Africa', code: 'ZA', dialCode: '+27' },
  { name: 'Nigeria', code: 'NG', dialCode: '+234' },
  { name: 'Kenya', code: 'KE', dialCode: '+254' },
  { name: 'Indonesia', code: 'ID', dialCode: '+62' },
  { name: 'Malaysia', code: 'MY', dialCode: '+60' },
  { name: 'Philippines', code: 'PH', dialCode: '+63' },
  { name: 'Thailand', code: 'TH', dialCode: '+66' },
  { name: 'Vietnam', code: 'VN', dialCode: '+84' },
  { name: 'Turkey', code: 'TR', dialCode: '+90' },
  { name: 'Poland', code: 'PL', dialCode: '+48' },
  { name: 'Israel', code: 'IL', dialCode: '+972' },
  { name: 'Egypt', code: 'EG', dialCode: '+20' },
  { name: 'Qatar', code: 'QA', dialCode: '+974' },
  { name: 'Kuwait', code: 'KW', dialCode: '+965' },
  { name: 'Oman', code: 'OM', dialCode: '+968' },
  { name: 'Bahrain', code: 'BH', dialCode: '+973' },
  { name: 'Bangladesh', code: 'BD', dialCode: '+880' },
  { name: 'Pakistan', code: 'PK', dialCode: '+92' },
  { name: 'Sri Lanka', code: 'LK', dialCode: '+94' },
  { name: 'Nepal', code: 'NP', dialCode: '+977' },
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