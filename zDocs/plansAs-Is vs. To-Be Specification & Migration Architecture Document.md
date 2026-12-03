# As-Is vs. To-Be Specification & Migration Architecture Document

---

## 1. Executive Summary & Design Principles

This document defines the complete architectural overhaul of **Subscription Plans, Plan Visibility, and SuperAdmin Plan Assignment** across the backend services, domain models, and database schema.

### Core Objectives:
1. **Eliminate Matrix Contradictions:** Replace the tangled $3 \times 3$ (`planType` $\times$ `visibility`) model with clean, orthogonal responsibilities:
   - `planType`: Functional category of the plan (`REGULAR` vs. `CUSTOM`).
   - `visibility`: Catalog discovery mode (`PUBLIC` vs. `HIDDEN`).
   - `isPromo`: Visual marketing toggle for presentation on tenant cards (accent badges, countdown styling).
2. **Decouple Custom Plans:** Custom plans become reusable, tenant-agnostic templates. `customTenantId` is removed from `SubscriptionPlan`.
3. **Formalize 3 Assignment Modes (with Option C2 Staging):** SuperAdmins can assign plans via **Complimentary** (Free), **Paid Offline**, or **Require Online Payment** (Staged Assignment).
4. **Seamless Onboarding Stepper Alignment:** Retain tenant in `ONBOARDING` (Step 6) until first actual plan activation occurs (via Admin activation or successful online checkout). Once `COMPLETED`, onboarding never reverts.

---

## 2. Domain Model & Database Schema (As-Is vs. To-Be)

```
AS-IS (Current Database Model)                    TO-BE (New Database Model)
┌───────────────────────────────────────┐         ┌───────────────────────────────────────┐
│ enum PlanType                         │         │ enum PlanType                         │
│ - REGULAR                             │  ───►   │ - REGULAR                             │
│ - CUSTOM                              │         │ - CUSTOM                              │
│ - PROMO (redundant with prices)       │         └───────────────────────────────────────┘
└───────────────────────────────────────┘
┌───────────────────────────────────────┐         ┌───────────────────────────────────────┐
│ enum PlanVisibility                   │         │ enum PlanVisibility                   │
│ - PUBLIC                              │  ───►   │ - PUBLIC                              │
│ - HIDDEN_LINK_ONLY (redundant name)   │         │ - HIDDEN                              │
│ - ADMIN_ONLY (causes catalog bugs)    │         └───────────────────────────────────────┘
└───────────────────────────────────────┘
┌───────────────────────────────────────┐         ┌───────────────────────────────────────┐
│ SubscriptionPlan                      │         │ SubscriptionPlan                      │
│ - planType: PlanType                  │         │ - planType: PlanType                  │
│ - visibility: PlanVisibility          │  ───►   │ - visibility: PlanVisibility          │
│ - customTenantId: String? (tight coup)│         │ - isPromo: Boolean @default(false)    │
│                                       │         │   (customTenantId REMOVED)            │
└───────────────────────────────────────┘         └───────────────────────────────────────┘
┌───────────────────────────────────────┐         ┌───────────────────────────────────────┐
│ TenantSubscription                   │         │ TenantSubscription                    │
│ - planId: String?                     │         │ - planId: String?                     │
│ - billingCycle: BillingCycle?         │  ───►   │ - billingCycle: BillingCycle?         │
│                                       │         │ - pendingPlanId: String?              │
│                                       │         │ - pendingBillingCycle: BillingCycle?  │
│                                       │         │ - pendingPlanAssignedAt: DateTime?    │
│                                       │         │ - pendingPlanAssignedBy: String?      │
│                                       │         │ - pendingPlan: SubscriptionPlan?      │
└───────────────────────────────────────┘         └───────────────────────────────────────┘
```

---

## 3. Plan Matrix & Security Access Rules (As-Is vs. To-Be)

