# Tenant & Subscription Status Definitions and Lifecycle Specification

---

## 1. Tenant Onboarding Status

`Tenant.onboardingStatus` tracks the tenant’s initial registration, credentials setup, and first-time plan activation progress.

```
[ Self-Signup ] ──► PENDING ──► ONBOARDING (Steps 1–5) ──► ONBOARDING (Step 6: Plan Selection)
                                                                     │
[ Admin-Created ] ────────────► ONBOARDING (Steps 1–5) ──────────────┤
                                                                     ▼
                                                   [ Plan Activation Event ]
                                                   - Mode 1: Admin Complimentary
                                                   - Mode 2: Admin Paid Offline
                                                   - Mode 3 / Self: Online Checkout Paid
                                                                     │
                                                                     ▼
                                                           COMPLETED (Permanent)
```

### Self Sign-Up Flow
* **`PENDING`**
  - The user has completed the initial registration step (e.g., email/phone OTP verification) but has not yet created their username and password.
  - Accounts in this state are temporary and subject to automated cleanup/deletion if onboarding is abandoned.
* **`ONBOARDING`**
  - The user has created their username and password.
  - The tenant progresses through initial setup steps (workspace setup, team invites, profile configuration).
  - The account remains in `ONBOARDING` at Step 6 (Subscription/Plan Selection) until a subscription plan is activated.
* **`COMPLETED`**
  - A subscription plan has been activated for the tenant (via self-checkout, free trial activation, or admin assignment).
  - Once activated, the tenant transitions to `COMPLETED`.

### Admin Sign-Up Flow
* **`PENDING`**
  - Admin-created accounts **do not** have a `PENDING` state. Because credentials and tenant records are provisioned directly by the administrator, they enter `ONBOARDING` immediately.
* **`ONBOARDING`**
  - Admin-created accounts start in `ONBOARDING`.
  - If the administrator creates the tenant without an immediate active plan, or assigns a plan via **Mode 3 (Require Online Payment)**, the tenant stays in `ONBOARDING`.
* **`COMPLETED`**
  - An admin-created account transitions to `COMPLETED` when:
    1. An administrator activates a plan via **Mode 1 (Complimentary)** or **Mode 2 (Paid Offline)**.
    2. The tenant logs in and completes online checkout for a public plan or an admin-staged plan (**Mode 3**).

### The Invariant Permanence Rule
> **`COMPLETED` status is permanent.**
>
> Once an account reaches `COMPLETED`, it **never** reverts to `PENDING` or `ONBOARDING`. Subsequent subscription expirations, payment failures, cancellations, and renewals are handled strictly by **Tenant Subscription Status**.

---

## 2. Tenant Account Status

`Tenant.accountStatus` is strictly independent of onboarding and subscription status. It controls system-wide authentication and administrative access locks.

* **`ACTIVE`**
  - The tenant account is in good standing. Users can authenticate and log in (application feature access remains governed by Subscription Status).
* **`BLOCKED`**
  - An administrator has manually locked the tenant account.
  - All users under this tenant are immediately prevented from logging in, and all API tokens are rejected.
  - Applied regardless of whether a subscription is actively paid.
* **`DELETED`**
  - An administrator has soft-deleted the tenant.
  - Tenant data is archived/deactivated, and the tenant slug/subdomain is released according to retention policy.
* **Login Tracking**
  - Login history is tracked via `lastLoginAt`. No separate `INACTIVE` account state is required.

---

## 3. Subscription Plan Types, Visibility & Attributes

```
┌────────────────────────────────────────────────────────────────────────┐
│                        SUBSCRIPTION PLAN MODEL                         │
├────────────────────┬───────────────────┬───────────────────────────────┤
│ Attribute          │ Allowed Values    │ Purpose & Security Rule       │
├────────────────────┼───────────────────┼───────────────────────────────┤
│ planType           │ REGULAR           │ Standard catalog plan.        │
│                    │ CUSTOM            │ Negotiated bespoke template.  │
├────────────────────┼───────────────────┼───────────────────────────────┤
│ visibility         │ PUBLIC            │ Listed in public & tenant     │
│                    │                   │ discovery catalogs.           │
│                    │ HIDDEN            │ Omitted from all catalogs.    │
├────────────────────┼───────────────────┼───────────────────────────────┤
│ isPromo            │ true / false      │ Visual card badging only.     │
│                    │ (default: false)  │ Highlight borders & ribbons.  │
└────────────────────┴───────────────────┴───────────────────────────────┘
```

### Plan Types (`PlanType`)
1. **`REGULAR`**
   - Standard offerings available for self-service purchase.
   - Can be configured as `PUBLIC` (shown in pricing grids) or `HIDDEN` (accessible via direct checkout link `/checkout?planId=<id>`).
