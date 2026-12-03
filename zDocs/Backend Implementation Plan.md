Here is the complete **4-Phase Backend Implementation Plan**, detailing every file that will be **modified** or **created** in each phase and the exact changes scoped to each file.

---

# Backend Implementation Plan

## Phase 1: Database Schema, Enums, Migration & Seed Data

### Files to Modify:

1. **`backend/prisma/schema/enums.prisma`**
   - **`PlanType` enum:** Remove `PROMO`. Keep `REGULAR` and `CUSTOM`.
   - **`PlanVisibility` enum:** Remove `HIDDEN_LINK_ONLY` and `ADMIN_ONLY`. Keep `PUBLIC` and add `HIDDEN`.

2. **`backend/prisma/schema/billing.prisma`**
   - **`SubscriptionPlan` model:**
     - Add `isPromo Boolean @default(false)`
     - Remove `customTenantId String?`
     - Add reverse relation `pendingSubscriptions TenantSubscription[] @relation("PendingPlan")`
   - **`TenantSubscription` model:**
     - Add `pendingPlanId String?`
     - Add `pendingBillingCycle BillingCycle?`
     - Add `pendingPlanAssignedAt DateTime?`
     - Add `pendingPlanAssignedBy String?`
     - Add relation `pendingPlan SubscriptionPlan? @relation("PendingPlan", fields: [pendingPlanId], references: [id], onDelete: SetNull)`
     - Add `@@index([pendingPlanId])`

3. **`backend/prisma/seed.plans.js`**
   - Update any seeded plans using deprecated `PROMO`, `HIDDEN_LINK_ONLY`, or `ADMIN_ONLY` values to match the new `PlanType` (`REGULAR` / `CUSTOM`), `PlanVisibility` (`PUBLIC` / `HIDDEN`), and `isPromo` boolean.

### Files to Create:

4. **`backend/prisma/migrations/<timestamp>_plan_visibility_and_staged_assignment/migration.sql`**
   - Safe, zero-data-loss SQL migration that:
     - Adds `isPromo` to `SubscriptionPlan`
     - Converts existing `planType = 'PROMO'` rows to `planType = 'REGULAR', isPromo = true`
     - Converts existing `visibility IN ('HIDDEN_LINK_ONLY', 'ADMIN_ONLY')` rows to `visibility = 'HIDDEN'`
     - Alters `PlanType` and `PlanVisibility` Postgres enums
     - Drops `customTenantId` from `SubscriptionPlan`
     - Adds `pendingPlanId`, `pendingBillingCycle`, `pendingPlanAssignedAt`, `pendingPlanAssignedBy` + foreign key constraint to `TenantSubscription`

---

## Phase 2: SuperAdmin Plan Management (`REGULAR` / `CUSTOM`, `PUBLIC` / `HIDDEN`, `isPromo`)

### Files to Modify:

1. **`backend/src/modules/superadmin/plans/sradmin.plans.schema.js`**
   - Update `PLAN_TYPES` constant to `["REGULAR", "CUSTOM"]`.
   - Update `PLAN_VISIBILITIES` constant to `["PUBLIC", "HIDDEN"]`.
   - Add `isPromo: z.boolean().default(false)` to create and update schemas.
   - Remove `customTenantId` from create, update, and query filter schemas.
   - Update `.superRefine()` rules:
     - `CUSTOM` plans must have `visibility: "HIDDEN"` and `isPromo: false`.
     - `REGULAR` plans can be `PUBLIC` or `HIDDEN`, and `isPromo` can be `true` or `false`.

2. **`backend/src/modules/superadmin/plans/sradmin.plans.service.js`**
   - Remove `customTenantId` from `SCALAR_FIELDS`, `assertPlanTypeRules()`, `createPlanService()`, `updatePlanService()`, and `listPlansService()`.
   - Add `isPromo` to `SCALAR_FIELDS`, create/update payloads, and list filter options.
   - Update `assertPlanTypeRules()` so `CUSTOM` plans are validated as reusable templates (`visibility === "HIDDEN"`, `isPromo === false`, no tenant ID required).
   - Update `clonePlanService()` to copy `isPromo` and default cloned `CUSTOM` plans to `HIDDEN`.

3. **`backend/src/modules/superadmin/plans/sradmin.plans.controller.js`**
   - Remove `customTenantId` from audit log metadata and response descriptions; include `isPromo`.

