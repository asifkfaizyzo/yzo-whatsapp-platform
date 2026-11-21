
# SudoReply Plans, Add-Ons, Entitlements & Billing V2 — Backend Context & API Contract

This document describes the **V2 Backend Architecture, Domain Rules, Data Shapes, and API Endpoints** for SudoReply's Plans, Add-Ons, Entitlements, and Subscription Lifecycle engine. It is intended for any developer or AI refactoring the frontends (`admin-web` and `tenant-web`) from V1 to V2.

---

## 1. What Changed from V1 to V2 (Core Backend Shifts)

1. **Free-Text Features Replaced by Structured Entitlement Registry**:
   - **V1**: Plans had a free-text `features: String[]` array and a separate `/sradmin/plans/features` CRUD table.
   - **V2**: `/sradmin/plans/features` no longer exists. Plans store a structured JSON map `entitlements: Record<string, number | boolean>` governed by a canonical 22-key code registry (`src/lib/entitlements/registry.js`).
   - SuperAdmin fetches the registry definition via `GET /sradmin/plans/registry`.
   - For backward compatibility on read endpoints, tenant endpoints expose `entitlements` (and alias `features` to the same object).

2. **`billingType` Replaced by `billingCycle` Across Requests**:
   - **V1**: Used `billingType` (`"MONTHLY" | "ANNUAL"`).
   - **V2**: Uses `billingCycle` (`"MONTHLY" | "QUARTERLY" | "ANNUAL"` for plans and recurring add-ons; `"ONE_TIME"` for top-up packs).

3. **Three-Cycle Pricing (`MONTHLY`, `QUARTERLY`, `ANNUAL`) + Promotional Pricing**:
   - Every `SubscriptionPlan` has `monthlyPrice`, `quarterlyPrice`, and `annualPrice` (any cycle can be `null` if not offered, as long as at least one cycle has a price `>= 0`).
   - Plans also support `originalPrice` (strikethrough price), `offerValidUntil` (promo expiry timestamp), and `badgeText` (e.g., `"Most Popular"`, `"Limited Offer"`).

4. **Plan Types & Visibility**:
   - `planType`: `"REGULAR" | "CUSTOM" | "PROMO"`
   - `visibility`: `"PUBLIC" | "HIDDEN_LINK_ONLY" | "ADMIN_ONLY"`
   - `CUSTOM` plans are tied to a specific tenant (`customTenantId`) and only appear in `GET /tenant/plans` for that tenant (and cannot be self-checkout purchased; they are activated by SuperAdmin).
   - `HIDDEN_LINK_ONLY` plans do not appear in public listings unless `?planId=<uuid>` is passed to `GET /tenant/plans/public` or `GET /tenant/plans`, or fetched via `GET /tenant/plans/public/:id`.

5. **Add-Ons & Perpetual AI Credit Top-Ups**:
   - New `PlanAddOn` catalog (`RECURRING` stackable add-ons and `ONE_TIME_TOPUP` non-expiring credit packs).
   - Tenants can buy add-ons standalone (`/tenant/billing/addons/*`) or bundled during one-time plan checkout (`POST /tenant/plans/create-order` with `addOns: [{ addOnId, quantity }]`).
   - SuperAdmins can also grant/revoke add-ons or credit top-ups for any tenant (`/sradmin/subscriptions/:tenantId/addons/*`).

6. **Axios Base URL Mapping**:
   - `admin-web` Axios `baseURL` is `${VITE_API_URL}/sradmin`.
   - `tenant-web` Axios `baseURL` is `${VITE_BACKEND_URL}/tenant` (and `${VITE_BACKEND_URL}/tenant/user` for `userApi`).

### 1.1 V1 → V2 Endpoint Mapping Table

#### SuperAdmin (`/sradmin` base)
| V1 Endpoint | V2 Endpoint | Change Summary |
| :--- | :--- | :--- |
| `GET /sradmin/plans/features` | `GET /sradmin/plans/registry` | Returns canonical 22-key `ENTITLEMENT_REGISTRY` + `categories` |
| `POST /sradmin/plans/features/create` | *(Removed)* | Registry is code-defined |
| `DELETE /sradmin/plans/features/:id` | *(Removed)* | Registry is code-defined |
| *(None)* | `PATCH /sradmin/plans/reorder` | Reorders plans by `{ orderedIds }` |
| *(None)* | `/sradmin/addons/*` | Full CRUD + reorder + toggle-status for Add-Ons & Top-Ups |
| `POST /sradmin/admin/subscriptions/:tenantId/manual-activate` | `POST /sradmin/subscriptions/:tenantId/manual-activate` | Mounted at `/sradmin/subscriptions`, not `/sradmin/admin/subscriptions` |
| `PATCH /sradmin/admin/subscriptions/:tenantId` | `/sradmin/subscriptions/:tenantId/*` | Replaced by 14 granular subscription lifecycle & override endpoints |
| *(None)* | `GET/PUT /sradmin/settings/subscription-policy` | Platform-wide `defaultGraceDays`, `trialRetentionDays`, `paidRetentionDays` |

#### Tenant & Public (`/tenant` base)
| V1 Endpoint | V2 Endpoint | Change Summary |
| :--- | :--- | :--- |
| `GET /tenant/plans/public` | `GET /tenant/plans/public?planId=` | Returns `{ plans, tax }` (V1 returned raw array) |
| *(None)* | `GET /tenant/plans/public/:id` | Fetches single public or `HIDDEN_LINK_ONLY` plan (`{ plan, tax }`) |
| *(None)* | `GET /tenant/plans?planId=` | Authenticated tenant plan list + `trialEligibility` + `currentSubscription` + `tax` |
| *(None)* | `POST /tenant/plans/start-trial` | Starts a no-card free trial (`{ planId }`) |
| *(None)* | `POST /tenant/plans/schedule-change` | Schedules plan/cycle change at period end (`{ planId, billingCycle }`) |
| *(None)* | `DELETE /tenant/plans/schedule-change` | Clears scheduled `pendingPlanId` / `pendingBillingCycle` |
| `POST /tenant/plans/create-order` | `POST /tenant/plans/create-order` | Uses `billingCycle` (not `billingType`) + optional `addOns: [{ addOnId, quantity }]` |
| `POST /tenant/plans/verify-payment` | `POST /tenant/plans/verify-order` | Renamed; uses `billingCycle` + optional `addOns` |
| `POST /tenant/plans/create-paid-subscription` | `POST /tenant/plans/create-subscription` | Renamed; uses `billingCycle`; supports card-required trials too |
| `POST /tenant/plans/verify-paid-subscription` | `POST /tenant/plans/verify-subscription` | Renamed; uses `billingCycle` |
| `GET /tenant/settings/tax/public` | *(Embedded in responses)* | `tax` object is returned inside `/plans/public`, `/plans`, `/billing/addons`, and `/billing/overview` |
| `GET /tenant/plans/billing` | `GET /tenant/billing/overview` (or `/tenant/billing/details`) | Moved under `/tenant/billing` |
| `GET /tenant/plans/billing/invoice/:paymentId` | `GET /tenant/billing/payments/:paymentId/invoice` | Also added `GET /tenant/billing/invoices/:invoiceId/download` |
| *(None)* | `/tenant/billing/addons/*` | Self-serve Add-On & AI Credit Top-Up catalog, checkout, and cancellation |

