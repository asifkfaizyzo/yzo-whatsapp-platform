// admin-web/src/pages/SubscriptionPlans/plans.constants.js (do not remove this comment)

export const UNLIMITED_VALUE = -1;

export const PLAN_TYPES = {
  REGULAR: { label: 'Regular', color: 'blue' },
  CUSTOM: { label: 'Custom (admin-assigned)', color: 'purple' },
};

export const PLAN_VISIBILITIES = {
  PUBLIC: { label: 'Public (Visible on pricing page)', description: '' },
  HIDDEN: { label: 'Hidden (Only accessible via direct link)', description: '' },
};

export const PLAN_STATUSES = {
  ACTIVE: { label: 'Active', badge: 'success' },
  INACTIVE: { label: 'Deprecated', badge: 'secondary' },
  ARCHIVED: { label: 'Archived', badge: 'danger' },
};


/**
 * Convert paise (integer) to rupees (number or null)
 */
export const paiseToRupees = (paise) => {
  if (paise === null || paise === undefined || paise === '') return null;
  const num = Number(paise);
  return isNaN(num) ? null : num / 100;
};


/**
 * Convert rupees (number/string) to paise (integer)
 */
export const rupeesToPaise = (rupees) => {
  if (rupees === null || rupees === undefined || rupees === '') return null;
  const num = Number(rupees);
  return isNaN(num) ? null : Math.round(num * 100);
};


/**
 * Format paise into Indian Rupee display string (e.g. ₹1,499)
 */
export const formatRupees = (paise, includeSymbol = true) => {
  if (paise === null || paise === undefined) return '—';
  const rupees = paise / 100;
  return `${includeSymbol ? '₹' : ''}${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

/**
 * Offer dates are always entered and shown in Indian Standard Time (UTC+5:30),
 * regardless of the admin's browser timezone. The backend stores UTC ISO strings.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;



/**
 * UTC ISO string -> 'YYYY-MM-DDTHH:mm' in IST (value for <input type="datetime-local">)
 */
export const isoToIstInput = (iso) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (isNaN(date.getTime())) return '';
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
};



/**
 * 'YYYY-MM-DDTHH:mm' typed as IST -> UTC ISO string (null when empty or invalid)
 */
export const istInputToIso = (value) => {
  if (!value) return null;
  const normalized = value.length === 16 ? `${value}:00` : value;
  const date = new Date(`${normalized}+05:30`);
  return isNaN(date.getTime()) ? null : date.toISOString();
};



/**
 * Current moment as 'YYYY-MM-DDTHH:mm' in IST (for the "min" attribute of datetime-local)
 */
export const nowIstInput = () => isoToIstInput(new Date().toISOString());



/**
 * UTC ISO string -> readable IST display, e.g. "12 Mar 2026, 06:30 PM IST"
 */
export const formatIstDateTime = (iso) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (isNaN(date.getTime())) return '—';
  return `${date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })} IST`;
};



export const INTEGRATION_CATALOG = [
  'SHOPIFY',
  'WOOCOMMERCE',
  'ZOHO',
  'GOOGLE_SHEETS',
  'RAZORPAY',
];

export const CHANNEL_CATALOG = [
  'WHATSAPP',
  'INSTAGRAM',
  'MESSENGER',
];

export const ENTITLEMENT_CATEGORIES = {
  TEAM: { label: 'Team & Seats', icon: 'Users' },
  AUDIENCE: { label: 'Audience & Contacts', icon: 'UserCheck' },
  AUTOMATION: { label: 'Automations & Flows', icon: 'Zap' },
  MESSAGING: { label: 'Messaging & Broadcasts', icon: 'MessageSquare' },
  STORAGE: { label: 'Media & Storage', icon: 'HardDrive' },
  API: { label: 'API & Developer', icon: 'Code' },
  AI: { label: 'AI Features', icon: 'Bot' },
  CALLING: { label: 'WhatsApp Calling', icon: 'Phone' },
  CHANNELS: { label: 'Supported Channels', icon: 'Share2' },
  INTEGRATIONS: { label: 'Integrations', icon: 'Layers' },
  FEATURES: { label: 'Feature Flags', icon: 'Sliders' },
};

export const DEFAULT_PLAN_FORM_VALUES = {
  name: '',
  description: '',
  planType: 'REGULAR',
  isPromo: false,
  visibility: 'PUBLIC',
  sortOrder: 0,
  badgeText: '',
  monthlyPrice: 0,
  quarterlyPrice: null,
  annualPrice: null,
  originalPrice: null,
  offerValidUntil: null,
  hasTrial: false,
  trialDays: 14,
  entitlements: {},
  allowedAddOnIds: [],
};


export const ADDON_TYPES = {
  RECURRING: {
    label: 'Recurring Add-On',
    description: 'Renews periodically aligned with the base subscription plan',
    badge: 'primary',
  },
  ONE_TIME: {
    label: 'One-Time Top-Up',
    description: 'Consumable balance / top-up quota with non-renewing one-off charge',
    badge: 'secondary',
  },
};


export const ADDON_CYCLES = {
  MONTHLY: { label: 'Monthly (/mo)' },
  QUARTERLY: { label: 'Quarterly (/quarter)' },
  ANNUAL: { label: 'Annual (/year)' },
  ONE_OFF: { label: 'One-Off' },
};


export const DEFAULT_ADDON_FORM_VALUES = {
  name: '',
  description: '',
  type: 'RECURRING',
  billingCycle: 'MONTHLY',
  price: 0,
  sortOrder: 0,
  entitlements: {},
  planIds: [],
};