_(No new files created in Phase 2)_

---

## Phase 3: SuperAdmin Plan Assignment (3 Modes, Option C2 Staging & Onboarding Completion)

### Files to Modify:

1. **`backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.schema.js`**
   - Update `assignPlanSchema` to support the 3 explicit assignment modes:
     - `assignmentMode: z.enum(["COMPLIMENTARY", "PAID_OFFLINE", "REQUIRE_ONLINE_PAYMENT"])`
     - `billingCycle: z.enum(["MONTHLY", "QUARTERLY", "ANNUAL"]).default("MONTHLY")`
     - Optional `periodEnd` override or `noExpiry: z.boolean().default(false)` (applicable to Modes 1 & 2).
     - Offline payment metadata (`paymentMethod`, `paymentRef`, `amountPaid`, `notes`) for Mode 2.
   - Update `changePlanSchema` to remove `customTenantId` checks.

2. **`backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.service.js`**
   - Remove `customTenantId` from `PLAN_SELECT` and `customTenantId !== tenantId` rejection guards (lines 80, 458, 1342) so any active `CUSTOM` template or `REGULAR` plan can be assigned to any tenant.
   - Add `isPromo` to `PLAN_SELECT` and `PLAN_BRIEF`.
   - Include `pendingPlan` (with `PLAN_BRIEF`), `pendingBillingCycle`, `pendingPlanAssignedAt`, `pendingPlanAssignedBy` in subscription detail and list formatters.
   - Refactor `assignPlanService()` to handle:
     - **Cycle Duration Calculation:** Default `currentPeriodEnd` from `billingCycle` (`MONTHLY` = +1m, `QUARTERLY` = +3m, `ANNUAL` = +1y) unless `noExpiry: true` or manual `periodEnd` is provided.
     - **Mode 1 (`COMPLIMENTARY`):** Activate immediately (`ACTIVE`, `moneyReceived: false`, `planSource: ADMIN_ASSIGNED`, `autoPayStatus: NOT_APPLICABLE`), clear any `pendingPlan*` fields, create ₹0 `PAID` audit invoice, and transition tenant `onboardingStatus` to `COMPLETED` (if currently `ONBOARDING`).
     - **Mode 2 (`PAID_OFFLINE`):** Activate immediately (`ACTIVE`, `moneyReceived: true`, `planSource: ADMIN_ASSIGNED`, `autoPayStatus: NOT_APPLICABLE`), clear any `pendingPlan*` fields, record `CAPTURED` offline `PaymentTransaction` + `PAID` GST invoice, and transition tenant `onboardingStatus` to `COMPLETED` (if currently `ONBOARDING`).
     - **Mode 3 (`REQUIRE_ONLINE_PAYMENT`):** Leave active subscription state untouched; write `pendingPlanId`, `pendingBillingCycle`, `pendingPlanAssignedAt`, `pendingPlanAssignedBy` onto `TenantSubscription`. Keep tenant in `ONBOARDING` status if not yet completed.
   - Add `clearPendingPlanService(tenantId, adminId)` so SuperAdmin can revoke/cancel a staged Mode 3 plan if needed.

3. **`backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.controller.js`**
   - Update `assignPlan` controller audit logging to reflect the chosen `assignmentMode` (`COMPLIMENTARY`, `PAID_OFFLINE`, `REQUIRE_ONLINE_PAYMENT`).
   - Add `clearPendingPlan` controller handler.

4. **`backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.routes.js`**
   - Add `DELETE /:tenantId/pending-plan` route to allow SuperAdmin to clear a staged Mode 3 assignment.

5. **`backend/src/modules/superadmin/tenant/sradmin.tenant.write.schema.js`**
   - Align optional initial plan assignment during tenant creation with the 3 modes (`COMPLIMENTARY`, `PAID_OFFLINE`, `REQUIRE_ONLINE_PAYMENT`) and `billingCycle`.

6. **`backend/src/modules/superadmin/tenant/sradmin.tenant.write.service.js`**
   - Ensure admin-created tenants always start at `onboardingStatus: ONBOARDING` when no immediate active plan is assigned or when Mode 3 (`REQUIRE_ONLINE_PAYMENT`) is selected, and only transition to `COMPLETED` if Mode 1 or Mode 2 is immediately activated.