---

## 2. Backend Domain & Business Rules

### 2.1 Subscription Status State Machine (`SubscriptionStatus`)
Every `TenantSubscription` row (`tenantId` PK) has one of 6 statuses:
- `trialing`: In an active free trial (`planPeriodEnd > now`). Full plan entitlements apply.
- `active`: Paid and current (`planPeriodEnd > now`). Full plan + active add-on + override entitlements apply.
- `cancel_at_period_end`: Tenant requested cancellation; autopay is disabled, but full paid access continues until `planPeriodEnd`. Can be reactivated via `POST /tenant/billing/reactivate` before `planPeriodEnd`.
- `payment_failed`: Billing period ended or renewal charge failed, and tenant is inside their **Grace Period** (`gracePeriodEnd > now`). Full access continues while in grace, but grace days accrue as **Grace Debt**.
- `paused`: Subscription is paused (by tenant or SuperAdmin). Workspace writes/reads are blocked by `subscriptionAccess` (`402 SUBSCRIPTION_PAUSED`) except billing/profile routes so the tenant can resume (`POST /tenant/billing/resume`).
- `expired`: Trial, paid period, or grace period has ended (or force-expired by SuperAdmin). Workspace is in **Read-Only Mode** (`GET/HEAD/OPTIONS` allowed; `POST/PUT/PATCH/DELETE` blocked with `402 SUBSCRIPTION_EXPIRED` except billing/plan/auth routes). `dataDeletionDate` indicates when retention ends.

### 2.2 Free-Until Override (`freeUntilDate`)
- SuperAdmin can set `freeUntilDate` on a tenant's subscription (`PUT /sradmin/subscriptions/:tenantId/free-until`).
- While `freeUntilDate > now`, `subscriptionAccess` grants full platform access regardless of `subscriptionStatus`.

### 2.3 Grace Period & Grace Debt Rules
- When a paid subscription's `planPeriodEnd` passes without renewal, it enters `payment_failed` for `sub.gracePeriodDays ?? platformSettings.defaultGraceDays` days.
- Each day spent in grace accrues `graceDebtDays`.
- When the tenant later renews or activates a plan:
  - **Same or lower monthly-equivalent price**: Accrued `graceDebtDays` are **deducted** from the new `planPeriodEnd` (clamped to a minimum of `now + 1 day`).
  - **Higher monthly-equivalent price (Upgrade)**: Accrued `graceDebtDays` are **forgiven** (`debtForgiven: true`).

### 2.4 Free Trial Rules
- At most **one** `ACTIVE` + `PUBLIC` plan can have `hasTrial: true` at any time.
- Trial modes:
  - **No-Card Trial (`trialRequiresCard: false`)**: Activated via `POST /tenant/plans/start-trial` (`{ planId }`). No Razorpay call required.
  - **Card-Required Trial (`trialRequiresCard: true`)**: Activated via `POST /tenant/plans/create-subscription` -> Razorpay mandate authorization (`start_at = now + trialDays`) -> `POST /tenant/plans/verify-subscription`.
- **Trial Abuse Prevention**: A tenant is only eligible for a trial if:
  1. `sub.planActivatedAt` is `null` and `sub.subscriptionStatus === "expired"` (never had a subscription),
  2. Their email is not in `TrialEmailRegistry`, and
  3. They have zero `SUCCESS` rows in `Payment`.

### 2.5 Entitlement Resolution Hierarchy
Computed by `src/lib/entitlements/entitlement.service.js`:
1. **Base Plan value** (`SubscriptionPlan.entitlements[key]`, falling back to `ENTITLEMENT_REGISTRY[key].default`). If subscription is `expired` or `paused` (and not under `freeUntilDate`), numeric limits/quotas drop to `0` and booleans to `false`.
2. **+ Active Recurring Add-Ons (`TenantAddOn`)**:
   - For numeric keys (`LIMIT`, `QUOTA`, `CREDIT_POOL`): sums `extractAddOnUnits(addOn) * quantity` across all `active` / `cancel_at_period_end` `TenantAddOn` rows where `expiresAt` is `null` or `> now`. (If base plan is `-1` unlimited, result stays `-1`).
   - For `BOOLEAN` / `INTEGRATION` keys: logical OR (`true` if base plan OR any active add-on enables it).
3. **Per-Tenant Custom Override (`TenantSubscription.customLimitsOverride[key]`)**:
   - If set by SuperAdmin (`PUT /sradmin/subscriptions/:tenantId/limits`), **wins unconditionally** over `(Base Plan + Add-Ons)` (`source: "OVERRIDE"`).
4. **Perpetual Credit Pool (`TenantCreditPool`)**:
   - For `CREDIT_POOL` keys (`ai_credits_per_month`), monthly plan allowance is consumed first; once monthly allowance reaches `0`, consumption automatically spills over into the non-expiring `TenantCreditPool` balance (`granted - consumed`) purchased via `ONE_TIME_TOPUP` packs.

---

## 3. Canonical Entitlement Registry (22 Keys)

Returned by `GET /sradmin/plans/registry`.

| Key | Type | Category | Default | Unit | `addOnStackable` | `topUpEligible` | Label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `team_members_max` | `LIMIT` | `CAPACITY` | `1` | `seats` | `true` | `false` | Team Members (Agent Seats) |
| `whatsapp_numbers_max` | `LIMIT` | `CAPACITY` | `1` | `numbers` | `true` | `false` | Connected WhatsApp Numbers |
| `templates_max` | `LIMIT` | `CAPACITY` | `5` | `templates` | `true` | `false` | Message Templates |
| `quick_replies_max` | `LIMIT` | `CAPACITY` | `10` | `replies` | `true` | `false` | Quick Replies |
| `chatbots_max` | `LIMIT` | `CAPACITY` | `0` | `flows` | `true` | `false` | Automation Flows / Chatbots |
| `contacts_max` | `LIMIT` | `CAPACITY` | `500` | `contacts` | `true` | `false` | Contacts Stored |
| `custom_fields_max` | `LIMIT` | `CAPACITY` | `3` | `fields` | `true` | `false` | Custom Contact Fields |
| `tags_max` | `LIMIT` | `CAPACITY` | `5` | `tags` | `true` | `false` | Contact Tags |
| `broadcasts_per_month` | `QUOTA` | `QUOTA` | `1` | `campaigns / month` | `true` | `false` | Broadcast Campaigns / Month |
| `broadcast_recipients_per_month` | `QUOTA` | `QUOTA` | `500` | `recipients / month` | `true` | `false` | Broadcast Recipients / Month |
| `ai_credits_per_month` | `CREDIT_POOL` | `QUOTA` | `0` | `credits / month` | `true` | `true` | AI Credits |
| `ai_features_enabled` | `BOOLEAN` | `FEATURES` | `false` | `null` | `false` | `false` | AI Assistant & Smart Replies |
| `webrtc_calling` | `BOOLEAN` | `FEATURES` | `false` | `null` | `true` | `false` | WhatsApp & WebRTC Calling |
| `advanced_analytics` | `BOOLEAN` | `FEATURES` | `false` | `null` | `true` | `false` | Advanced Analytics & Reports |
| `api_webhooks_access` | `BOOLEAN` | `FEATURES` | `false` | `null` | `true` | `false` | REST API & Webhooks |
| `priority_support` | `BOOLEAN` | `SUPPORT` | `false` | `null` | `true` | `false` | Priority Support |
| `integrations_max` | `LIMIT` | `INTEGRATIONS` | `0` | `integrations` | `true` | `false` | Active Third-Party Integrations |
| `integration_shopify` | `INTEGRATION` | `INTEGRATIONS` | `false` | `null` | `true` | `false` | Shopify Integration |
| `integration_woocommerce` | `INTEGRATION` | `INTEGRATIONS` | `false` | `null` | `true` | `false` | WooCommerce Integration |
| `integration_zoho` | `INTEGRATION` | `INTEGRATIONS` | `false` | `null` | `true` | `false` | Zoho CRM Integration |
| `integration_google_sheets` | `INTEGRATION` | `INTEGRATIONS` | `false` | `null` | `true` | `false` | Google Sheets Integration |
| `integration_razorpay` | `INTEGRATION` | `INTEGRATIONS` | `false` | `null` | `true` | `false` | Razorpay Payment Links |

