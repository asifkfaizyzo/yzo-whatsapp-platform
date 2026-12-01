
##  Masterclass — How the Sudo Reply Plans & Entitlements System Works

In traditional apps, plans have hardcoded columns in the database (`max_users`, `max_contacts`). Every time you add a new feature, you have to run database migrations.

Your backend uses a **V2 Dynamic Entitlement Engine**. Here is how the whole machine works from end to end:

### 1. The Entitlement Registry (`registry.js`)
Think of `registry.js` as the **Master Dictionary** of every capability in Sudo Reply. There are 29 capabilities organized into 11 categories (`TEAM`, `AUDIENCE`, `AUTOMATION`, `MESSAGING`, `STORAGE`, `API`, `AI`, `CALLING`, `CHANNELS`, `INTEGRATIONS`, `FEATURES`).

Every capability has **3 properties**:

#### A. Data Type (`type`)
1. **`INT` (Numeric Quotas)**:
   * `-1` = **Unlimited** (Tenant is never blocked).
   * `0` = **Disabled / Blocked** (Tenant cannot use this at all).
   * `> 0` = **Exact Limit** (e.g., `maxAgents: 5` means up to 5 team members).
2. **`BOOLEAN` (Feature Toggles)**:
   * `true` = Feature is unlocked (e.g., `enableWhatsappCalling: true`).
   * `false` = Feature is locked.
3. **`STRING_ARRAY` (Catalog Whitelists)**:
   * A list of allowed modules from a strict catalog:
     * `allowedChannels`: `["WHATSAPP", "INSTAGRAM", "MESSENGER"]`
     * `allowedIntegrations`: `["SHOPIFY", "WOOCOMMERCE", "ZOHO", "GOOGLE_SHEETS", "RAZORPAY"]`

#### B. Enforcement Mechanism (`usage`)
How does the backend actually stop a tenant when they hit a limit?
1. **`STATIC` (Database Row Count)**:
   * Checked live against database tables. For example, when a tenant creates a new Agent, the backend counts rows in the `User` table and compares it to `maxAgents`.
2. **`METERED` (Monthly Resetting Counter)**:
   * Tracked in the `TenantUsage` table per billing cycle (`maxBroadcasts`, `maxCampaigns`).
   * **Smart Rollover**: When a tenant sends a broadcast, the backend consumes their monthly plan quota first. If they hit 100% of their monthly plan quota, it automatically checks `TenantCreditPool` (one-time top-up credits they bought, which **never expire** at month-end).
3. **`CONFIG` (Throughput Parameter)**:
   * Doesn't block creation, but configures system speed (e.g., `messagingSpeed: 40` messages/second in BullMQ workers).

#### C. Enforcement Status (`implemented: true | false`)
In `registry.js`, some entitlements have `implemented: true` (actively enforced in backend routes right now, like `maxAgents`, `maxContacts`, `maxTags`, `maxAutomations`, `maxCampaigns`, `maxBroadcasts`, `enableWhatsappCalling`, `enableCampaignScheduler`) and others have `implemented: false` (placeholders for roadmap features like `enableAiVoice`, `enableCustomRoles` so you can price and advertise them on plans today).

---

### 2. How a Tenant's Final Limits Are Calculated (The Resolution Pyramid)
When a tenant tries to do something in the app, `entitlement.service.js` calculates their limit using this **3-level priority pyramid**:

```
   [ 1. SuperAdmin Custom Override (Highest Priority) ]
   If you manually overrode a specific tenant's limit in Tenant Details,
   that value wins immediately.
                          ⬇ (If no override)
   [ 2. Base Plan Entitlement + Active Recurring Add-Ons ]
   • INT: Base Plan number + (Add-On number × Quantity).
   • BOOLEAN: True if EITHER Base Plan OR Add-On is true.
   • STRING_ARRAY: Combined list of Base Plan + Add-On items.
                          ⬇ (If key not set on Plan)
   [ 3. Registry Default (Safety Net) ]
   Falls back to the default value in registry.js so the app never crashes.
```

---

### 3. The 3 Plan Types & Visibility Modes

| Plan Type | Purpose | Rules Enforced by Backend |
| :--- | :--- | :--- |
| **`REGULAR`** | Standard tiers (e.g., *Starter, Growth, Scale*) | Monthly price must be $\ge ₹1$. Can be `PUBLIC`, `HIDDEN_LINK_ONLY`, or `ADMIN_ONLY`. |
| **`PROMO`** | Limited-time offers (e.g., *Diwali Offer, Launch Deal*) | Monthly price must be $\ge ₹1$. Usually paired with `originalPrice` (strikethrough price) and `offerValidUntil` (expiry date). |
| **`CUSTOM`** | Bespoke deal negotiated for **1 specific tenant** | • Requires `customTenantId` (must be an active tenant).<br>• Forced to `ADMIN_ONLY` visibility.<br>• Cannot have a free trial (`hasTrial = false`).<br>• **Can have ₹0 price** (useful for free pilot accounts or offline enterprise contracts). |

---

### 4. The Plan Lifecycle & Why "Edit Locks" Exist

```
  [ CREATE PLAN ]
         │
         ▼
    🟢 ACTIVE  ◄─────────────────────────┐
  (Visible to new buyers)                │ (Reactivate)
         │                               │
         │ (Deprecate / Toggle Status)   │
         ▼                               │
    🟡 INACTIVE ("Deprecated") ──────────┘
  (Hidden from new buyers; existing
   subscribers stay active & renew)
         │
         │ (Once Active Subscribers == 0)
         ▼
    ⚪ ARCHIVED (Permanent Freeze)
  (Hidden from default admin list;
   preserves historical invoices/payments)
```

* **Why do Price & Entitlements Lock (`locks.editLocked = true`)?**
  Once a single tenant is subscribed to a plan (or has a live Razorpay AutoPay mandate), Razorpay locks the billing amount on their end, and your tenant has paid for specific quotas.
  * **While Locked**: You **can** still edit cosmetic fields (`name`, `description`, `badgeText`, `visibility`, `sortOrder`, `originalPrice`, `offerValidUntil`, `hasTrial`, `trialDays`) AND you **can** add a price for a cycle that was previously empty (e.g., adding an Annual Price to a Monthly-only plan). You **cannot** change existing cycle prices or entitlements.
  * **How to change prices/quotas for an active plan**: Click **Duplicate Plan** (proposed below) $\rightarrow$ save as *"Growth v2"* $\rightarrow$ **Deprecate** the old *"Growth v1"* plan.
* **Hard Delete vs. Archive**:
  * **Delete (`DELETE`)** is only allowed if a plan was created by mistake and has **zero history** (no tenant ever subscribed, paid, or started checkout on it).
  * If a plan was ever used in the past, you **Deprecate** it first, and once `activeSubscribers === 0`, you **Archive** it.

---