2. **`CUSTOM`**
   - Bespoke, enterprise, or negotiated plan templates.
   - Reusable: Created once by SuperAdmin and assignable to any number of tenants.
   - **Security Rule:** Cannot be checked out via public catalog or direct link. Direct self-checkout is rejected with `403 CUSTOM_PLAN_NOT_ASSIGNED` unless staged on the tenant's `TenantSubscription.pendingPlanId`.

### Plan Visibility (`PlanVisibility`)
1. **`PUBLIC`**
   - Visible in public marketing pages (`/api/v1/public/plans`) and authenticated tenant upgrade catalogs (`/api/v1/tenant/plans`).
2. **`HIDDEN`**
   - Excluded from all catalog listings.
   - For `REGULAR` plans, accessible directly via private link `/checkout?planId=<id>`.

### Promotional Toggle (`isPromo`)
- A boolean flag on `REGULAR` plans that signals the frontend to render promotional badges ("Special Offer", countdown badges, accented card borders).
- Pricing, discounts, and validity dates remain controlled by `originalPrice`, `discountedPrice`, and `offerValidUntil`.

---

## 4. Tenant Subscription Status

`TenantSubscription.subscriptionStatus` tracks the active billing lifecycle and feature entitlement authorization.

* **`NONE`**
  - The tenant has no active or past subscription.
  - Default initial state for accounts in `ONBOARDING`.
* **`TRIALING`**
  - The tenant is on an active time-limited free trial. Full plan benefits are enabled without upfront payment.
  - When the trial expires, the subscription transitions to `EXPIRED` unless paid.
* **`ACTIVE`**
  - The subscription is current and authorized.
  - Covers paid online subscriptions, active trials that converted, and admin-assigned (Mode 1 & Mode 2) subscriptions.
* **`GRACE_PERIOD`** *(Derived / Access State)*
  - A configurable time extension granted when a subscription renewal is overdue.
  - During the grace period, system access continues uninterrupted while payment retries occur.
  - If unpaid when the grace period expires, access moves to `EXPIRED`.
* **`BLOCKED`**
  - An administrator has explicitly suspended subscription entitlements for the current billing cycle.
  - **Distinction:** Tenant users can still log in (Account Status is `ACTIVE`), but access to core application features is blocked. Users are redirected to the billing page to resolve payment or contact support.
* **`EXPIRED`**
  - The validity period (and any applicable grace period) has elapsed without payment or renewal.
  - Tenant users can log in and view billing/invoices, but main application features are locked until a new plan is activated.

---

## 5. SuperAdmin Plan Assignment Modes

When assigning a plan from SuperAdmin Tenant Management, the administrator selects the **Plan**, the **Billing Cycle** (`MONTHLY`, `QUARTERLY`, `ANNUAL`), and one of **3 Assignment Modes**:

```
                       SuperAdmin Plan Assignment
                                   │
         ┌─────────────────────────┼─────────────────────────┐
         ▼                         ▼                         ▼
   [ Mode 1: Free ]        [ Mode 2: Offline ]      [ Mode 3: Online (C2) ]
   (Complimentary)         (Recorded Payment)       (Staged Assignment)
         │                         │                         │
         ├─ Status: ACTIVE         ├─ Status: ACTIVE         ├─ Active Sub: UNTOUCHED
         ├─ moneyReceived: false   ├─ moneyReceived: true    ├─ pendingPlanId set
         ├─ planSource: ADMIN      ├─ planSource: ADMIN      ├─ pendingBillingCycle set
         ├─ Period: Admin Cycle    ├─ Period: Admin Cycle    ├─ Tenant: Stays ONBOARDING
         ├─ Invoice: ₹0 (PAID)     ├─ Invoice: ₹X (PAID)     └─ Action: Tenant checks out
         └─ Onboarding: COMPLETED  └─ Onboarding: COMPLETED     online to activate
```

### Mode 1: Complimentary / Free (Immediate Activation)
* **Intent:** VIP grants, beta partners, internal testing, non-profit or goodwill accounts.
* **Subscription State:** `subscriptionStatus = ACTIVE`, `planSource = ADMIN_ASSIGNED`, `moneyReceived = false`.
* **AutoPay:** Set to `NOT_APPLICABLE`.
* **Billing Period:** Default duration calculated from selected cycle (`now + 1M / 3M / 1Y`), or manual date / `noExpiry`.
* **Invoicing:** Generates a ₹0 audit invoice marked `PAID`. No payment gateway transaction is created.
* **Onboarding Impact:** Moves tenant from `ONBOARDING` to `COMPLETED`.

### Mode 2: Paid Offline (Immediate Activation with Recorded Payment)
* **Intent:** Wire transfers, cheques, enterprise POs, cash, or manual corporate contracts.
* **Subscription State:** `subscriptionStatus = ACTIVE`, `planSource = ADMIN_ASSIGNED`, `moneyReceived = true`.
* **AutoPay:** Set to `NOT_APPLICABLE` (no recurring gateway mandate).
* **Payment Transaction:** Creates a `PaymentTransaction` with `status: CAPTURED`, `paymentMethod: OFFLINE`, and reference/UTR number.
* **Invoicing:** Generates a formal tax invoice marked `PAID`.
* **Subsequent Expiration:** When `currentPeriodEnd` passes (+ grace), tenant must renew online via gateway or SuperAdmin must record another offline payment.
* **Onboarding Impact:** Moves tenant from `ONBOARDING` to `COMPLETED`.