- **Numeric value convention**: Integer `>= 0`, or `-1` meaning **Unlimited**.
- **Boolean value convention**: `true` or `false`.

---

## 4. SuperAdmin Backend Endpoints (`/sradmin` base)

All endpoints require SuperAdmin JWT (`verifySuperAdmin`) and return `{ success: true, message: string, data: ... }`.

### 4.1 Plans (`/sradmin/plans`)

#### `GET /sradmin/plans/registry`
Returns the canonical entitlement registry metadata.
- **Response `data`**:
  ```json
  {
    "categories": ["CAPACITY", "QUOTA", "FEATURES", "INTEGRATIONS", "SUPPORT"],
    "entitlements": [
      {
        "key": "team_members_max",
        "type": "LIMIT",
        "category": "CAPACITY",
        "default": 1,
        "unit": "seats",
        "label": "Team Members (Agent Seats)",
        "description": "Maximum concurrent agent accounts in the workspace",
        "addOnStackable": true,
        "topUpEligible": false
      }
    ]
  }
  ```

#### `GET /sradmin/plans`
Lists all plans ordered by `sortOrder ASC, createdAt ASC`.
- **Query Params (all optional)**:
  - `status`: `"ACTIVE" | "INACTIVE" | "ALL"` (defaults to `"ALL"`)
  - `planType`: `"REGULAR" | "CUSTOM" | "PROMO"`
  - `visibility`: `"PUBLIC" | "HIDDEN_LINK_ONLY" | "ADMIN_ONLY"`
  - `customTenantId`: UUID
  - `search`: string (matches `name` or `description`)
- **Response `data`**: Array of plan objects:
  ```json
  [
    {
      "id": "uuid",
      "name": "Growth",
      "description": "For scaling teams",
      "status": "ACTIVE",
      "planType": "REGULAR",
      "visibility": "PUBLIC",
      "sortOrder": 1,
      "badgeText": "Most Popular",
      "customTenantId": null,
      "customTenant": null,
      "monthlyPrice": 2499,
      "quarterlyPrice": 6747,
      "annualPrice": 23990,
      "originalPrice": 2999,
      "offerValidUntil": null,
      "hasTrial": false,
      "trialDays": null,
      "trialRequiresCard": false,
      "razorpayMonthlyPlanId": "plan_...",
      "razorpayQuarterlyPlanId": null,
      "razorpayAnnualPlanId": null,
      "entitlements": {
        "team_members_max": 5,
        "whatsapp_numbers_max": 2,
        "templates_max": 25,
        "quick_replies_max": 50,
        "chatbots_max": 5,
        "contacts_max": 10000,
        "custom_fields_max": 15,
        "tags_max": 25,
        "broadcasts_per_month": 20,
        "broadcast_recipients_per_month": 25000,
        "ai_credits_per_month": 1000,
        "ai_features_enabled": true,
        "webrtc_calling": true,
        "advanced_analytics": true,
        "api_webhooks_access": true,
        "priority_support": false,
        "integrations_max": 3,
        "integration_shopify": true,
        "integration_woocommerce": true,
        "integration_zoho": false,
        "integration_google_sheets": true,
        "integration_razorpay": true
      },
      "activeSubscriberCount": 12,
      "totalSubscriberCount": 15,
      "createdAt": "2026-03-01T00:00:00.000Z",
      "updatedAt": "2026-03-01T00:00:00.000Z"
    }
  ]
  ```

#### `GET /sradmin/plans/:id`
Returns a single plan object with the exact shape above.

#### `POST /sradmin/plans`
Creates a new plan.
- **Request Body & Validation Rules**:
  - `name`: string (`min 2, max 80`), unique.
  - `description`: string (`max 500`, nullable/optional).
  - `status`: `"ACTIVE" | "INACTIVE"` (default `"ACTIVE"`).
  - `planType`: `"REGULAR" | "CUSTOM" | "PROMO"` (default `"REGULAR"`).
  - `visibility`: `"PUBLIC" | "HIDDEN_LINK_ONLY" | "ADMIN_ONLY"` (default `"PUBLIC"`).
  - `sortOrder`: integer `>= 0` (default `0`).
  - `badgeText`: string (`max 40`, nullable/optional).
  - `customTenantId`: UUID (nullable/optional). **Required** if `planType === "CUSTOM"`; must be `null` otherwise. If `planType === "CUSTOM"`, `visibility` cannot be `"PUBLIC"` and `hasTrial` must be `false`.
  - `monthlyPrice`, `quarterlyPrice`, `annualPrice`: number `>= 0` or `null`. **At least one of the three must be non-null**.
  - `originalPrice`: number `>= 0` or `null`.
  - `offerValidUntil`: ISO datetime string or `null`.
  - `hasTrial`: boolean (default `false`). Only one `ACTIVE` + `PUBLIC` plan can have `hasTrial: true`.
  - `trialDays`: integer `1..365` or `null` (required when `hasTrial: true`; forced to `null` when `hasTrial: false`).
  - `trialRequiresCard`: boolean (default `false`; forced to `false` when `hasTrial: false`).
  - `entitlements`: object mapping registry keys to their values (missing keys are auto-filled with registry defaults; unknown keys or wrong types return `400`).

#### `PUT /sradmin/plans/:id`
Updates an existing plan (partial body of `POST /sradmin/plans`).
- If `monthlyPrice`, `quarterlyPrice`, or `annualPrice` changes, the corresponding `razorpay*PlanId` column is reset to `null` so future checkouts lazily create a new Razorpay Plan while existing autopay subscribers stay grandfathered.

