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


export const slugify = (text) => {
  return (text || '')
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

export const ADDON_TYPES = {
  RECURRING: {
    label: 'Recurring Add-On',
    description: 'Renews periodically aligned with the base subscription plan',
    badge: 'primary',
  },
  ONE_TIME_TOPUP: {
    label: 'One-Time Top-Up',
    description: 'Consumable balance / top-up quota with non-renewing one-off charge',
    badge: 'secondary',
  },
};

export const ADDON_CYCLES = {
  MONTHLY: { label: 'Monthly (/mo)' },
  QUARTERLY: { label: 'Quarterly (/quarter)' },
  ANNUAL: { label: 'Annual (/year)' },
  ONE_TIME: { label: 'One-Time' },
};

export const DEFAULT_ADDON_FORM_VALUES = {
  name: '',
  key: '',
  description: '',
  type: 'RECURRING',
  billingCycle: 'MONTHLY',
  price: 0,
  sortOrder: 0,
  entitlementKey: 'maxAgents',
  entitlementValue: 1,
  planIds: [],
};

export const ADDON_ENTITLEMENT_CATALOG = [
  // Team & Quotas (Recurring)
  { key: 'maxAgents', label: 'Team Seats', category: 'TEAM', type: 'INT', usage: 'STATIC', unit: 'seats', defaultIncrement: 1 },
  { key: 'maxContacts', label: 'Contacts Limit', category: 'AUDIENCE', type: 'INT', usage: 'STATIC', unit: 'contacts', defaultIncrement: 1000 },
  { key: 'maxTags', label: 'Audience Tags Limit', category: 'AUDIENCE', type: 'INT', usage: 'STATIC', unit: 'tags', defaultIncrement: 10 },
  { key: 'maxAttributes', label: 'Custom Attributes / Fields', category: 'AUDIENCE', type: 'INT', usage: 'STATIC', unit: 'fields', defaultIncrement: 10 },
  { key: 'maxAutomations', label: 'Active Flow Automations', category: 'AUTOMATION', type: 'INT', usage: 'STATIC', unit: 'flows', defaultIncrement: 5 },
  { key: 'maxStorageMb', label: 'Media Storage Space (MB)', category: 'STORAGE', type: 'INT', usage: 'STATIC', unit: 'MB', defaultIncrement: 1024 },

  // Metered Quotas (Recurring & One-Time Top-Ups)
  { key: 'maxBroadcasts', label: 'Broadcast Recipients / Month', category: 'MESSAGING', type: 'INT', usage: 'METERED', unit: 'recipients/mo', defaultIncrement: 5000 },
  { key: 'maxCampaigns', label: 'Broadcast Campaigns / Month', category: 'MESSAGING', type: 'INT', usage: 'METERED', unit: 'campaigns/mo', defaultIncrement: 10 },
  { key: 'maxAutomationTriggers', label: 'Automation Workflow Runs', category: 'AUTOMATION', type: 'INT', usage: 'METERED', unit: 'runs/mo', defaultIncrement: 1000 },
  { key: 'maxAiCredits', label: 'AI Prompt / Response Credits', category: 'AI', type: 'INT', usage: 'METERED', unit: 'credits/mo', defaultIncrement: 500 },
  { key: 'maxAiVoiceCredits', label: 'AI Voice Calling Credits', category: 'AI', type: 'INT', usage: 'METERED', unit: 'credits/mo', defaultIncrement: 100 },
  { key: 'maxApiCalls', label: 'REST API Calls', category: 'API', type: 'INT', usage: 'METERED', unit: 'calls/mo', defaultIncrement: 10000 },

  // Feature Flags (Recurring Only)
  { key: 'enableWhatsappCalling', label: 'WhatsApp Calling Feature', category: 'CALLING', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableAiAgent', label: 'AI Bot Assistant Agent', category: 'AI', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableAiVoice', label: 'AI Voice Calling Agent', category: 'AI', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableApiAccess', label: 'External REST API Access', category: 'API', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableWebhooks', label: 'Outbound Webhook Subscriptions', category: 'API', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableCampaignScheduler', label: 'Broadcast Campaign Scheduler', category: 'FEATURES', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableClickTracking', label: 'Message Link Click Tracking', category: 'FEATURES', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableAutoRetry', label: 'Failed Delivery Auto-Retry', category: 'FEATURES', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableCatalog', label: 'Interactive Product Catalog Sync', category: 'FEATURES', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enableCustomRoles', label: 'Custom Granular Team Roles', category: 'FEATURES', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
  { key: 'enablePrioritySupport', label: 'Priority Customer Support Queue', category: 'FEATURES', type: 'BOOLEAN', usage: 'STATIC', unit: null, defaultIncrement: true },
];