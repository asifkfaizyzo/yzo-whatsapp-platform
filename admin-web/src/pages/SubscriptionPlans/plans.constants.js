// admin-web/src/pages/SubscriptionPlans/plans.constants.js (do not remove this comment)

export const UNLIMITED_VALUE = -1;

export const PLAN_TYPES = {
  REGULAR: { label: 'Regular', color: 'blue' },
  CUSTOM: { label: 'Custom Tenant', color: 'purple' },
  PROMO: { label: 'Promotional', color: 'amber' },
};

export const PLAN_VISIBILITIES = {
  PUBLIC: { label: 'Public (Self-Serve)', description: 'Visible on pricing page' },
  HIDDEN_LINK_ONLY: { label: 'Hidden (Direct Link)', description: 'Only accessible via direct URL' },
  ADMIN_ONLY: { label: 'Admin Only', description: 'Assigned manually by SuperAdmin' },
};

export const PLAN_STATUSES = {
  ACTIVE: { label: 'Active', badge: 'success' },
  INACTIVE: { label: 'Inactive', badge: 'secondary' },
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
  customTenantId: '',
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
};