#### `PATCH /sradmin/plans/:id/toggle-status`
Flips `status` between `"ACTIVE"` and `"INACTIVE"`. Discontinuing a plan (`INACTIVE`) hides it from new purchases while keeping existing subscribers running.

#### `PATCH /sradmin/plans/reorder`
- **Request Body**: `{ "orderedIds": ["uuid-1", "uuid-2", ...] }` (`min 1` UUID).
- **Response `data`**: `{ updatedCount: number }`.

#### `DELETE /sradmin/plans/:id`
Hard-deletes a plan **only** if zero `TenantSubscription` rows (`planId` or `pendingPlanId`) and zero `Payment` rows reference it. Otherwise returns `409 Conflict`.

---

### 4.2 Add-Ons & Top-Ups (`/sradmin/addons`)

#### `GET /sradmin/addons`
- **Query Params (optional)**:
  - `type`: `"RECURRING" | "ONE_TIME_TOPUP"`
  - `isActive`: `"true" | "false"`
  - `search`: string
- **Response `data`**: Array of add-on objects:
  ```json
  [
    {
      "id": "uuid",
      "name": "Extra Agent Seat",
      "key": "extra_agent_seat",
      "description": "Adds 1 additional team member seat",
      "type": "RECURRING",
      "billingCycle": "MONTHLY",
      "price": 499,
      "isActive": true,
      "sortOrder": 1,
      "entitlementKey": "team_members_max",
      "entitlementValue": 1,
      "razorpayPlanId": null,
      "createdAt": "...",
      "updatedAt": "...",
      "entitlementMeta": {
        "key": "team_members_max",
        "type": "LIMIT",
        "category": "CAPACITY",
        "label": "Team Members (Agent Seats)",
        "unit": "seats",
        "addOnStackable": true,
        "topUpEligible": false
      },
      "activeTenantCount": 3,
      "totalAssignmentCount": 5
    }
  ]
  ```

#### `GET /sradmin/addons/:id`
Returns a single add-on object with the shape above.

#### `POST /sradmin/addons`
- **Request Body & Validation Rules**:
  - `name`: string (`min 2, max 100`).
  - `key`: lowercase snake_case (`^[a-z][a-z0-9_]{1,62}$`), unique.
  - `description`: string (`max 500`, optional/nullable).
  - `type`: `"RECURRING" | "ONE_TIME_TOPUP"`.
  - `billingCycle`:
    - If `type === "RECURRING"`: required `"MONTHLY" | "QUARTERLY" | "ANNUAL"`.
    - If `type === "ONE_TIME_TOPUP"`: `"ONE_TIME"` (or omitted/null, auto-set to `"ONE_TIME"`).
  - `price`: number `>= 0`.
  - `entitlementKey`: valid key from `ENTITLEMENT_REGISTRY`.
    - If `type === "RECURRING"`: key must have `addOnStackable: true`.
    - If `type === "ONE_TIME_TOPUP"`: key must have `topUpEligible: true` (`ai_credits_per_month`).
  - `entitlementValue`:
    - For numeric keys (`LIMIT`, `QUOTA`, `CREDIT_POOL`): positive integer `>= 1` (units granted per quantity `1`).
    - For `BOOLEAN` / `INTEGRATION` keys: must be `true`.
  - `isActive`: boolean (default `true`).
  - `sortOrder`: integer `>= 0` (default `0`).

#### `PUT /sradmin/addons/:id`
- **Mutable fields**: `name, description, billingCycle, price, entitlementKey, entitlementValue`. (`key` and `type` are immutable; sending them returns `400` because the schema is `.strict()`).
- Changing `price` or `billingCycle` clears `razorpayPlanId` (`razorpayPlanIdReset: true`).

#### `PATCH /sradmin/addons/:id/toggle-status`
Flips `isActive` between `true` and `false`.

#### `PATCH /sradmin/addons/reorder`
- **Request Body**: `{ "orderedIds": ["uuid-1", "uuid-2"] }`.

#### `DELETE /sradmin/addons/:id`
Hard-deletes only if `tenantAddOns`, `payments`, and `invoices` counts are `0`. Otherwise returns `409`.

---

### 4.3 Subscriptions Management (`/sradmin/subscriptions`)

#### `GET /sradmin/subscriptions`
Paginated list of tenant subscriptions.
- **Query Params**:
  - `page`: integer `>= 1` (default `1`)
  - `limit`: integer `1..100` (default `20`)
  - `status`: `"trialing" | "active" | "cancel_at_period_end" | "payment_failed" | "expired" | "paused"` (optional)
  - `planId`: UUID (optional)
  - `search`: string (optional, searches `tenant.tenantName` and `tenant.email`)
  - `expiringWithinDays`: integer `1..365` (optional)
  - `sortBy`: `"updatedAt" | "planPeriodEnd"` (default `"updatedAt"`)
  - `sortOrder`: `"asc" | "desc"` (default `"desc"`)
- **Response `data`**: `{ items: [...], pagination: { page, limit, total, totalPages } }`
  - Each item in `items` has: `tenantId, planId, currentPlan, billingCycle, subscriptionStatus, planPeriodStart, planPeriodEnd, gracePeriodEnd, freeUntilDate, autopayEnabled, pendingPlanId, hasCustomLimits, updatedAt, tenant: { id, tenantName, email, status, isActive }, plan: { id, name, planType } | null`.

#### `GET /sradmin/subscriptions/:tenantId`
Full subscription inspection for a single tenant.
- **Response `data`**:
  ```json
  {
    "tenant": { "id": "uuid", "tenantName": "Acme", "email": "a@acme.com", "phone": "...", "status": "ACTIVE", "isActive": true, "createdAt": "..." },
    "subscription": {
      "tenantId": "uuid",
      "planId": "uuid",
      "planActivatedAt": "...",
      "billingCycle": "MONTHLY",
      "currentPlan": "Growth",
      "subscriptionStatus": "active",
      "planPeriodStart": "...",
      "planPeriodEnd": "...",
      "cancelRequestedAt": null,
      "cancellationReason": null,
      "reactivatedAt": null,
      "freeUntilDate": null,
      "dataDeletionDate": null,
      "gracePeriodDays": null,
      "gracePeriodEnd": null,
      "graceDebtDays": 0,
      "graceDebtPlanPrice": null,
      "customLimitsOverride": {},
      "razorpaySubscriptionId": "sub_...",
      "autopayEnabled": true,
      "autopayMethod": "card",
      "pendingPlanId": null,
      "pendingBillingCycle": null,
      "plan": { "id": "uuid", "name": "Growth", "planType": "REGULAR", "status": "ACTIVE", "customTenantId": null, "monthlyPrice": 2499, "quarterlyPrice": 6747, "annualPrice": 23990 },
      "pendingPlan": null
    },
    "effectiveGraceDays": 5,
    "hasEverPaid": true,
    "addOns": [
      {
        "id": "tenant-addon-uuid",
        "tenantId": "uuid",
        "addOnId": "addon-uuid",
        "status": "active",
        "source": "ADMIN_GRANT",
        "quantity": 2,
        "startsAt": "...",
        "expiresAt": null,
        "razorpaySubscriptionId": null,
        "addOn": { "id": "addon-uuid", "name": "Extra Agent Seat", "key": "extra_agent_seat", "type": "RECURRING", "billingCycle": "MONTHLY", "price": 499, "entitlementKey": "team_members_max", "entitlementValue": 1 }
      }
    ],
    "entitlements": {
      "team_members_max": {
        "value": 7,
        "type": "LIMIT",
        "category": "CAPACITY",
        "unit": "seats",
        "label": "Team Members (Agent Seats)",
        "isUnlimited": false,
        "source": "ADDON",
        "breakdown": { "planBase": 5, "addOnsBonus": 2, "overrideValue": null }
      }
    },
    "usage": {
      "usageWindow": { "start": "...", "end": "...", "source": "SUBSCRIPTION_PERIOD" },
      "entitlements": {
        "team_members_max": {
          "value": 7,
          "used": 3,
          "remaining": 4,
          "percentUsed": 43,
          "isExhausted": false
        }
      },
      "creditPools": {
        "ai_credits_per_month": { "granted": 500, "consumed": 120, "remaining": 380 }
      }
    },
    "recentPayments": [],
    "recentInvoices": []
  }
  ```