7. **`backend/src/modules/superadmin/tenant/sradmin.tenant.service.js`**
   - Include `isPromo` and `pendingPlan` / `pendingBillingCycle` in SuperAdmin tenant details and tenant list responses so the Tenant Management UI can display both active and staged plans.

_(No new files created in Phase 3)_

---

## Phase 4: Tenant Discovery, Checkout Guards, Fulfillment & Onboarding Finalization

### Files to Modify:

1. **`backend/src/lib/billingPeriod.js`**
   - Refactor `assertPlanPurchasable(plan, billingCycle, options)`:
     - Remove `ADMIN_ONLY` visibility block.
     - Remove `plan.customTenantId !== customTenantId` check.
     - Enforce new security rule:
       - If `plan.planType === "REGULAR"`: Allow checkout for both `PUBLIC` and `HIDDEN` plans (validating active status, supported billing cycle, and `isPlanOfferExpired`).
       - If `plan.planType === "CUSTOM"`: Require `options.pendingPlanId === plan.id` (throws `403 CUSTOM_PLAN_NOT_ASSIGNED` if a tenant tries to check out a custom plan that was not staged for them via Mode 3).

2. **`backend/src/modules/tenant/plans/tenant.plans.service.js`**
   - Include `isPromo: plan.isPromo` in `formatPlanForTenant()`.
   - **`listPublicPlansService()` & `listTenantPlansService()`:**
     - Strictly filter catalog by `{ status: "ACTIVE", planType: "REGULAR", visibility: "PUBLIC" }` (plus non-expired offer check).
     - Remove the broken `OR` query that referenced `customTenantId` and `ADMIN_ONLY`.
     - In `listTenantPlansService(tenantId)`, also return `pendingPlan` (formatted for the tenant with `pendingBillingCycle`) alongside the public catalog if the tenant has a `pendingPlanId` staged on their `TenantSubscription`.
   - **`getPublicPlanByIdService(planId)`:**
     - Allow fetching any active `REGULAR` plan (`PUBLIC` or `HIDDEN`) by ID so direct checkout links (`/checkout?planId=<id>`) work seamlessly.
     - Block `CUSTOM` plans on unauthenticated public lookup (`404 PLAN_NOT_FOUND`).
   - **`getTenantPlanByIdService(tenantId, planId)`:**
     - Allow fetching any active `REGULAR` plan (`PUBLIC` or `HIDDEN`), OR a `CUSTOM` plan if it matches the tenant's `pendingPlanId` or current active `planId`.
   - **`startTrialService()`:**
     - Delegate plan validation to `assertPlanPurchasable()` so offer expiry and custom plan checks are consistently enforced.

3. **`backend/src/modules/tenant/billing/tenant.billing.service.js`**
   - In `getSubscriptionOverviewService(tenantId)`: Include `pendingPlan`, `pendingBillingCycle`, and `pendingPlanAssignedAt` in the response payload so the tenant billing & onboarding pages can render the "Assigned Plan Awaiting Payment" card.
   - In checkout order/subscription initiation: Pass the tenant's `sub.pendingPlanId` into `assertPlanPurchasable()` so checking out a staged `CUSTOM` (or `REGULAR`) plan succeeds.

4. **`backend/src/lib/fulfillment/fulfillment.service.js`**
   - In `fulfillSubscriptionActivation()`:
     - Clear `pendingPlanId: null`, `pendingBillingCycle: null`, `pendingPlanAssignedAt: null`, `pendingPlanAssignedBy: null` when activating the subscription.
     - Ensure that if the tenant's `onboardingStatus` is `ONBOARDING`, it transitions permanently to `COMPLETED` via `onboarding.writer.js`.

5. **`backend/src/modules/tenant/auth/tenant.auth.service.js`**
   - Include `isPromo` and `pendingPlan` summary in the `/auth/me` tenant session payload so the frontend stepper knows if a Mode 3 plan is waiting at Step 6.
   - Verify that Step 6 onboarding completion guards do not prematurely mark `onboardingStatus = COMPLETED` before a plan is actually activated.

6. **`backend/src/modules/tenant/profile/tenant.profile.controller.js`**
   - Include `isPromo` and `pendingPlan` in the profile subscription summary.

_(No new files created in Phase 4)_