| Feature / Scenario | As-Is (Current System) | To-Be (New System) |
| :--- | :--- | :--- |
| **Catalog Listing (Public / Tenant)** | Leaked hidden plans or returned 0 custom plans due to `visibility: ADMIN_ONLY` conflicts. | **Strictly `visibility: PUBLIC` & `status: ACTIVE`**. Hidden plans and custom templates are never returned in public/tenant catalog endpoints. |
| **Direct Link Checkout (`/checkout?planId=...`)** | Broken with 404/403 for `HIDDEN_LINK_ONLY` and `ADMIN_ONLY` plans. | **Allowed for any `REGULAR` plan** (`PUBLIC` or `HIDDEN`).<br>**Blocked for `CUSTOM` plans** (returns `403 CUSTOM_PLAN_NOT_ASSIGNED` unless staged on the tenant). |
| **Custom Plan Checkout** | Depended on `customTenantId` matching `req.tenantId`. | Allowed **only** if `tenantSubscription.pendingPlanId === plan.id`. Direct self-checkout without admin assignment is blocked. |
| **Promo Badging / Styling** | Required separate `PROMO` planType. | Any `REGULAR` plan with `isPromo: true` receives promotional badges, accent borders, and discount ribbons. |
| **Plan Reusability** | Custom plans were locked to a single tenant ID at creation time. | Custom plans are templates created once and assignable to **any number of tenants**. |

---

## 4. SuperAdmin Plan Assignment: 3 Modes Specification

When assigning a plan from the SuperAdmin Tenant Management page, the Admin selects the **Plan**, the **Billing Cycle** (`MONTHLY`, `QUARTERLY`, `ANNUAL`), and one of **3 Assignment Modes**:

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

### Period Duration & Expiry Defaults
- **Admin Selects Cycle:** `MONTHLY`, `QUARTERLY`, or `ANNUAL`.
- **Auto-Calculated `currentPeriodEnd`:**
  - `MONTHLY`: `now + 1 month`
  - `QUARTERLY`: `now + 3 months`
  - `ANNUAL`: `now + 1 year`
- **Admin Overrides:** Admin can toggle `noExpiry: true` (sets `currentPeriodEnd = null`) or pick a custom `periodEnd` date.
- **Future Online Renewals:** Tenant pays via gateway and can change billing cycle between any cycles supported by that plan.

---

### Detailed Breakdown of Assignment Modes

#### Mode 1: Complimentary / Free (Immediate Activation)
* **Use Case:** Beta testers, VIP partners, internal testing, goodwill grants.
* **Database Updates:**
  - `TenantSubscription.planId` = `selectedPlanId`
  - `TenantSubscription.subscriptionStatus` = `ACTIVE`
  - `TenantSubscription.planSource` = `ADMIN_ASSIGNED`
  - `TenantSubscription.billingCycle` = `selectedCycle`
  - `TenantSubscription.currentPeriodStart` = `now`
  - `TenantSubscription.currentPeriodEnd` = `calculatedEnd`
  - `TenantSubscription.autoPayStatus` = `NOT_APPLICABLE`
  - `TenantSubscription.moneyReceived` = `false`
  - Clears any `pendingPlanId` fields.
* **Invoicing:** Creates an audit invoice of ₹0 marked `PAID` with note `"Complimentary administrative grant"`.
* **Onboarding Effect:** If tenant was in `ONBOARDING` status, moves to `COMPLETED` via `move(tx, tenantId, OnboardingStatus.COMPLETED)`.

#### Mode 2: Paid Offline (Immediate Activation with Recorded Payment)
* **Use Case:** Wire transfer, cheque, enterprise PO, cash, or manual corporate contract.
* **Database Updates:**
  - `TenantSubscription.planId` = `selectedPlanId`
  - `TenantSubscription.subscriptionStatus` = `ACTIVE`
  - `TenantSubscription.planSource` = `ADMIN_ASSIGNED`
  - `TenantSubscription.billingCycle` = `selectedCycle`
  - `TenantSubscription.currentPeriodStart` = `now`
  - `TenantSubscription.currentPeriodEnd` = `calculatedEnd`
  - `TenantSubscription.autoPayStatus` = `NOT_APPLICABLE` (no recurring gateway mandate)
  - `TenantSubscription.moneyReceived` = `true`
  - Clears any `pendingPlanId` fields.
* **Invoicing & Transaction:** Creates a `PaymentTransaction` with `status: CAPTURED`, `paymentMethod: OFFLINE`, reference/UTR note, and a formal GST invoice marked `PAID`.
* **Subsequent Expiration:** When `currentPeriodEnd` passes (+ grace), tenant must renew online via Razorpay or Admin must record another offline payment.
* **Onboarding Effect:** If tenant was in `ONBOARDING` status, moves to `COMPLETED`.