#### `POST /sradmin/subscriptions/:tenantId/extend`
- **Allowed statuses**: `trialing | active | cancel_at_period_end | payment_failed | paused`.
- **Body**: `{ "days": 14, "reason": "Optional note" }` (`days`: integer `1..3650`).
- **Response `data`**: `{ subscription, daysAdded, previousPeriodEnd, newPeriodEnd, statusRestored }`.

#### `POST /sradmin/subscriptions/:tenantId/extend-trial`
- **Allowed status**: `trialing` only.
- **Body**: `{ "days": 7, "reason": "Optional note" }` (`days`: integer `1..365`).
- **Response `data`**: `{ subscription, daysAdded, previousPeriodEnd, newPeriodEnd }`.

#### `POST /sradmin/subscriptions/:tenantId/change-plan`
- **Body (Discriminated union on `mode`)**:
  1. **Immediate change**:
     ```json
     {
       "mode": "IMMEDIATE",
       "planId": "uuid",
       "billingCycle": "MONTHLY",
       "detachAutopay": false,
       "reason": "Optional note"
     }
     ```
     *(Note: If the tenant has live Razorpay autopay enabled, backend returns `409` unless `detachAutopay: true` is passed, which cancels the old Razorpay subscription and sets `autopayEnabled: false`).*
  2. **Schedule at period end** (requires `subscriptionStatus === "active"`):
     ```json
     {
       "mode": "AT_PERIOD_END",
       "planId": "uuid",
       "billingCycle": "MONTHLY",
       "reason": "Optional note"
     }
     ```
  3. **Clear scheduled change**:
     ```json
     {
       "mode": "CLEAR_PENDING",
       "reason": "Optional note"
     }
     ```
- **Response `data`**: `{ mode, subscription, warnings: [] }`.

#### `POST /sradmin/subscriptions/:tenantId/manual-activate`
Records an offline payment, generates an Invoice + PDF, emails the tenant, settles/forgives grace debt, and activates the subscription.
- **Body**:
  - `planId`: UUID (required, must be `ACTIVE`; if `CUSTOM`, must belong to `tenantId`).
  - `billingCycle`: `"MONTHLY" | "QUARTERLY" | "ANNUAL"` (required).
  - `amount`: number `>= 0`, `<= 10000000` (required).
  - `durationDays`: integer `1..3650` (optional; if omitted, uses `billingCycle` calendar months).
  - `paymentMethod`: `"BANK_TRANSFER" | "UPI" | "CHEQUE" | "CASH" | "OTHER"` (default `"BANK_TRANSFER"`).
  - `paymentRef`: string `min 2, max 120` (required; idempotency-checked per tenant).
  - `paidAt`: ISO datetime string (optional; defaults to `now`).
  - `carryOverRemainingDays`: boolean (default `true`; carries over remaining paid days if renewing the same plan).
  - `notes`: string `max 500` (optional).
- **Response `data`**: `{ subscription, payment: { id, totalAmount, status }, invoice: { id, invoiceNumber, pdfUrl }, debt: { outcome, recordedDays, deductedDays }, carriedDays, warnings }`.

#### `POST /sradmin/subscriptions/:tenantId/pause`
- **Allowed statuses**: `active | trialing | cancel_at_period_end`.
- **Body**: `{ "reason": "Optional note" }`.
- **Response `data`**: `{ subscription, warnings }`.

#### `POST /sradmin/subscriptions/:tenantId/reactivate`
- **Allowed statuses**: `paused | cancel_at_period_end | expired`.
- **Body**:
  - `days`: integer `1..3650` (optional — **only allowed when status is `expired`**).
  - `planId`: UUID (optional — **only allowed when status is `expired`**).
  - `billingCycle`: `"MONTHLY" | "QUARTERLY" | "ANNUAL"` (optional — **only allowed when status is `expired`**).
  - `activateAs`: `"ACTIVE" | "TRIAL"` (optional — **only allowed when status is `expired`**).
  - `reason`: string `max 500` (optional).
- **Response `data`**: `{ kind: "RESUMED" | "UNCANCELLED" | "REACTIVATED", subscription, warnings }`.

#### `POST /sradmin/subscriptions/:tenantId/expire`
Immediately expires a subscription, computes `dataDeletionDate`, and sets active recurring add-ons to `cancel_at_period_end`.
- **Body**: `{ "reason": "Required reason (min 3 chars)" }`.
- **Response `data`**: `{ subscription, graceDebtDays, retentionDays, warnings }`.

#### `PUT /sradmin/subscriptions/:tenantId/limits`
Replaces `customLimitsOverride` on `TenantSubscription`.
- **Body**: `{ "limits": { "team_members_max": 20, "ai_features_enabled": true }, "reason": "Optional" }` (send `{ "limits": {} }` to clear all overrides).
- **Response `data`**: `{ changed, customLimitsOverride, changes }`.

#### `PUT /sradmin/subscriptions/:tenantId/grace`
Sets per-tenant `gracePeriodDays` override.
- **Body**: `{ "gracePeriodDays": 10, "reason": "Optional" }` (`0..90`, or `null` to use platform default).
- **Response `data`**: `{ changed, gracePeriodDays, effectiveGraceDays, gracePeriodEnd, graceEndExtended }`.

#### `PUT /sradmin/subscriptions/:tenantId/free-until`
Sets or clears `freeUntilDate`.
- **Body**: `{ "freeUntilDate": "2026-12-31T23:59:59.000Z", "reason": "Optional" }` (must be in the future and `<= 10 years`, or `null` to clear).
- **Response `data`**: `{ changed, freeUntilDate }`.

#### `POST /sradmin/subscriptions/:tenantId/addons/grant`
Grants a complimentary add-on or AI credit top-up to a tenant.
- **Body**:
  - `addOnId`: UUID (required).
  - `quantity`: integer `1..1000` (default `1`).
  - `expiresAt`: ISO datetime string in the future or `null` (must be omitted/`null` if `addOn.type === "ONE_TIME_TOPUP"`).
  - `reason`: string `max 500` (optional).