---

## Summary of Files Across All Phases

- **Total Files Modified:** 19 files
- **Total Files Created:** 1 file (Prisma SQL migration)

---

### Before We Start Phase 1

We have already inspected 14 of the 19 files in detail. Before we touch the remaining 5 files in their respective phases, please share the contents of:

1. `backend/prisma/seed.plans.js` _(needed for Phase 1)_
2. `backend/src/lib/access/writers/onboarding.writer.js` _(needed for Phases 3 & 4)_
3. `backend/src/modules/superadmin/tenant/sradmin.tenant.service.js` _(needed for Phase 3)_
4. `backend/src/modules/tenant/auth/tenant.auth.service.js` _(needed for Phase 4)_
5. `backend/src/modules/tenant/profile/tenant.profile.controller.js` _(needed for Phase 4)_

You can paste those files now (or just `backend/prisma/seed.plans.js` first) and say **"Proceed with implementation of Phase 1"** whenever you are ready!

PHASE 1: Database Schema, Enums, Migration & Seed Data
├── backend/prisma/schema/enums.prisma [MODIFY]
├── backend/prisma/schema/billing.prisma [MODIFY]
├── backend/prisma/migrations/<timestamp>\_plan_refactor/... [CREATE]
└── backend/prisma/seed.plans.js [MODIFY]

PHASE 2: SuperAdmin Plan Management (REGULAR/CUSTOM, PUBLIC/HIDDEN, isPromo)
├── backend/src/modules/superadmin/plans/sradmin.plans.schema.js [MODIFY]
├── backend/src/modules/superadmin/plans/sradmin.plans.service.js[MODIFY]
└── backend/src/modules/superadmin/plans/sradmin.plans.controller.js [MODIFY]

PHASE 3: SuperAdmin Plan Assignment (3 Modes, Staging C2 & Onboarding Step 6)
├── backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.schema.js [MODIFY]
├── backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.service.js [MODIFY]
├── backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.controller.js [MODIFY]
├── backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.routes.js [MODIFY]
├── backend/src/modules/superadmin/tenant/sradmin.tenant.write.schema.js [MODIFY]
├── backend/src/modules/superadmin/tenant/sradmin.tenant.write.service.js [MODIFY]
└── backend/src/modules/superadmin/tenant/sradmin.tenant.service.js [MODIFY]

PHASE 4: Tenant Discovery, Checkout Guards, Fulfillment & Onboarding Finalization
├── backend/src/lib/billingPeriod.js [MODIFY]
├── backend/src/modules/tenant/plans/tenant.plans.service.js [MODIFY]
├── backend/src/modules/tenant/billing/tenant.billing.service.js [MODIFY]
├── backend/src/lib/fulfillment/fulfillment.service.js [MODIFY]
├── backend/src/modules/tenant/auth/tenant.auth.service.js [MODIFY]
└── backend/src/modules/tenant/profile/tenant.profile.controller.js [MODIFY]



# Backend closed, frontend plan

`transitions.js` shows `PENDING`, `PAUSED`, `FAILED` and `ENABLED` can all move to `CANCELLED`. A cancelled mandate can't get stuck behind `AUTOPAY_ACTIVE`, so the backend is closed on my side. I'm assuming the migration ran and tests 1-15 passed. Tell me if any failed, because the frontend is built on those behaviours.

## 1. The pasted plan is the old draft; don't build the frontend from it

| Old draft says | What is actually built |
|---|---|
| Mode 1 creates a ₹0 audit invoice | **No invoice.** The `PLAN_ASSIGNED` audit row is the record. |
| `CUSTOM_PLAN_NOT_ASSIGNED` | `CUSTOM_PLAN_UNAUTHORIZED`, plus `CYCLE_LOCKED` |
| Catalog is "REGULAR PUBLIC only" | Catalog is PUBLIC and non-CUSTOM. A HIDDEN regular plan is reachable by direct link. |
| CUSTOM checkout only if staged | Staged, **or** a renewal of the current plan, only while ACTIVE or in grace |
| `isPromo` in the auth payload | **Not exposed** (see decision 2) |
| Nothing on AutoPay | `AUTOPAY_ACTIVE` blocks checkout, and cancel-now exists |
| Nothing on blocked subscriptions | `SUBSCRIPTION_BLOCKED` on tenant purchases and admin assignment |