#### Mode 3: Require Online Payment (Staged Assignment — Option C2)
* **Use Case:** Admin prepares a negotiated Custom plan (or discount Regular plan) and sends the tenant to enter their credit card/UPI and set up AutoPay.
* **Database Updates:**
  - Active `TenantSubscription` is **completely untouched** (if `NONE`, remains `NONE`; if on an old plan, old plan stays active until checkout).
  - `TenantSubscription.pendingPlanId` = `selectedPlanId`
  - `TenantSubscription.pendingBillingCycle` = `selectedCycle`
  - `TenantSubscription.pendingPlanAssignedAt` = `now`
  - `TenantSubscription.pendingPlanAssignedBy` = `req.superAdmin.id`
* **Onboarding Effect:** Tenant remains in `onboardingStatus: ONBOARDING` (Step 6 — Subscription/Billing).
* **Tenant Experience:**
  - When the tenant logs in or visits `/billing` or `/onboarding/step-6`, the backend returns `pendingPlan` with pricing for `pendingBillingCycle`.
  - Tenant clicks **"Complete Payment & Activate"**.
  - System initiates standard Razorpay checkout for `pendingPlanId`.
  - Upon successful payment webhook / verification, `fulfillment.service.js`:
    1. Activates `pendingPlanId` into `planId`.
    2. Sets `subscriptionStatus = ACTIVE`, `planSource = ONLINE_PURCHASE`.
    3. Clears `pendingPlanId`, `pendingBillingCycle`, `pendingPlanAssignedAt`, `pendingPlanAssignedBy`.
    4. Calls `onboarding.writer.js -> move(tx, tenantId, OnboardingStatus.COMPLETED)`.

---

## 5. Onboarding Stepper Lifecycle Integration

```
                 Tenant Onboarding State Machine
                                │
                                ▼
                        [ PENDING / SIGNUP ]
                                │
                                ▼ (Credentials created)
                        [ ONBOARDING (Steps 1-5) ]
                                │
                                ▼ (Step 6: Subscription Selection)
                 ┌──────────────┴──────────────┐
                 ▼                             ▼
        [ Tenant Self-Checkout ]      [ Mode 3 Staged Plan ]
        (Picks public plan)           (Admin assigned custom plan)
                 │                             │
                 └──────────────┬──────────────┘
                                │ (Payment Succeeded OR Mode 1/2 Admin Activation)
                                ▼
                       [ COMPLETED (Permanent) ]
                 (Never reverts on expiry or cancellation)
```

1. **State Independence:** `onboardingStatus` remains strictly isolated from `subscriptionStatus`.
2. **First Activation Rule:** `onboardingStatus` transitions to `COMPLETED` when a tenant acquires an `ACTIVE` subscription for the first time via any valid path (Mode 1, Mode 2, or Online Checkout).
3. **No Reversion:** If an active subscription later lapses into `EXPIRED` or `BLOCKED`, `onboardingStatus` **never** reverts back to `ONBOARDING`.

---

## 6. Comprehensive File-by-File Impact Matrix