- **Response `data`**:
  - For `ONE_TIME_TOPUP`: `{ kind: "TOPUP", addOn: { id, name, key }, credits: { key, granted, consumed, remaining } }`
  - For `RECURRING`: `{ kind: "RECURRING", tenantAddOn, addOn: { id, name, key } }`

#### `POST /sradmin/subscriptions/:tenantId/addons/:tenantAddOnId/revoke`
Revokes an `ADMIN_GRANT` recurring add-on.
- **Body**: `{ "reason": "Optional" }`.
- **Response `data`**: `{ tenantAddOn }`.

---

### 4.4 Tax & Subscription Policy Settings (`/sradmin/settings`)

#### `GET /sradmin/settings/tax` & `PUT /sradmin/settings/tax`
- Reads/updates GST & invoice settings (`gstEnabled`, `gstPercent`, `gstType`, `companyGstNumber`, `pricingType`, `companyName`, `companyEmail`, `companyAddress`, `sacCode`).

#### `GET /sradmin/settings/subscription-policy`
- **Response `data`**: `{ defaultGraceDays: 5, trialRetentionDays: 15, paidRetentionDays: 60, updatedAt: "..." }`

#### `PUT /sradmin/settings/subscription-policy`
- **Body**: `{ "defaultGraceDays": 5, "trialRetentionDays": 15, "paidRetentionDays": 60 }` (`defaultGraceDays`: `0..60`, `trialRetentionDays`: `1..365`, `paidRetentionDays`: `1..730`).

---

## 5. Tenant & Public Backend Endpoints (`/tenant` base)

### 5.1 Auth & Profile Hydration
- **`POST /tenant/login`**, **`POST /tenant/verify-2fa`**, **`POST /tenant/google-auth`**:
  - Return inside `data.tenant`:
    - `subscription`: `{ id, tenantId, planId, currentPlan, planSlug, billingCycle, subscriptionStatus, planPeriodStart, planPeriodEnd, gracePeriodEnd, freeUntilDate, autopayEnabled, pendingPlanId, pendingBillingCycle, dataDeletionDate }`
    - `entitlements`: Resolved map `{ [key]: { value, type, category, unit, label, isUnlimited, source, breakdown } }`
    - `usage`: `{ [key]: { ...entitlement, used, remaining, percentUsed, isExhausted } }`
    - `usageWindow`: `{ start, end, source }`
    - `creditPools`: `{ ai_credits_per_month: { granted, consumed, remaining } }`
- **`GET /tenant/profile`** (Tenant) and **`GET /tenant/user/profile`** (Agent):
  - Return `subscription`, `entitlements`, `usage`, `usageWindow`, and `creditPools` both at `data.user.*` and at the top level of `data.*`.

---

### 5.2 Plans & Checkout (`/tenant/plans`)

#### `GET /tenant/plans/public` (No Auth)
- **Query Params**: `planId` (optional UUID to include an active `HIDDEN_LINK_ONLY` promo plan).
- **Response `data`**:
  ```json
  {
    "plans": [
      {
        "id": "uuid",
        "name": "Starter",
        "slug": "starter",
        "description": "Everything you need to launch",
        "badgeText": "Free Trial",
        "isPopular": true,
        "sortOrder": 1,
        "planType": "REGULAR",
        "visibility": "PUBLIC",
        "monthlyPrice": 999,
        "quarterlyPrice": 2697,
        "annualPrice": 9590,
        "originalPrice": 1299,
        "offerValidUntil": null,
        "pricing": {
          "monthly": { "baseAmount": 999, "taxRate": 18, "taxAmount": 179.82, "totalAmount": 1178.82, "gstRegistered": true, "taxLabel": "GST", "currency": "INR" },
          "quarterly": { "baseAmount": 2697, "taxRate": 18, "taxAmount": 485.46, "totalAmount": 3182.46, "gstRegistered": true, "taxLabel": "GST", "currency": "INR" },
          "annual": { "baseAmount": 9590, "taxRate": 18, "taxAmount": 1726.2, "totalAmount": 11316.2, "gstRegistered": true, "taxLabel": "GST", "currency": "INR" }
        },
        "hasTrial": true,
        "trialDays": 7,
        "trialRequiresCard": false,
        "entitlements": { "team_members_max": 3, "ai_features_enabled": true },
        "features": { "team_members_max": 3, "ai_features_enabled": true }
      }
    ],
    "tax": {
      "taxRate": 18,
      "taxLabel": "GST",
      "gstRegistered": true,
      "currency": "INR"
    }
  }
  ```

#### `GET /tenant/plans/public/:id` (No Auth)
- Fetches a single `PUBLIC` or `HIDDEN_LINK_ONLY` active plan by UUID.
- **Response `data`**: `{ plan, tax }`.

#### `GET /tenant/plans` (Authenticated Tenant)
- **Query Params**: `planId` (optional UUID for `HIDDEN_LINK_ONLY` plan).
- **Response `data`**:
  - `plans`: Array of serialized plans (each also includes `isCurrentPlan: boolean`, `isDiscontinued: boolean`). Includes active `PUBLIC` plans + any `CUSTOM` plan assigned to this tenant + the tenant's current plan + any requested `HIDDEN_LINK_ONLY` plan.
  - `trialEligibility`: `{ eligible: boolean, reason: null | "EMAIL_ALREADY_USED_TRIAL" | "ALREADY_HAD_SUBSCRIPTION" | "PRIOR_PAYMENT_EXISTS" }`
  - `currentSubscription`: `{ planId, currentPlan, billingCycle, subscriptionStatus, planPeriodStart, planPeriodEnd, autopayEnabled, pendingPlanId, pendingBillingCycle, gracePeriodEnd, graceDebtDays, freeUntilDate } | null`
  - `tax`: `{ taxRate, taxLabel, gstRegistered, currency }`

#### `POST /tenant/plans/start-trial` (Authenticated Tenant)
Starts a no-card free trial immediately.
- **Body**: `{ "planId": "uuid" }`
- **Response `data`**: `{ subscriptionStatus: "trialing", planId, planName, planSlug, trialDays, planPeriodStart, planPeriodEnd }`

#### `POST /tenant/plans/schedule-change` (Authenticated Tenant)
Schedules a plan or billing cycle change for `planPeriodEnd` (requires `subscriptionStatus === "active"` or `"trialing"`).
- **Body**: `{ "planId": "uuid", "billingCycle": "MONTHLY" | "QUARTERLY" | "ANNUAL" }`
- **Response `data`**: `{ pendingPlanId, pendingPlanName, pendingPlanSlug, pendingBillingCycle, effectiveAt }`

#### `DELETE /tenant/plans/schedule-change` (Authenticated Tenant)
Clears `pendingPlanId` and `pendingBillingCycle`.
- **Response `data`**: `{ pendingPlanId: null, pendingBillingCycle: null }`

