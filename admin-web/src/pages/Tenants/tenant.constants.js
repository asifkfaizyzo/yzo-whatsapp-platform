// admin-web/src/pages/Tenants/tenant.constants.js (do not remove this comment)
import {
  faAt,
  faBullseye,
  faBuilding,
  faCalendar,
  faChartPie,
  faClock,
  faCreditCard,
  faEnvelope,
  faFileInvoiceDollar,
  faGlobe,
  faGlobeAmericas,
  faHistory,
  faIdCard,
  faIndustry,
  faKey,
  faMapMarkerAlt,
  faPhone,
  faPlug,
  faPuzzlePiece,
  faSignature,
  faSlidersH,
  faUser,
  faUserShield,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";

export const ACCOUNT_STATUS_META = {
  ACTIVE: { label: "Active", tone: "emerald" },
  BLOCKED: { label: "Blocked", tone: "rose" },
  DELETED: { label: "Deleted", tone: "rose" },
};

export const ONBOARDING_STATUS_META = {
  PENDING: { label: "Pending Setup", tone: "amber" },
  ONBOARDING: { label: "In Progress", tone: "blue" },
  COMPLETED: { label: "Completed", tone: "emerald" },
};

export const SUBSCRIPTION_STATE_META = {
  ACTIVE: { label: "Active", tone: "emerald" },
  TRIALING: { label: "Trialing", tone: "blue" },
  GRACE_PERIOD: { label: "Grace Period", tone: "amber" },
  GRACE: { label: "Grace Period", tone: "amber" },
  BLOCKED: { label: "Billing Blocked", tone: "rose" },
  EXPIRED: { label: "Expired", tone: "rose" },
  NONE: { label: "No Plan", tone: "slate" },
};

export const AUTOPAY_STATUS_META = {
  ENABLED: { label: "AutoPay On", tone: "emerald" },
  PENDING: { label: "Mandate Pending", tone: "amber" },
  PAUSED: { label: "AutoPay Paused", tone: "amber" },
  FAILED: { label: "AutoPay Failed", tone: "rose" },
  CANCELLED: { label: "Cancelled", tone: "slate" },
  NOT_APPLICABLE: { label: "Manual", tone: "slate" },
};

export const PLAN_SOURCE_LABELS = {
  TRIAL: "Free Trial",
  PURCHASE: "Purchased",
  ADMIN_ASSIGNED: "Admin Assigned",
};

export const BILLING_CYCLE_LABELS = {
  MONTHLY: "Monthly",
  YEARLY: "Yearly",
  QUARTERLY: "Quarterly",
  CUSTOM: "Custom",
  TRIAL: "Trial",
};

export const ACCOUNT_FILTER_OPTIONS = [
  { value: "", label: "All Account Status" },
  { value: "ACTIVE", label: "Active" },
  { value: "BLOCKED", label: "Blocked" },
  { value: "DELETED", label: "Deleted" },
];

export const SUBSCRIPTION_FILTER_OPTIONS = [
  { value: "", label: "All Subscriptions" },
  { value: "ACTIVE", label: "Active" },
  { value: "TRIALING", label: "Trialing" },
  { value: "GRACE_PERIOD", label: "Grace Period" },
  { value: "BLOCKED", label: "Blocked" },
  { value: "EXPIRED", label: "Expired" },
  { value: "NONE", label: "No Plan" },
];

export const ONBOARDING_FILTER_OPTIONS = [
  { value: "", label: "All Onboarding" },
  { value: "COMPLETED", label: "Completed" },
  { value: "ONBOARDING", label: "In Progress" },
  { value: "PENDING", label: "Pending Setup" },
];

export const AUTOPAY_FILTER_OPTIONS = [
  { value: "", label: "All AutoPay" },
  { value: "ENABLED", label: "Enabled" },
  { value: "PENDING", label: "Pending" },
  { value: "PAUSED", label: "Paused" },
  { value: "FAILED", label: "Failed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "NOT_APPLICABLE", label: "Not Applicable" },
];

export const COMPANY_SIZE_OPTIONS = [
  { value: "", label: "Select company size..." },
  { value: "1-10", label: "1 - 10 employees" },
  { value: "11-50", label: "11 - 50 employees" },
  { value: "51-200", label: "51 - 200 employees" },
  { value: "201-500", label: "201 - 500 employees" },
  { value: "500+", label: "500+ employees" },
];

export const TIMEZONE_OPTIONS = [
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST +05:30)" },
  { value: "UTC", label: "UTC (+00:00)" },
  { value: "America/New_York", label: "America/New_York (EST/EDT)" },
  { value: "America/Chicago", label: "America/Chicago (CST/CDT)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PST/PDT)" },
  { value: "Europe/London", label: "Europe/London (GMT/BST)" },
  { value: "Europe/Paris", label: "Europe/Paris (CET/CEST)" },
  { value: "Asia/Dubai", label: "Asia/Dubai (GST +04:00)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT +08:00)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (JST +09:00)" },
  { value: "Australia/Sydney", label: "Australia/Sydney (AEST/AEDT)" },
];

export const COUNTRIES = [
  { name: "India", code: "IN", dialCode: "+91" },
  { name: "United States", code: "US", dialCode: "+1" },
  { name: "United Kingdom", code: "GB", dialCode: "+44" },
  { name: "Canada", code: "CA", dialCode: "+1" },
  { name: "Australia", code: "AU", dialCode: "+61" },
  { name: "United Arab Emirates", code: "AE", dialCode: "+971" },
  { name: "Singapore", code: "SG", dialCode: "+65" },
  { name: "Germany", code: "DE", dialCode: "+49" },
  { name: "France", code: "FR", dialCode: "+33" },
  { name: "Saudi Arabia", code: "SA", dialCode: "+966" },
  { name: "Netherlands", code: "NL", dialCode: "+31" },
  { name: "Spain", code: "ES", dialCode: "+34" },
  { name: "Italy", code: "IT", dialCode: "+39" },
  { name: "Switzerland", code: "CH", dialCode: "+41" },
  { name: "Sweden", code: "SE", dialCode: "+46" },
  { name: "Ireland", code: "IE", dialCode: "+353" },
  { name: "New Zealand", code: "NZ", dialCode: "+64" },
  { name: "Japan", code: "JP", dialCode: "+81" },
  { name: "South Korea", code: "KR", dialCode: "+82" },
  { name: "Brazil", code: "BR", dialCode: "+55" },
  { name: "Mexico", code: "MX", dialCode: "+52" },
  { name: "South Africa", code: "ZA", dialCode: "+27" },
  { name: "Nigeria", code: "NG", dialCode: "+234" },
  { name: "Kenya", code: "KE", dialCode: "+254" },
  { name: "Indonesia", code: "ID", dialCode: "+62" },
  { name: "Malaysia", code: "MY", dialCode: "+60" },
  { name: "Philippines", code: "PH", dialCode: "+63" },
  { name: "Thailand", code: "TH", dialCode: "+66" },
  { name: "Vietnam", code: "VN", dialCode: "+84" },
  { name: "Turkey", code: "TR", dialCode: "+90" },
  { name: "Poland", code: "PL", dialCode: "+48" },
  { name: "Israel", code: "IL", dialCode: "+972" },
  { name: "Egypt", code: "EG", dialCode: "+20" },
  { name: "Qatar", code: "QA", dialCode: "+974" },
  { name: "Kuwait", code: "KW", dialCode: "+965" },
  { name: "Oman", code: "OM", dialCode: "+968" },
  { name: "Bahrain", code: "BH", dialCode: "+973" },
  { name: "Bangladesh", code: "BD", dialCode: "+880" },
  { name: "Pakistan", code: "PK", dialCode: "+92" },
  { name: "Sri Lanka", code: "LK", dialCode: "+94" },
  { name: "Nepal", code: "NP", dialCode: "+977" },
];

export const formatDate = (dateStr) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export const formatDateTime = (dateStr) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const getRelativeTime = (dateStr) => {
  if (!dateStr) return "Never";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "Never";

  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "Just now";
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
  if (!tenant) return "OR";
  const source =
    tenant.tenantName ||
    tenant.name ||
    tenant.companyName ||
    [tenant.firstName, tenant.lastName].filter(Boolean).join(" ") ||
    tenant.username ||
    tenant.email ||
    "OR";
  const parts = source.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
};

export const getOwnerFullName = (tenant) => {
  if (!tenant) return "—";
  const full = [tenant.firstName, tenant.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  return full || tenant.username || "—";
};

// ---------------------------------------------------------------------------
// MODAL SHELL: primary modes + sub-tab configuration (TenantDetailModal)
// ---------------------------------------------------------------------------

export const TENANT_MODES = {
  DETAILS: "details",
  BILLING: "billing",
};

export const TENANT_MODE_META = {
  [TENANT_MODES.DETAILS]: {
    label: "Tenant Details",
    shortLabel: "Tenant Details",
    icon: faBuilding,
  },
  [TENANT_MODES.BILLING]: {
    label: "Subscription & Billing",
    shortLabel: "Subscription Details",
    icon: faCreditCard,
  },
};


export const TENANT_MODE_TABS = {
  [TENANT_MODES.DETAILS]: [
    { id: "overview", key: "overview", label: "Overview", icon: faChartPie },
    { id: "team", key: "team", label: "Team & Agents", icon: faUsers },
    { id: "sessions", key: "sessions", label: "Sessions & Security", icon: faUserShield },
    { id: "integrations", key: "integrations", label: "Integrations", icon: faPlug },
    { id: "credentials", key: "credentials", label: "Credentials", icon: faKey },
    { id: "activity", key: "activity", label: "Activity", icon: faHistory },
  ],
  [TENANT_MODES.BILLING]: [
    { id: "lifecycle", key: "lifecycle", label: "Plan & Lifecycle", icon: faCalendar },
    { id: "limits", key: "limits", label: "Limits & Overrides", icon: faSlidersH },
    { id: "addons", key: "addons", label: "Add-Ons", icon: faPuzzlePiece },
    { id: "history", key: "history", label: "Billing History", icon: faFileInvoiceDollar },
  ],
};


export const DETAIL_MODAL_TAB_TO_MODE = {
  overview: TENANT_MODES.DETAILS,
  team: TENANT_MODES.DETAILS,
  sessions: TENANT_MODES.DETAILS,
  integrations: TENANT_MODES.DETAILS,
  credentials: TENANT_MODES.DETAILS,
  activity: TENANT_MODES.DETAILS,
  lifecycle: TENANT_MODES.BILLING,
  limits: TENANT_MODES.BILLING,
  addons: TENANT_MODES.BILLING,
  history: TENANT_MODES.BILLING,
  subscription: TENANT_MODES.BILLING,
};

// ---------------------------------------------------------------------------
// INLINE PROFILE EDITING: configurable field registry.
// Flip isEditable on any field to control what the modal can edit inline.
// `locked` fields (username/email) are forbidden by the backend update schema.
// ---------------------------------------------------------------------------

export const TENANT_PROFILE_GROUPS = [
  {
    id: "identity",
    label: "Owner Identity",
    icon: faIdCard,
    note: "Login identity — locked by backend",
  },
  {
    id: "business",
    label: "Business Profile",
    icon: faBuilding,
    note: "What the organization does",
  },
  {
    id: "contact",
    label: "Owner Contact",
    icon: faUser,
    note: "Owner personal contact details",
  },
  {
    id: "location",
    label: "Location & Locale",
    icon: faGlobeAmericas,
    note: "Where the organization operates",
  },
];

export const COUNTRY_NAME_OPTIONS = COUNTRIES.map((c) => ({
  value: c.name,
  label: c.name,
}));

export const TENANT_PROFILE_FIELDS_CONFIG = [
  // Identity (read-only, backend-locked)
  {
    key: "username",
    label: "Username",
    group: "identity",
    icon: faAt,
    type: "text",
    isEditable: false,
    locked: true,
    lockNote: "Username cannot be edited",
  },
  {
    key: "email",
    label: "Email",
    group: "identity",
    icon: faEnvelope,
    type: "email",
    isEditable: false,
    locked: true,
    lockNote: "Email cannot be edited",
  },

  // Business profile
  {
    key: "tenantName",
    label: "Organization Name",
    group: "business",
    icon: faBuilding,
    type: "text",
    isEditable: true,
    required: true,
    minLength: 2,
    maxLength: 120,
    placeholder: "e.g. Brightline Support",
  },
  {
    key: "websiteUrl",
    label: "Website",
    group: "business",
    icon: faGlobe,
    type: "url",
    isEditable: true,
    maxLength: 255,
    placeholder: "https://example.com",
  },
  {
    key: "industry",
    label: "Industry",
    group: "business",
    icon: faIndustry,
    type: "text",
    isEditable: true,
    maxLength: 60,
    placeholder: "e.g. Retail, Healthcare",
  },
  {
    key: "companySize",
    label: "Company Size",
    group: "business",
    icon: faUsers,
    type: "select",
    isEditable: true,
    options: COMPANY_SIZE_OPTIONS,
    maxLength: 30,
    placeholder: "Select company size...",
  },
  {
    key: "useCase",
    label: "Primary Use Case",
    group: "business",
    icon: faBullseye,
    type: "textarea",
    isEditable: true,
    maxLength: 120,
    placeholder: "What the organization uses the platform for",
  },

  // Owner contact
  {
    key: "firstName",
    label: "Owner First Name",
    group: "contact",
    icon: faUser,
    type: "text",
    isEditable: true,
    minLength: 2,
    maxLength: 60,
    placeholder: "e.g. Priya",
  },
  {
    key: "lastName",
    label: "Owner Last Name",
    group: "contact",
    icon: faSignature,
    type: "text",
    isEditable: true,
    maxLength: 60,
    placeholder: "e.g. Sharma",
  },
  {
    key: "phone",
    label: "Owner Phone",
    group: "contact",
    icon: faPhone,
    type: "tel",
    isEditable: true,
    maxLength: 30,
    placeholder: "+91 98765 43210",
  },

  // Location & locale
  {
    key: "country",
    label: "Country",
    group: "location",
    icon: faGlobeAmericas,
    type: "select",
    isEditable: true,
    options: COUNTRY_NAME_OPTIONS,
    maxLength: 60,
    placeholder: "Select country...",
  },
  {
    key: "timezone",
    label: "Timezone",
    group: "location",
    icon: faClock,
    type: "select",
    isEditable: true,
    options: TIMEZONE_OPTIONS,
    maxLength: 60,
    placeholder: "Select timezone...",
  },
  {
    key: "address",
    label: "Address",
    group: "location",
    icon: faMapMarkerAlt,
    type: "textarea",
    isEditable: true,
    maxLength: 255,
    placeholder: "Full business address",
  },
];

// Convenience helpers used by the inline edit form.

const NESTED_PROFILE_KEYS = [
  "industry",
  "websiteUrl",
  "address",
  "country",
  "useCase",
  "timezone",
];

// Resolves a field key from the shaped GET /sradmin/tenants/:id payload.
export const getTenantProfileValue = (tenant, key) => {
  if (!tenant) return "";
  if (key === "tenantName") {
    return tenant.tenantName || tenant.name || tenant.companyName || "";
  }
  if (key === "firstName") {
    return (
      tenant.firstName ||
      tenant.profile?.firstName ||
      tenant.owner?.firstName ||
      ""
    );
  }
  if (key === "lastName") {
    return (
      tenant.lastName ||
      tenant.profile?.lastName ||
      tenant.owner?.lastName ||
      ""
    );
  }
  if (key === "email") {
    return tenant.email || tenant.owner?.email || "";
  }
  if (key === "username") {
    return tenant.username || tenant.owner?.username || "";
  }
  if (key === "phone") {
    return tenant.phone || tenant.profile?.phone || tenant.owner?.phone || "";
  }
  if (key === "companySize") {
    return (
      tenant.companySize ||
      tenant.company?.companySize ||
      tenant.profile?.companySize ||
      ""
    );
  }
  if (NESTED_PROFILE_KEYS.includes(key)) {
    return tenant[key] || tenant.profile?.[key] || tenant.company?.[key] || "";
  }
  return tenant[key] ?? tenant.profile?.[key] ?? tenant.company?.[key] ?? "";
};

export const getProfileFieldsByGroup = (groupId) =>
  TENANT_PROFILE_FIELDS_CONFIG.filter((field) => field.group === groupId);

export const getEditableProfileFields = () =>
  TENANT_PROFILE_FIELDS_CONFIG.filter(
    (field) => field.isEditable && !field.locked,
  );