## 2. Backend contract the frontend consumes

**Tenant `pendingPlan`**
- Shape: `{ id, name, planType, billingCycle, assignedAt }`, or `null`.
- It appears in login, `/me`, `/plans/current`, billing overview and details, the trial response and the plans list.
- It is `null` when the staged plan is not ACTIVE.
- The raw `pendingPlanId`, `pendingBillingCycle` and `pendingPlanAssignedAt` never leak.

**Admin `pendingPlan`**
- Shape: `{ planId, planName, planType, billingCycle, assignedAt, assignedBy }`.
- It uses `planId`, not `id`, so the two shapes differ. The UI needs separate types.

**Tenant plan list items**
- `lockedBillingCycle` is set for CUSTOM plans only. When set, the cycle selector is read-only.
- `renewalOnly` marks the current plan when it is deprecated, or CUSTOM and not otherwise listed.
- The public catalog never contains CUSTOM plans.
- `GET` of a single public plan returns 404 for CUSTOM or non-ACTIVE plans, and 200 for HIDDEN regular plans.

**Tenant error codes** (the UI should key on `code`, not the HTTP status)

| Code | UI response |
|---|---|
| `SETUP_REQUIRED` | Send the user back to onboarding |
| `SUBSCRIPTION_BLOCKED` | "Account blocked. Please contact support." No retry |
| `AUTOPAY_ACTIVE` | Open the cancel-AutoPay dialog |
| `CUSTOM_PLAN_UNAUTHORIZED` | "This plan isn't available to you." |
| `CYCLE_LOCKED` | Reset the selector to the locked cycle |
| `CYCLE_NOT_OFFERED`, `PLAN_NOT_ACTIVE`, `PLAN_OFFER_EXPIRED` | Refresh the plan list |
| `TRIAL_NOT_AVAILABLE` | Hide or disable the trial button for CUSTOM plans |
| `ACCOUNT_INACTIVE` | Existing account-inactive handling |

**Cancel AutoPay**
- Endpoint: `POST /tenant/billing/cancel-autopay`, body `{ reason?, immediate? }`. Response adds `immediate: boolean`.
- Error codes: `ALREADY_CANCELLED`, `NO_ACTIVE_MANDATE`, `ALREADY_CANCELLING`.
- After cancel-now, `autopayStatus` stays `ENABLED` until Razorpay's webhook confirms. Usually that takes seconds, but the UI has to handle the gap.

**Admin assign plan**
- Request fields: `assignmentMode`, `planId`, `billingCycle`, `periodEnd` or `noExpiry`, `graceDays`, `graceDebt` (`FORGIVE` or `DEDUCT`), `payment { method, reference, amountPaise, paidAt }` for Mode 2, and `reason`.
- Response fields: `activated`, `warnings[]`, `forgivenGraceDebtDays`, `mandatesQueuedForCancel` and `graceDaysDeducted`.
- Mode 3 returns `activated: false`.
- Admin error codes: `SUBSCRIPTION_BLOCKED`, `ACCOUNT_BLOCKED`, `ACCOUNT_NOT_OPERATIONAL`, `PLAN_NOT_ASSIGNABLE`, `DUPLICATE_PAYMENT_REFERENCE`, `PAYMENT_RECORDED_NOT_APPLIED`, `NO_PENDING_PLAN`.
- Other admin endpoints: `DELETE /:tenantId/pending-plan`, and migrate with `dryRun` and `expectedAmountPaise` (returns `PRICE_CHANGED`).

**Payment flags needing display labels:** `ASSIGNMENT_CLEARED`, `MANDATE_MISMATCH`, `CHARGE_AFTER_BLOCK`.

## 3. Frontend surfaces

**Admin**
- **A. Plan management form:** `planType` (REGULAR or CUSTOM), `visibility` (PUBLIC or HIDDEN), `isPromo`. CUSTOM forces HIDDEN and promo off. Remove `customTenantId` and the old enum values. Show a "copy link" action for HIDDEN regular plans only, never for CUSTOM.
- **B. Assign Plan dialog:**
  - 3-mode selector.
  - Cycle.
  - Expiry as cycle default, manual date or no expiry.
  - Offline payment fields for Mode 2 only.
  - Grace-debt choice.
  - Render `warnings[]`.
  - Handle `SUBSCRIPTION_BLOCKED` with an "Unblock first" prompt.