#### `POST /tenant/plans/create-order` (Authenticated Tenant — One-Time Razorpay Order)
Creates a Razorpay Order for one billing cycle of a plan, optionally bundled with Add-Ons / AI Credit Top-Ups.
- **Body**:
  ```json
  {
    "planId": "uuid",
    "billingCycle": "MONTHLY",
    "addOns": [
      { "addOnId": "uuid", "quantity": 1 }
    ]
  }
  ```
  (`addOns` is optional, default `[]`).
- **Response `data`**:
  ```json
  {
    "razorpayOrderId": "order_...",
    "razorpayKeyId": "rzp_...",
    "amount": 117882,
    "currency": "INR",
    "plan": { "id": "uuid", "name": "Starter", "slug": "starter", "billingCycle": "MONTHLY" },
    "addOns": [],
    "breakdown": {
      "planBaseAmount": 999,
      "addOnsBaseAmount": 0,
      "baseAmount": 999,
      "taxRate": 18,
      "taxAmount": 179.82,
      "totalAmount": 1178.82,
      "gstRegistered": true,
      "taxLabel": "GST",
      "currency": "INR"
    },
    "prefill": { "name": "Acme", "email": "a@acme.com", "contact": "9999999999" }
  }
  ```

#### `POST /tenant/plans/verify-order` (Authenticated Tenant)
Verifies Razorpay Order signature, activates the plan + any bundled add-ons/top-ups, settles grace debt, generates Invoice + PDF, and emails the tenant.
- **Body**:
  ```json
  {
    "razorpay_order_id": "order_...",
    "razorpay_payment_id": "pay_...",
    "razorpay_signature": "...",
    "planId": "uuid",
    "billingCycle": "MONTHLY",
    "addOns": []
  }
  ```
- **Response `data`**: `{ alreadyProcessed, subscriptionStatus: "active", planId, planName, planSlug, billingCycle, planPeriodStart, planPeriodEnd, invoiceNumber, invoiceId, pdfUrl, debtForgiven, debtDaysDeducted }`

#### `POST /tenant/plans/create-subscription` (Authenticated Tenant — Razorpay Autopay Subscription)
Creates a recurring Razorpay Subscription for a plan (supports both immediate paid Cycle 1 and card-required free trials where `start_at` is deferred by `trialDays`).
- **Body**: `{ "planId": "uuid", "billingCycle": "MONTHLY" | "QUARTERLY" | "ANNUAL" }`
- **Response `data`**:
  ```json
  {
    "razorpaySubscriptionId": "sub_...",
    "razorpayPlanId": "plan_...",
    "razorpayKeyId": "rzp_...",
    "isCardTrial": false,
    "trialDays": 0,
    "startAt": null,
    "plan": { "id": "uuid", "name": "Starter", "slug": "starter", "billingCycle": "MONTHLY" },
    "breakdown": { "baseAmount": 999, "taxRate": 18, "taxAmount": 179.82, "totalAmount": 1178.82, "gstRegistered": true, "taxLabel": "GST", "currency": "INR" },
    "prefill": { "name": "Acme", "email": "a@acme.com", "contact": "9999999999" }
  }
  ```

#### `POST /tenant/plans/verify-subscription` (Authenticated Tenant)
Verifies Razorpay Subscription signature and activates `autopayEnabled: true` (status `"trialing"` if `isCardTrial`, otherwise `"active"`).
- **Body**:
  ```json
  {
    "razorpay_subscription_id": "sub_...",
    "razorpay_payment_id": "pay_...",
    "razorpay_signature": "...",
    "planId": "uuid",
    "billingCycle": "MONTHLY"
  }
  ```
- **Response `data`**: `{ alreadyProcessed, subscriptionStatus, autopayEnabled: true, isCardTrial, planId, planName, planSlug, billingCycle, planPeriodStart, planPeriodEnd, invoiceNumber }`

---

### 5.3 Tenant Self-Serve Add-Ons & Top-Ups (`/tenant/billing/addons`)

#### `GET /tenant/billing/addons`
- **Response `data`**:
  - `catalog`: Array of active `PlanAddOn` items (`id, name, key, slug, description, type, entitlementKey, entitlementValue, amountPerUnit, unitLabel, billingCycle, price, pricing`).
  - `activeAddOns`: Array of tenant's active/cancel_at_period_end `TenantAddOn` rows (`id, addOnId, name, key, slug, type, entitlementKey, entitlementValue, amountPerUnit, quantity, totalGranted, billingCycle, unitPrice, status, source, autopayEnabled, razorpaySubscriptionId, startsAt, expiresAt, cancelledAt, createdAt`).
  - `creditPools`: `{ ai_credits_per_month: { granted, consumed, remaining } }`
  - `canPurchase`: boolean (`true` if base subscription status is `active`, `trialing`, or `cancel_at_period_end`).
  - `subscriptionStatus`: string
  - `tax`: `{ taxRate, taxLabel, gstRegistered, currency }`

#### `POST /tenant/billing/addons/create-order`
Creates a one-time Razorpay Order for a `ONE_TIME_TOPUP` or single-cycle `RECURRING` add-on.
- **Body**: `{ "addOnId": "uuid", "quantity": 1 }` (`quantity: 1..100`).
- **Response `data`**: `{ razorpayOrderId, razorpayKeyId, amount, currency, addOn: { id, name, key, slug, type, billingCycle, quantity, unitPrice, amountPerUnit, totalUnitsGranted }, breakdown, prefill }`.

#### `POST /tenant/billing/addons/verify-order`
- **Body**: `{ "razorpay_order_id": "...", "razorpay_payment_id": "...", "razorpay_signature": "...", "addOnId": "uuid", "quantity": 1 }`.
- **Response `data`**: `{ alreadyProcessed, addOnId, addOnName, addOnSlug, type, quantity, tenantAddOnId, creditsGranted, newPoolBalance, expiresAt, invoiceNumber, pdfUrl }`.

#### `POST /tenant/billing/addons/create-subscription`
Creates a recurring Razorpay Subscription for a `RECURRING` add-on (`quantity: 1..100`).
- **Body**: `{ "addOnId": "uuid", "quantity": 1 }`.
- **Response `data`**: `{ razorpaySubscriptionId, razorpayPlanId, razorpayKeyId, addOn, breakdown, prefill }`.

#### `POST /tenant/billing/addons/verify-subscription`
- **Body**: `{ "razorpay_subscription_id": "...", "razorpay_payment_id": "...", "razorpay_signature": "...", "addOnId": "uuid", "quantity": 1 }`.
- **Response `data`**: `{ alreadyProcessed, tenantAddOnId, addOnId, addOnName, addOnSlug, quantity, status: "active", autopayEnabled: true, startsAt, expiresAt, invoiceNumber, pdfUrl }`.

#### `POST /tenant/billing/addons/:tenantAddOnId/cancel`
Cancels a tenant-purchased recurring add-on at period end and stops its Razorpay autopay. (`ADMIN_GRANT` add-ons return `403`).
- **Body**: `{ "reason": "Optional" }`.
- **Response `data`**: `{ id, status: "cancel_at_period_end", autopayEnabled: false, expiresAt, cancelledAt }`.