The audit across the 18 backend files identified the exact locations requiring refactoring:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                BACKEND IMPACT MATRIX                                  │
├──────────────────────────────────────────────────────┬─────────────────────────────────┤
│ File Path                                            │ Planned Architectural Change    │
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ prisma/schema/enums.prisma                           │ • PlanType: Remove PROMO        │
│                                                      │ • PlanVisibility: PUBLIC, HIDDEN│
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ prisma/schema/billing.prisma                         │ • SubscriptionPlan:             │
│                                                      │   - Add isPromo (Boolean)       │
│                                                      │   - Drop customTenantId         │
│                                                      │ • TenantSubscription:           │
│                                                      │   - Add pendingPlanId           │
│                                                      │   - Add pendingBillingCycle     │
│                                                      │   - Add pendingPlanAssignedAt   │
│                                                      │   - Add pendingPlanAssignedBy   │
│                                                      │   - Add relation pendingPlan    │
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ src/lib/billingPeriod.js                             │ • Update assertPlanPurchasable: │
│                                                      │   - Remove ADMIN_ONLY check     │
│                                                      │   - Allow REGULAR (PUBLIC/HIDDEN│
│                                                      │   - For CUSTOM, enforce         │
│                                                      │     pendingPlanId match         │
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ src/lib/fulfillment/fulfillment.service.js           │ • Clear pendingPlanId fields    │
│                                                      │   upon activation               │
│                                                      │ • Move onboarding to COMPLETED  │
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ src/modules/superadmin/plans/                        │ • Update Zod schema for         │
│   sradmin.plans.schema.js                            │   REGULAR/CUSTOM & PUBLIC/HIDDEN│
│                                                      │ • Add isPromo to schema         │
│                                                      │ • Drop customTenantId validation│
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ src/modules/superadmin/plans/                        │ • Update create/update logic    │
│   sradmin.plans.service.js                           │ • Allow CUSTOM plans as generic │
│                                                      │   templates without tenant lock │
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ src/modules/superadmin/subscriptions/                │ • Add support for 3 assignment  │
│   sradmin.subscriptions.schema.js                    │   modes (COMPLIMENTARY,         │
│   sradmin.subscriptions.service.js                   │   PAID_OFFLINE, REQUIRE_ONLINE) │
│                                                      │ • Implement Option C2 staging   │
│                                                      │ • Calculate periodEnd by cycle  │
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ src/modules/tenant/plans/                            │ • Catalog returns only PUBLIC   │
│   tenant.plans.service.js                            │ • Direct fetch allows HIDDEN    │
│                                                      │ • Expose pendingPlan endpoint   │
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ src/modules/tenant/billing/                          │ • Include pendingPlan details in│
│   tenant.billing.service.js                          │   getSubscriptionOverviewService│
├──────────────────────────────────────────────────────┼─────────────────────────────────┤
│ prisma/seed.plans.js                                 │ • Update plan seeds to new enums│
└──────────────────────────────────────────────────────┴─────────────────────────────────┘
```

---

## 7. Data Migration Strategy (Zero Data Loss)

Before applying schema updates in production/staging environments, a deterministic SQL migration will run:

```sql
-- Step 1: Migrate PROMO plans to REGULAR with isPromo = true
UPDATE "SubscriptionPlan" 
SET "planType" = 'REGULAR', "isPromo" = true 
WHERE "planType" = 'PROMO';

-- Step 2: Migrate visibility enums
UPDATE "SubscriptionPlan" 
SET "visibility" = 'HIDDEN' 
WHERE "visibility" IN ('HIDDEN_LINK_ONLY', 'ADMIN_ONLY');

-- Step 3: Add new columns to TenantSubscription
ALTER TABLE "TenantSubscription" 
ADD COLUMN IF NOT EXISTS "pendingPlanId" TEXT,
ADD COLUMN IF NOT EXISTS "pendingBillingCycle" "BillingCycle",
ADD COLUMN IF NOT EXISTS "pendingPlanAssignedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "pendingPlanAssignedBy" TEXT;

-- Step 4: Drop deprecated customTenantId column
ALTER TABLE "SubscriptionPlan" 
DROP COLUMN IF EXISTS "customTenantId";
```

---

## 8. Phased Implementation Roadmap

To maintain stability and adhere to safety constraints, implementation will proceed in **3 distinct phases**:

```
┌────────────────────────────────────────────────────────────────────────┐
│                         IMPLEMENTATION PHASES                          │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 1: Database Schema, Enums & Seed Update                         │
│ • Update enums.prisma and billing.prisma                               │
│ • Run migration & update seed.plans.js                                 │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2: Core Guards, Fulfillment & SuperAdmin Plan Management         │
│ • Update assertPlanPurchasable() in billingPeriod.js                   │
│ • Refactor sradmin.plans (schema, service, controller)                 │
│ • Implement 3 Assignment Modes in sradmin.subscriptions.service.js     │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 3: Tenant Discovery, Checkout & Onboarding Finalization          │
│ • Refactor tenant.plans.service.js (Catalog vs. Direct Link vs. Staged)│
│ • Update fulfillment.service.js (Option C2 clearance + Onboarding move)│
│ • Update tenant.billing.service.js (overview with pendingPlan)         │
│ • Verification against regression test cases                           │
└────────────────────────────────────────────────────────────────────────┘
```

---