- **C. Subscription list and detail:**
  - Staged-plan row with the assigner.
  - "Clear staged plan" button.
  - Payment-flag labels.
- **D. Migrate dialog:** dry-run preview, then confirm with `expectedAmountPaise`.

**Tenant**
- **E. Session store and types:** add `pendingPlan`. Make sure nothing reads the old plan fields.
- **F. Onboarding Step 6 and plan selection:** staged-plan card, locked cycle, trial hidden for CUSTOM, `SETUP_REQUIRED` handling.
- **G. Plans and checkout:** `lockedBillingCycle`, a renewal-only badge, HIDDEN direct link, error-code handling.
- **H. Billing page:**
  - Staged-plan card.
  - Cancel dialog with two paths.
  - A "cancellation confirming" state after cancel-now.
  - A blocked banner.

## 4. Proposed split (at most 4 files per subpart, same rule as the backend)

| Phase | Scope | Why this order |
|---|---|---|
| **F1** | Shared foundation: API client calls, types and constants, error-code map, session store | Everything else depends on it |
| **F2** | Admin: plan form (A), assign dialog (B), subscription views (C, D) | Admin creates the staged states the tenant side consumes, so you can test end to end |
| **F3** | Tenant: onboarding, plans and checkout (E, F, G) | |
| **F4** | Tenant billing and AutoPay cancel (H), then the frontend regression pass | |

F2 and F3 will probably each split into 2-3 subparts.

## 5. Decisions and risks (my recommendations are marked)

1. **Cancel dialog.** For `ENABLED` mandates, offer "Cancel at cycle end" and "Cancel now to switch plans". For `PENDING`, `PAUSED` and `FAILED` there is only one path, because they already cancel immediately. *Recommend: when the user hit `AUTOPAY_ACTIVE`, preselect cancel-now.*
2. **Promo badge.** Tenant plan payloads don't expose `isPromo`. If tenants should see a "Limited offer" badge, that is a small backend add. *Recommend: expose it, since it's one field.* Otherwise the badge is admin-only.
3. **After cancel-now, the UI has a gap.** Buying stays blocked until the webhook lands. I haven't seen whether the billing summary exposes `autopayStatus` or `cancelRequestedAt`. If it does, the frontend can show "Cancellation confirming" and refetch every few seconds. If not, a small backend add is needed. I need to see the `formatCurrentSubscriptionSummary` output shape.
4. **Tenant creation with an initial plan.** The old draft assumed the admin create-tenant flow takes a plan. I haven't seen that file or confirmed it was aligned to the 3 modes. Tell me whether that flow exists in the UI, and if it does, paste `sradmin.tenant.write.service.js` and its schema. Treat this as a possible backend gap, not a frontend one.
5. **Pending-fields visibility on admin lists.** Mode 3 stays admin-only until paid. *Recommend: a small "Awaiting payment" badge in the admin list, driven by `pendingPlan`.*
6. **Optional backend one-liner still open.** The migration dry-run `LIVE_MANDATE_STATES` is missing `"FAILED"`. It is display-only. Say the word and I'll give you the Find/Replace.

## 6. What I need from you (don't assume, I haven't seen any frontend code)

Run these first. Replace `frontend` with your actual folder name if it differs.

```powershell
Get-ChildItem -Directory | Select-Object Name
Get-ChildItem -Path frontend\src -Recurse -Include *.js,*.jsx,*.ts,*.tsx | Select-String -Pattern "HIDDEN_LINK_ONLY|ADMIN_ONLY|PROMO|customTenantId"
Get-ChildItem -Path frontend\src -Recurse -Include *.js,*.jsx,*.ts,*.tsx | Select-String -Pattern "cancel-autopay|billing/cancel|pending-plan|assign|migrate|billing/overview|/plans"
```

Then confirm:
- Which framework and language the frontend uses (React with JS or TS, and the state library).
- The answers to decisions 1-5.
- Whether the billing summary exposes `autopayStatus`. Paste `formatCurrentSubscriptionSummary` if you're unsure.

Once I have the grep output, I'll map surfaces A-H to real file paths, lock the F1-F4 file lists and ask for the files one phase at a time. I won't write any frontend code until you say "Proceed with F1".