---

### 5.4 Tenant Billing Dashboard, Lifecycle & Invoices (`/tenant/billing`)

#### `GET /tenant/billing/overview` (and alias `GET /tenant/billing/details`)
Single read-only payload for the Tenant Billing page.
- **Response `data`**:
  - `tenant`: `{ id, tenantName, businessName, email, phone, address, status, createdAt }`
  - `subscription`:
    - `id, tenantId, planId, currentPlan, planSlug, billingCycle, subscriptionStatus`
    - `planActivatedAt, planPeriodStart, planPeriodEnd, daysRemaining`
    - `autopayEnabled, autopayMethod, razorpaySubscriptionId`
    - `pendingPlanId, pendingBillingCycle, pendingPlan: { id, name, slug, monthlyPrice, quarterlyPrice, annualPrice } | null`
    - `isInGracePeriod, gracePeriodDays, gracePeriodEnd, graceDaysRemaining, graceDebtDays`
    - `isFreeOverrideActive, freeUntilDate, freeAccessNote`
    - `cancelRequestedAt, cancellationReason, dataDeletionDate`
    - `pricing`: `{ baseAmount, taxRate, taxAmount, totalAmount, gstRegistered, taxLabel, currency } | null`
  - `planDetails`: `{ id, name, slug, description, planType, visibility, badgeText, monthlyPrice, quarterlyPrice, annualPrice, entitlements, features } | null`
  - `entitlements`: Resolved map `{ [key]: { value, type, category, unit, label, isUnlimited, source, breakdown } }`
  - `usage`: `{ [key]: { ...entitlement, used, remaining, percentUsed, isExhausted } }`
  - `usageWindow`: `{ start, end, source }`
  - `creditPools`: `{ ai_credits_per_month: { granted, consumed, remaining } }`
  - `activeAddOns`: Array of active `TenantAddOn` items (`id, addOnId, name, key, slug, type, entitlementKey, entitlementValue, amountPerUnit, quantity, totalGranted, billingCycle, status, source, autopayEnabled, startsAt, expiresAt, cancelledAt`)
  - `invoices`: Recent 25 `Invoice` rows
  - `payments`: Recent 25 `Payment` rows
  - `tax`: `{ taxRate, taxLabel, gstRegistered, gstNumber, sacCode, currency }`

#### `POST /tenant/billing/cancel` (and alias `POST /tenant/billing/cancel-autopay`)
Cancels the subscription at `planPeriodEnd` (or keeps `trialing` with `cancelRequestedAt` set) and records the cancellation survey.
- **Body**:
  - `reason`: string `min 2, max 200` (required)
  - `feedback`: string `max 2000` (optional/nullable)
  - `wouldReturn`: boolean (optional/nullable)
  - `missingFeature`, `switchedTo`, `priceFeedback`: string `max 500` (optional/nullable)
  - `rating`: integer `1..5` (optional/nullable)
- **Response `data`**: `{ subscriptionStatus, autopayEnabled: false, accessUntil, cancelRequestedAt, cancellationReason }`.

#### `POST /tenant/billing/reactivate`
Undoes `cancel_at_period_end` while `planPeriodEnd > now`.
- **Response `data`**: `{ subscriptionStatus: "active", planPeriodEnd, autopayEnabled }`.

#### `POST /tenant/billing/pause`
Pauses an `active`, `trialing`, or `cancel_at_period_end` subscription.
- **Response `data`**: `{ subscriptionStatus: "paused", autopayEnabled: false }`.

#### `POST /tenant/billing/resume`
Resumes a `paused` subscription while `planPeriodEnd > now`.
- **Response `data`**: `{ subscriptionStatus, autopayEnabled, planPeriodEnd }`.

#### `GET /tenant/billing/invoices`
- **Query Params**: `page` (`1`), `limit` (`20`), `status` (`"paid" | "failed" | "refunded"`), `purchaseType` (`"PLAN" | "ADDON" | "TOPUP"`).
- **Response `data`**: `{ items: [...Invoice], pagination: { page, limit, total, totalPages } }`.

#### `GET /tenant/billing/payments`
- **Query Params**: `page` (`1`), `limit` (`20`), `status` (`"PENDING" | "SUCCESS" | "FAILED"`), `purchaseType` (`"PLAN" | "ADDON" | "TOPUP"`).
- **Response `data`**: `{ items: [...Payment], pagination: { page, limit, total, totalPages } }`.

#### `GET /tenant/billing/invoices/:invoiceId/download`
Streams `application/pdf` binary (`invoiceId` can be either `invoice.id` UUID or `invoice.invoiceNumber`).

#### `GET /tenant/billing/payments/:paymentId/invoice`
Streams `application/pdf` binary for a completed `Payment` row (lazily creates the `Invoice` + PDF if not yet generated).

---

## 6. Runtime Middleware Error Envelopes (`subscriptionAccess` & `requireEntitlement`)

When a request is blocked by subscription state or plan entitlements, the backend returns `{ success: false, message, code, data? }`:

| HTTP Status | `code` | `data` Shape | Trigger Condition |
| :--- | :--- | :--- | :--- |
| `403` | `TENANT_INACTIVE` | `{ tenantStatus }` | Tenant `isActive === false` or `status === "BLOCKED" / "INACTIVE"` |
| `402` | `NO_SUBSCRIPTION` | `undefined` | Tenant has no `TenantSubscription` row |
| `402` | `SUBSCRIPTION_PAUSED` | `{ subscriptionStatus: "paused", planPeriodEnd }` | Subscription is `paused` (only `/tenant/billing`, `/tenant/plans`, `/tenant/profile` allowed) |
| `402` | `SUBSCRIPTION_EXPIRED` | `{ subscriptionStatus, planPeriodEnd, gracePeriodEnd, dataDeletionDate, readOnly: true }` | Subscription or grace expired and request method is `POST/PUT/PATCH/DELETE` |
| `403` | `FEATURE_NOT_IN_PLAN` | `{ entitlementKey, label, category, type: "BOOLEAN" }` | Boolean feature entitlement resolved to `false` |
| `403` | `INTEGRATION_NOT_IN_PLAN` | `{ entitlementKey, label, category, type: "INTEGRATION" }` | Integration entitlement resolved to `false` |
| `403` | `LIMIT_REACHED` | `{ entitlementKey, label, category, type: "LIMIT", limit, current, remaining: 0, unit, addOnStackable }` | Concurrent resource count `>= limit` |
| `429` | `QUOTA_EXHAUSTED` | `{ entitlementKey, label, category, type: "QUOTA", limit, used, remaining: 0, unit, usageWindow, addOnStackable }` | Monthly window usage `>= limit` |
| `402` | `CREDITS_EXHAUSTED` | `{ entitlementKey: "ai_credits_per_month", label, category, type: "CREDIT_POOL", monthlyAllowance, monthlyUsed, monthlyRemaining: 0, poolRemaining: 0, topUpEligible: true }` | Both monthly AI allowance and perpetual credit pool are exhausted |
```