### Mode 3: Require Online Payment (Staged Assignment — Option C2)
* **Intent:** Admin customizes a bespoke `CUSTOM` plan or selects a discounted `REGULAR` plan, then delegates checkout and AutoPay mandate setup to the tenant.
* **Database Staging Fields:**
  - Active `TenantSubscription` is **untouched**.
  - `pendingPlanId` = `selectedPlanId`
  - `pendingBillingCycle` = `selectedCycle`
  - `pendingPlanAssignedAt` = `now`
  - `pendingPlanAssignedBy` = `superAdminId`
* **Onboarding Impact:** If the tenant is in `ONBOARDING`, they remain in `ONBOARDING` (Step 6).
* **Tenant Checkout Resolution:**
  - Tenant sees the assigned plan on their billing / onboarding screen.
  - Tenant clicks **"Complete Payment & Activate"** to launch Razorpay checkout.
  - Upon successful payment capture, fulfillment:
    1. Sets `planId = pendingPlanId`, `billingCycle = pendingBillingCycle`.
    2. Sets `subscriptionStatus = ACTIVE`, `planSource = ONLINE_PURCHASE`.
    3. Clears all `pendingPlan*` fields.
    4. Transitions `onboardingStatus` to `COMPLETED`.

---

## 6. AutoPay Status (Razorpay Mandate)

`TenantSubscription.autoPayStatus` reflects the state of the recurring payment mandate with Razorpay. It is synchronized via webhooks and is independent of Account or Onboarding status.

* **`PENDING`** — Mandate setup or authorization is initiated but not yet confirmed.
* **`ENABLED`** — Mandate is active; automatic recurring billing will occur at period end.
* **`PAUSED`** — Recurring collection is temporarily paused by user or gateway.
* **`FAILED`** — Mandate authorization or recurring deduction attempt failed.
* **`CANCELLED`** — Mandate was revoked by user, bank, or gateway.
* **`NOT_APPLICABLE`** — Free plans, admin-assigned plans (Mode 1 & Mode 2), or non-recurring cycles where AutoPay is not configured.

---

## 7. Payment Transaction Status

`PaymentTransaction.status` tracks individual payment attempts. Maintained independently from subscription records.

* **`CREATED`** — Payment order or intent initialized in backend.
* **`PENDING`** — Awaiting customer action or gateway processing.
* **`AUTHORIZED`** — Funds authorized by bank, pending capture.
* **`CAPTURED`** — Payment successfully captured. (Triggers subscription activation/renewal).
* **`FAILED`** — Payment attempt was declined or failed.
* **`REFUNDED`** — Captured funds fully refunded.
* **`PARTIALLY_REFUNDED`** — Partial refund issued.
* **`CANCELLED`** — Payment intent abandoned or cancelled before capture.

---

## 8. Status Separation & System Invariant Matrix

The five status categories operate with strict boundary separation:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        STATUS INDEPENDENCE MAP                         │
├──────────────────────────┬──────────────────────┬──────────────────────┤
│ Status Dimension         │ Primary Purpose      │ Authority Source     │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ Onboarding Status        │ Initial registration │ System Stepper       │
│                          │ & setup completion   │                      │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ Account Status           │ Global login & auth  │ Admin Lockout        │
│                          │ access control       │                      │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ Subscription Status      │ Feature access &     │ Billing / Admin      │
│                          │ entitlement rights   │ Lifecycle Engine     │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ AutoPay Status           │ Recurring gateway    │ Razorpay Mandate     │
│                          │ mandate state        │ Webhooks             │
├──────────────────────────┼──────────────────────┼──────────────────────┤
│ Payment Trans. Status    │ Financial audit of   │ Gateway Webhooks /   │
│                          │ individual charges   │ Admin Offline Entry  │
└──────────────────────────┴──────────────────────┴──────────────────────┘
```

### Valid System Combinations:
* **`Onboarding: COMPLETED` + `Subscription: EXPIRED`**
  - Tenant completed onboarding in the past; current subscription has lapsed. Users can log in, but are restricted to billing to renew.
* **`Account: BLOCKED` + `Subscription: ACTIVE`**
  - Administrator locked tenant access; active subscription time continues to elapse unless admin unblocks or cancels.
* **`Subscription: ACTIVE` + `AutoPay: NOT_APPLICABLE`**
  - Standard for Mode 1 (Complimentary) or Mode 2 (Paid Offline) subscriptions.
* **`Onboarding: ONBOARDING` + `pendingPlanId: <CUSTOM_PLAN_ID>`**
  - Tenant has been staged a custom plan via Mode 3 and is waiting to pay online to complete onboarding.

---

