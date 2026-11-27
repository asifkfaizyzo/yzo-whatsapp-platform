# Implementation Plan

This plan covers the tenant status system, the admin Tenants page and the Plans module. Mobile is excluded. The only mobile-related constraint is that the existing agent and owner auth URLs, methods, body shapes and response shapes stay unchanged, with additive changes only. No code is written until you say "Proceed with implementation".

I'm treating the design document as approved, including the seven [D] defaults in §16, unless you say otherwise.

## How we'll work

- **One phase at a time.** At the start of each phase I name the exact files I need and anything I'm unsure about. You paste them, and I deliver that phase's code. You test it, then say "next phase".
- **Git branch.** The reset schema removes fields that dozens of files read. Do the whole rebuild on a branch (e.g. `status-rebuild`) and don't deploy it mid-way.
- **The app may not boot between B1 and B3.** B1 changes the schema and B3 finishes the vocabulary sweep. We test auth and the Tenants API from B3 onward, and money flows from B5.
- **Every new or modified file** carries its path comment on line 1. Existing path comments are never touched.
- **Conventions kept as they are:** `sradmin.*` file naming, `parseOrThrow` and `zod.strictObject` in superadmin, `loadLocked` with `SELECT … FOR UPDATE`, `ok(res, message, data)` in superadmin, and the validation style of each module.

## Backend order

| Phase | Name | Depends on |
|---|---|---|
| B1 | Schema baseline | none |
| B2 | State core library | B1 |
| B3 | Auth and access enforcement, plus vocabulary sweep | B2 |
| B4 | Admin Tenants API | B3 |
| B5 | Money: webhook, fulfillment, trial and purchase | B3 |
| B6 | Admin subscriptions and plans API | B4, B5 |
| B7 | Sessions and force logout | B3 |
| B8 | Crons and background gate | B5, B6 |
| B9 | Add-ons and enterprise leads | B5, B6 |
| B10 | Backend acceptance pass | all |

The order is driven by these dependencies:
- Admin "assign plan" reuses the B5 fulfillment service, so B5 comes before B6.
- The Tenants page has a Sessions tab and a Force logout button, so B7 must finish before the Tenants frontend.
- B7 doesn't depend on B4–B6, so it can be swapped with them if you want.

---

# Part 1: Backend

## B1. Schema baseline

**Goal:** one new baseline migration that implements §10 of the design.

**Work**
- New enums: onboarding, account, subscription, AutoPay, payment, add-on, plan source, payment source, purchase type, and plan status gaining ARCHIVED.
- Tenant: all status, lifecycle and temp-password fields. Email, username, `googleId` and `facebookId` become nullable-unique, with a non-unique original snapshot.
- `User`: required `username`, `lastLoginAt`.
- `TenantSubscription`: `subscriptionStatus` defaults to NONE, plus `graceEndsAt`, the grace-days override, `planSource`, `moneyReceived` and `autopayStatus`. Money columns move from Float to integer paise or Decimal (decided in B1).
- New tables: Payment (reshaped, one row per attempt), SubscriptionIntent, and the session columns on `RefreshToken`.
- `TenantAddOn`: status enum, source, AutoPay status.
- `SubscriptionPlan`: ARCHIVED, `trialRequiresCard`.
- `AuditAction` and `AuditModule` additions, and the `PlatformSettings` additions (§10).
- Removed: the old `TenantStatus`, `isActive`, `onboardingCompleted`, `TenantAuth`, `TenantDataDeletion`, `freeUntilDate`.

**I need from you:** at B1 start, the output of one sweep grep over backend, admin-web and tenant-web for the removed field and enum names. That gives the exact blast-radius list for the sweep in B3.

**Done when:** `prisma migrate reset` runs clean on your native Postgres and `prisma generate` succeeds.

**Risk:** if `seed.js` writes removed fields, the reset will fail at seeding. I won't touch it. You'll recreate your SuperAdmin your usual way.

## B2. State core library

**Goal:** the single source of truth for status logic. It has no endpoints and no UI, and it is the first thing we can test in isolation.

**Work (proposed folder `backend/src/lib/access/`; I'll confirm placement against what I see)**
- **Vocabulary constants**, imported everywhere so no string literals remain.
- **`evaluateAccess(tenant, subscription, now)`**, a pure function that implements §4 and returns `canLogin / canUseApp / billingOnly / reason / code`. It is date-driven and includes derived GRACE.
- **One writer service per axis** with the allowed-transition tables (§5). Illegal transitions throw.
  - Onboarding is system only.
  - Account covers block, unblock and delete.
  - Subscription covers activate, block, unblock, expire and grace.
  - AutoPay and Payment are webhook-only.
- **The cross-axis allow-list** (§6) as explicit named functions, not scattered side effects.
- **Settings loader** that returns grace, retention and PENDING values from `PlatformSettings`.
- **Utilities:**
  - canonical-email function
  - username uniqueness shared across Tenant and User, excluding SuperAdmin
  - coded `AuthError` that carries `code`
- **Audit helper:** system actions use `SenderType.SYSTEM`.

**I need:** nothing new if I stay with files already seen. I'll confirm the exact `lib/` layout from your tree.

**Done when:** a script covers every row of the §4 table and every transition in §5, including grace boundaries and "late cron" cases. Whether to use a test runner depends on question 3 below.

## B3. Auth and access enforcement, plus vocabulary sweep

**Goal:** the app boots again on the new model, and block, delete and the login-order rule actually work.

**Work**
- **Tenant auth:**
  - signup step 1 creates PENDING with `pendingExpiresAt`
  - credentials complete → ONBOARDING
  - server rejects wizard step jumps (V2)
  - login verifies the password before revealing account state
  - `lastLoginAt` is written
  - OAuth signup and login follow the same rules
  - Google `email_verified` is checked
  - `trial/start` requires server-side `emailVerified`
  - the legacy `setUsername` guard flow is removed
- **Agent auth, both stacks.** The old `-user` family and the new stack are both live, so both call one shared login/refresh core. URLs and response shapes are unchanged. `requiresUsername` is always false. Fixes: password checked first, parent tenant checked on refresh (the live hole), `lastLoginAt` written, `err.code` passed through the controller's `handle`.
- **Middleware:** `authenticate`, `requireTenant`, `requireUser`, `requireTenantOrUser`, `requireSetupAccess` and `subscriptionAccess` all call `evaluateAccess`. `subscriptionAccess` stops writing state inside requests. The `url.includes("/tenant/billing")` bypass is removed. Route classes (PUBLIC / AUTH_ONLY / BILLING_ALLOWED / FULL_APP) are declared per route.
- **Vocabulary sweep:** every remaining reader of the old fields is switched to the new fields. That means entitlement context, the webhook worker's operational check (WK1, the blocked-tenant hole), reports and revenue queries, and the tenant profile and plans services. Logic beyond renaming is left for later phases.
- **Deleted accounts** get the generic invalid-credentials response.

**I need:** the tenant profile and setup files, the tenant plans controller and routes, the superadmin reports and revenue services, and the sweep output from B1.

**Done when:**
- A blocked tenant and its agents can't log in or refresh, on both agent stacks.
- A wrong password on a blocked account gives the generic error.
- The app boots and the tenant-web login works.

## B4. Admin Tenants API

**Goal:** everything the Tenants page needs, except plan and subscription actions.

**Work**
- **List:** `GET /` with server-side filters (§8.2), pagination and plan-by-ID, returning the nested per-axis shape the frontend will render.
- **Stats:** `GET /stats`, server-computed (§8.3).
- **Detail:** `GET /:id`.
- **Create:** the admin sets the username and either types a temp password or generates one. The tenant starts ONBOARDING with `mustChangePassword`, and the welcome email is sent. Encrypted temp-password copy, 7-day validity, SuperAdmin-only reveal (audited) and regenerate.
- **Forced password change** in the tenant auth path: restricted token, `PASSWORD_CHANGE_REQUIRED`, change-password clears the flag.
- **Edit:** it can no longer write status, `isActive`, step, email or username.
- **Block and unblock:** reason stored on the row, sessions revoked, mandates cancelled through a Razorpay cancel service (retry-capable).
- **Delete:** one soft-cascade service. It cancels mandates, erases tenant content and the business details entered in onboarding, soft-deletes agents, revokes sessions, deletes the integration rows, releases identifiers into the snapshot, archives the custom plan, and writes the trial registry. Billing and audit rows are kept. Hard-delete is allowed only for PENDING tenants with no billing rows.
- **Agent activate/deactivate** with the seat check on reactivation.
- **Removed:** approve, deactivate/reactivate tenant, and the free-text status writes.
- **Agent creation changes** (inside the tenant users service): username required, tenant must be COMPLETED, temp-password flow, tokens no longer returned.

**I need:** `tenant.users.service.js` and `user.service.js` (seen, but I'll re-read them for this phase), the email templates module, and the integration disconnect logic that has to move out of `razorpay.oauth.controller.js` into a service (R2).

**Done when:** acceptance scenarios 10, 11, 14 and 15 work through the API.

## B5. Money: webhook, fulfillment, trial and purchase

**Goal:** payments and AutoPay are Razorpay-driven, and activation is reliable.

**Work**
- **Verify the Razorpay claims first** (§13 of the design). They must be checked against current docs or test-mode keys before this phase's code is written. See question 4.
- **Intent first:** a purchase records a SubscriptionIntent, then calls Razorpay. Verify compares Razorpay's plan, amount and quantity against the stored intent. The client no longer sends trusted `planId`, `addOnId` or `quantity` (closes AD1/W6).
- **One fulfillment service** serves plan orders, add-on orders, top-ups, autopay charges and offline assignment. It creates the Payment row and invoice and activates in one transaction. It's idempotent, so duplicate events produce one payment and one invoice.
- **Webhook rewrite:** dedupe through `WebhookEvent` with provider `RAZORPAY_PLATFORM` (insert `processed=false`, work in a transaction, set `processed=true`). Events write AutoPay and Payment only. `halted` sets AutoPay FAILED and sends an email. A charge for a blocked or deleted tenant triggers `CHARGE_AFTER_BLOCK`. `refund.created` handles partial refunds. A charge with no matching intent is flagged, not silently dropped (W7).
- **Trial service:** no card → TRIALING + COMPLETED. With card → mandate then trial, with `start_at` if confirmed. Canonical-email registry. `planActivatedAt` set. Billing cycle taken from the plan.
- **Tenant billing service:**
  - cancel AutoPay at cycle end
  - pause and resume affect AutoPay only (a subscription is never "paused")
  - no "reactivate subscription" (recreating a mandate is a new purchase)
  - list endpoints return shaped rows, not raw ones
  - invoice GET no longer creates invoices
- **Invoices:** bill-to and tax snapshot at issue time. Numbering, GST type and inclusive/exclusive go through one settings-driven function, because the accountant decision is deferred.
- A one-time order never cancels the plan mandate (W15).
- **Reconcile job** replaces "mark stale PENDING as FAILED".

**I need:** `razorpay.webhook.controller.js`, `tenant.plans.service.js`, `tenant.billing.*`, `lib/billing.js`, `lib/invoice.js`, `lib/billingPeriod.js` and the add-on service. I've seen them all, so I'll just re-read them as I work.

**Done when:** scenarios 3, 4, 5, 6, 7 and 19 pass in Razorpay test mode.

## B6. Admin subscriptions and plans API

**Work**
- **Assign plan** (§3.3): payment received yes/no, end date or "no expiry", cancels a live mandate, refused for BLOCKED and DELETED accounts, replaces a subscription block.
- **Other actions:** extend paid period, set or lengthen grace, subscription block and unblock (reason required, mandate cancel, unblock by date), limits override, add-on grant and revoke (grant refused when the subscription is NONE).
- **List and detail** reshaped to the new vocabulary. `hasEverPaid` is replaced by `planSource` and `moneyReceived`.
- **Plans:**
  - `ARCHIVED` and `POST /:id/archive` with the guard
  - a bulk-block helper that lists the affected subscriptions
  - price lock (plans and add-ons)
  - `trialRequiresCard` settable in create and update
  - name changes no longer rewrite subscription snapshots (PL7)
  - CUSTOM plan's target tenant must be live (PL6)
- **Removed:** pause, expire, reactivate, free-until, change-plan-at-period-end.

**Done when:** scenarios 8, 9, 12, 13, 17 and 18 pass.

## B7. Sessions and force logout

**Work**
- **`issueSession()`** replaces all seven session-creation sites. It is a transactional swap with a deterministic winner for simultaneous logins.
- **Sessions:** one live session per tenant owner and agent, never for SuperAdmin. The session ID is carried in the access token and verified per request. The session is stored in Postgres with a Redis cache that falls back to the DB.
- **Revocation:** password reset, block and force logout end sessions immediately. Logout is idempotent (J6).
- **Codes:** `SESSION_REPLACED` on kick.
- **Sockets:** a handshake check, disconnect on kick or block, and ownership fixes for `join_user` and `join_conversation` (Y6).
- **Admin endpoint:** `POST /:id/force-logout` and session listing for the drawer.

**Contract note:** the session ID rides inside the existing access token, and no response shape changes.

**I need:** `lib/socket.js`, `session.service.js` and `refreshToken.service.js` (all seen), plus the exact seven call sites from the earlier grep.

**Done when:** scenario 16 holds under concurrent logins, and block and force logout kill HTTP and sockets.

## B8. Crons and background gate

**Work**
- **Jobs:**
  - aging (persist EXPIRED by date, trigger add-on cycle-end cancels)
  - PENDING purge
  - stale-signup purge with a day-5 warning
  - retention purge through the delete pipeline
  - reminders that skip blocked and deleted tenants and survive one failed email
  - Razorpay cancel retry
  - per-provider webhook cleanup
  - audit cleanup that follows the new retention rule and uses `SYSTEM` as the actor
- **BLOCKED accounts are skipped by every purge.** The post-unblock purge date follows L40.
- **Gate:** start of every worker job, per batch in broadcasts, `sendMessageService`, scheduled Shopify/Woo jobs at run time, and the `server.js` interval loops.
- **Inbound handling** follows the §4 table: store-only for EXPIRED (media downloaded on arrival), dropped for BLOCKED and DELETED. WooCommerce handlers return identical responses for unknown tenants and bad signatures.
- **Cleanups:** the `FAIL_TEST` leftover is removed (WK5). The Redis dedupe key is released when processing fails (WK4).

**I need:** the broadcast, call-media, email and zoho-sync workers, `flowEngine` entry points, and the Shopify interval jobs I haven't read fully.

**Done when:** scenarios 1, 2, 10 (still not purged) and 20 pass.

## B9. Add-ons and enterprise leads

**Work**
- **Add-ons:**
  - the status model (ACTIVE, EXPIRED, REVOKED) and AutoPay status
  - purchase gate (account and subscription ACTIVE)
  - cancel = AutoPay CANCELLED, add-on runs to its end date
  - base EXPIRED → cycle-end cancel of add-on mandates
  - the `isBaseSubscriptionOperational` copy is replaced by `evaluateAccess`
  - per-route access classes on the add-on mount (AD9)
  - the duplicated `extractAddOnUnits` is merged
- **Enterprise leads:**
  - a lead is a request record with controlled transitions
  - WITHDRAWN replaces deleting
  - activation goes through the B6 assign-plan service
  - `getLead` stops returning the whole tenant row (X25)

**Done when:** the §2.6 rules hold.

## B10. Backend acceptance pass

All 20 scenarios from §15 are run against the finished backend (Razorpay test mode for the money ones) and logged pass/fail. The backend is then frozen for frontend work.

---

# Part 2: Frontend

Planning for the frontend starts only after B10 is approved, but this is the outline. I haven't seen every tenant-web file the vocabulary sweep touches, so I'll ask for those at the start of each phase.

## Admin web

**F1. Foundation**
- Fix `api/tenants.js` and add subscription and plan API files for the real endpoints. This removes the `/admin/...` 404s (F10).
- Status vocabulary constants (replacing the unused ones in `tenant.constants.js`).
- Reusable badges, one per axis, with grace rendering.
- A server-pagination and filter-state hook.
- A generic coded-error handler: toast plus action by `code`.
- Removal of dead code.

**F2. Tenants list**
- Table with the new columns (§8.1).
- Server-side filters (§8.2), stat cards (§8.3) from the stats endpoint, and honest loading, empty and error states.
- No client-side stats, growth badges or "Pending Approvals".

**F3. Tenant actions**
- State-aware action menu (§8.4).
- Create form with temp-password mode, edit form without username or email, block modal (fixes the F1 argument bug), typed-confirmation delete, force logout, agent activate/deactivate.
- Modals show success only after the server confirms (F3 bug).

**F4. Detail drawer**
- The seven tabs of §8.5: Overview, Subscription, Payments and invoices, Team, Sessions, Credentials and Audit.
- Temp-password reveal with an audit warning.
- Add-on statuses shown here only.

**F5. Subscription modals**
- Assign plan (payment received toggle, end date or no expiry), extend, grace, subscription block/unblock, limits, add-on grant/revoke.
- Each is wired to its real endpoint, with the removed actions gone.

**F6. Plans page**
- ARCHIVED state, archive flow with the bulk-block step, price-lock messaging, `trialRequiresCard` field and status filters.

## Tenant web

**F7. Vocabulary and guards**
- Replace the old status vocabulary in about 14 files (K1).
- Auth store and route guards driven by the server's access result.
- Remove all client-fabricated state (K2).
- One axios interceptor for `ACCOUNT_BLOCKED`, `ACCOUNT_NOT_OPERATIONAL`, `PASSWORD_CHANGE_REQUIRED` and `SESSION_REPLACED`.
- Forced change-password page.
- Remove the dead `planStatus` logic (K4).
- Agent locked screen.

**F8. Onboarding and plan selection**
- Stepper aligned to PENDING → ONBOARDING → COMPLETED.
- Plan selection and payment with a "processing, confirming with the bank" state that refetches.
- Trial flows (with and without a card).
- Enterprise request.

**F9. Billing page**
- AutoPay status and copy (cancelled needs re-authorizing, pausing doesn't extend the plan).
- Banners for grace, expired and subscription-blocked.
- Add-ons list and purchase rules, payments and invoices.
- Owner-only billing, with agents seeing the locked screen.
- Sidebar locking aligned to access (K5).

**F10. Frontend acceptance pass**
- Scenarios 1–20 from the UI side, with a regression pass over the admin pages.

---

## Questions before B1

1. Is the design document, including the §16 [D] defaults, approved as written?
2. May I treat a `status-rebuild` branch as the working branch? Everything stays off `main` until B10.
3. Do you have any automated test setup (jest, vitest or similar)? I won't assume one. Without it, B2's verification is a runnable script and the rest is manual scenarios.
4. Do you have Razorpay test-mode keys, and can you or the boss verify the six unverified Razorpay claims before B5?
5. Do you want the order above, or Sessions (B7) before the money phase?

Once you've answered, say "Proceed with implementation" for B1. I'll start with the single sweep grep and the exact file list for that phase.






---





















# Progress Log (end of B5)

Last updated: end of B5. Next up: B6.

## 1. Phase status

| Phase | Name | Status |
|---|---|---|
| B1 | Schema baseline | Done. `prisma validate` passes. Migration generated on the dev DB, not for prod. |
| B2 | State core library (`backend/src/lib/access/`) | Done |
| B3 | Auth and access enforcement, vocabulary sweep | Done. B3a, B3b and B3c applied and verified by grep. |
| B4 | Admin Tenants API | Done. B4a, B4b-1, B4b-2, B4c and B4d applied. Migration `b4_tenant_admin_complete` applied. |
| B5 | Money: webhook, fulfillment, trial, purchase | Done. Drops 1, 2A, 2B, 2C and 3A-3D delivered. All import checks passed, including the combined 7-module check. |
| B6 | Admin subscriptions and plans API | Next. Intake in progress (see section 6). |
| B7 | Sessions and force logout | Not started |
| B8 | Crons and background gate | Not started |
| B9 | Add-ons and enterprise leads | Not started |
| B10 | Backend acceptance pass (scenarios 1 to 20) | Not started |
| F1 to F10 | Frontend | Planning starts after B10 is approved |

## 2. What exists now

**B1. Schema**
- Three independent status axes replace `TenantStatus`, `isActive` and `onboardingCompleted`:
  - `onboardingStatus`: PENDING, ONBOARDING, COMPLETED.
  - `accountStatus`: ACTIVE, BLOCKED, DELETED.
  - `subscriptionStatus`: NONE, TRIALING, ACTIVE, BLOCKED, EXPIRED. GRACE_PERIOD is derived and never stored.
- AutoPay, Payment and add-on statuses have their own enums.
- New models: `SubscriptionIntent`, `RazorpayCancelTask`.
- `Payment` is one row per attempt, and all money is integer paise.
- `RefreshToken` is now the session row, and its `id` is the session ID.
- `User.username` is required.
- Tombstone columns: `deletedEmail`, `deletedUsername`, `deletedGoogleId`, `deletedFacebookId`.
- `Tenant.contentErasedAt` marks completion of the Phase 2 content erase.
- `PlatformSettings` gained the pending, stale-signup, temp-password and audit-retention values.
- Audit enums gained `USER_CREATED`, `USER_UPDATED`, `USER_DELETED`.
- Removed: `TenantAuth`, `TenantDataDeletion`, `freeUntilDate`, `gracePeriodEnd`.
- The schema is split under `backend/prisma/schema/*.prisma`.

**B2. State core (`backend/src/lib/access/`)**
- Constants and error codes.
- `evaluateAccess(tenant, subscription, now, actor)` is pure, synchronous and date-driven. The first matching row of the §4 table wins. It returns a frozen object: `state`, `reason`, `subscriptionState`, `canLogin`, `canUseApp`, `canUseBilling`, `canUseSetup`, `passwordChangeOnly`, `agentLocked`, `billingOnly`, `code`, `message`, `notice`.
- Access states: DELETED, BLOCKED, USER_DEACTIVATED, NOT_OPERATIONAL, PASSWORD_CHANGE, SETUP, PLAN_REQUIRED, FULL, FULL_SUBSCRIPTION_BLOCKED, LOCKED_AGENT, BILLING_ONLY.
- `effectiveSubscription(sub, now)` returns `{ state, inGrace, paidThrough }`. A trial has no grace. A BLOCKED subscription keeps access while `paidThrough`.
- `transitions.js` has a table per axis. Writers refuse to run outside a transaction. Lock helpers: `lockTenant`, `lockSubscription`, `lockPayment`, `lockAddOn`.
- `cascade.js` holds the cross-axis allow-list: `activatePlanAccess`, `startTrialAccess`, `cascadeAccountBlock`, `cascadeAccountDelete`, `cascadeSubscriptionBlock`, `cancelPlanMandateForAssignment`, `cascadeBaseExpired`, `unblockAccount`.
- `mandateCancel.queue.js`: `queueMandateCancels(tx, tenantId, { scope: "ALL"|"PLAN"|"ADDONS", atCycleEnd, reason })`. It queues only live autopay states and skips tasks already PENDING or DONE.
- Also: `settings.js` (`getAccessSettings`), `canonicalEmail.js`, `access.audit.js` (`auditEvent`).
- `isUsernameAvailable` is unique across Tenant and User and excludes SuperAdmin.

**B3. Enforcement**
- Tenant auth:
  - Signup creates PENDING.
  - Credentials move the tenant to ONBOARDING.
  - Wizard step jumps are rejected with `ILLEGAL_TRANSITION`.
  - The password is verified before any account state is revealed.
  - `lastLoginAt` is written on every login.
- Agent auth:
  - Both stacks (`user.auth.*` and the old `-user` URLs) share `user.auth.core.js`.
  - The parent-tenant check on refresh is closed.
- Guards:
  - `access.guard.js` is the single guard factory.
  - Route classes are PUBLIC, AUTH_ONLY, SETUP, BILLING_ALLOWED and FULL_APP.
  - `subscriptionAccess.js` is deleted.
- Sweep done in: entitlements, reports, revenue, tenant profile, webhook worker WK1, billing read path, `billingPeriod.js`.
- Deleted: `password.service.js`, `auth.utils.js`, the agent `/set-username` route, the old-stack Google login route.

**B4. Admin Tenants API and agent management**
- **B4a (read):**
  - `GET /sradmin/tenants` has strict Zod query validation and server-side filters across all axes, including derived GRACE and `expiringInDays`. It paginates and returns a nested per-axis shape.
  - `GET /stats` is server-computed.
  - `GET /:id` returns the tenant, non-deleted agents, a subscription summary and workspace counts.
- **B4b-1 (create and temp password):**
  - `POST /` creates the tenant in ONBOARDING step 2 with `isEmailVerified=false`, `mustChangePassword=true`, `tempPasswordEnc` and a 7-day expiry.
  - `POST /:id/temp-password/reveal` is audited and uses `decryptStrict`.
  - `POST /:id/temp-password/regenerate` revokes sessions.
  - Welcome and temp-password emails go directly via `sendEmail`, bypassing BullMQ, so plaintext never reaches Redis or the DLQ.
  - Tenant and agent login enforce `tempPasswordExpiresAt`.
- **B4b-2 (agents):**
  - `tenant.users.*` rewritten. The owner must be COMPLETED. Agent username is required and globally unique.
  - The owner types the temp password. No tokens are returned on create. No plaintext password logging.
  - The seat check is atomic under the tenant lock. Agent delete tombstones the row.
- **B4c (block and unblock):**
  - `PATCH /:id/block` and `/unblock` use `cascadeAccountBlock` and `unblockAccount`. They revoke sessions, kick the cancel worker and send the `accountBlocked` email.
  - `lib/razorpayCancel.service.js` processes `RazorpayCancelTask` rows with short leases, 8 attempts and backoff `[1,5,15,60,180,360,720]` minutes. It falls back to an immediate cancel if a cycle-end cancel is refused with a 4xx, and raises a notification when it gives up.
  - Admin agent activate/deactivate enforces the operational-plan and seat checks.
- **B4d (delete and edit):**
  - `PUT /:id` is strict. Forbidden fields return 422.
  - `DELETE /:id` needs `{ confirmName }`. PENDING tenants with no billing rows are hard-deleted. Everyone else goes through the two-phase soft-delete and content erase.
  - `tenantDeletion.js` is rewritten. Legacy export names stay until B8.
  - `updateTenantPasswordService` verifies the current password and clears the temp-password columns.
  - Legacy `/approve`, `/deactivate`, `/reactivate` and `/status` routes removed.

**B5. Money (all drops delivered)**

*Verified building blocks (not rewritten in Drop 3):*
- `lib/billing.js`: `getGSTConfig`, `computeTaxPaise`, `calculateGST`, `toPaise`, `toRupees`, `formatPaise`.
- `lib/billingPeriod.js`: `addDays`, `addMonthsUTC`, `addCycleDuration`, `getPlanPriceForCycle`, `monthlyEquivalent`, `isPlanOfferExpired`, `assertPlanPurchasable`, `computeActivationPeriod`, `extractAddOnUnits`, `verifyRazorpayHmac`, `getOrCreateRazorpayPlanForSubscriptionPlan`, `getOrCreateRazorpayPlanForAddOn`, `cancelRazorpaySubscriptionBestEffort`.
- `lib/invoice.js`: `getInvoiceSettings`, `generateInvoiceNumber`, `buildInvoiceSnapshot`, `resolveInvoicePdfPath`, `generateInvoicePDF`. The PDF is rendered strictly from the stored snapshot.
- `razorpayCancel.service.js` and `reconcile.service.js` were checked and need no change.

*3A. `lib/fulfillment/fulfillment.service.js`:*
- Exports: `topUpProblem`, `createSubscriptionIntent`, `fulfillPayment`.
- `createSubscriptionIntent`:
  - The server never trusts client price, plan id or quantity. It validates the cycle and add-on, and top-ups via `topUpProblem` (400 `ADDON_MISCONFIGURED`).
  - `expectedAmount` is the GST-inclusive price of one charge.
  - It returns `{ intent, tax, planOrAddOnName }`.
- `fulfillPayment` is one transaction (`maxWait 5000`, `timeout 20000`) shared by orders, autopay, offline and reconcile. It locks the tenant and subscription, runs the idempotency lookup, resolves the intent and product, then either records only or fulfills.
- Record-only path (payment CAPTURED, a flag, no activation, no invoice):
  - `CHARGE_AFTER_BLOCK`: the account is BLOCKED or DELETED, or a renewal arrives while the subscription is BLOCKED.
  - `NO_INTENT`: no product, onboarding PENDING, duplicate, plan or add-on gone, undeliverable top-up, detached mandate, invalid add-on cycle. The note carries the real reason.
  - `AMOUNT_MISMATCH`: the amount differs from `expectedAmount`, or none could be determined. Not applied to offline.
- A non-ACTIVE plan gets informational flag `PLAN_ARCHIVED` and is still fulfilled.
- Normal fulfillment:
  - `splitPaidTotal` reverse-splits the paid total.
  - PLAN uses `computeActivationPeriod`, then `activatePlanAccess(PURCHASE, moneyReceived: true)`, then `bindPlanMandate`.
  - TOPUP uses `grantCredits`.
  - Recurring ADDON stacks on a running `expiresAt`, sets `quantity` to the latest payment's quantity, then calls `bindAddOnMandate`.
  - The Invoice comes from the snapshot, and the intent is marked FULFILLED.
- Mandate binding:
  - The mandate is stored as PENDING via `SYSTEM`. The webhook moves it to ENABLED.
  - A replaced plan mandate is queued with reason `PLAN_MANDATE_REPLACED` and set CANCELLED via WEBHOOK.
  - A replaced add-on mandate gets a `RazorpayCancelTask` upsert.
- Result `kind`: `FULFILLED | RECORDED | HANDLED | TRIAL`. For TRIAL the payment and invoice are null, so use `fulfilled.payment?.id`.
- Post-commit: kick the cancel worker if needed, write audit and notification, generate the PDF and send the email for FULFILLED.

*3B. `tenant/plans/` (service and controller replaced; schema and routes unchanged):*
- Routes:
  - Public: `GET /public`, `GET /public/:id`.
  - Behind `authenticate, requireTenantBilling`: `GET /`, `GET /current`, `POST /start-trial`, `/create-order`, `/verify-order`, `/create-subscription`, `/verify-subscription`.
- `startTrialService`:
  - Allowed from NONE or EXPIRED only. BLOCKED returns 403 `SUBSCRIPTION_BLOCKED`. Other states return 400 `ALREADY_SUBSCRIBED`.
  - It claims `TrialEmailRegistry` first. If the email was already used, it returns 409 `TRIAL_ALREADY_USED`.
  - A trial on another tenant's CUSTOM plan returns 404. There is no card check.
- `createPlanOrderService`:
  - Order of operations: intent, then Razorpay order, then a CREATED Payment row linked by `intentId` and `razorpayOrderId`.
  - Any failure abandons the intent and returns 502 `ORDER_CREATE_FAILED`.
  - A total under 100 paise returns 400 `INVALID_AMOUNT`.
- `verifyPlanOrderService`:
  - A bad signature writes nothing and returns 400 `INVALID_SIGNATURE`.
  - It fetches the payment from Razorpay, checks the order link (`PAYMENT_ORDER_MISMATCH`) and captured status (`assertPaymentCaptured`), and takes the amount from Razorpay.
  - It returns a pending result while settlement is still in progress.
- Subscription create and verify follow the same pattern: Razorpay plan first, then intent, then subscription, with 502 `SUBSCRIPTION_CREATE_FAILED` on failure.
- Verify response: `{ success, pending, kind, activated, alreadyHandled, paymentId, invoiceNumber, flag }`. `activated:false` with `pending:false` means the money was recorded and held for review.
- `trialRequiresCard` is no longer exposed. Quarterly and annual price blocks include `gstPaise`.

*3C. `tenant/billing/` (service and controller replaced; schema and routes unchanged):*
- Routes behind `authenticate, requireTenantBilling`:
  - `GET /overview`, `/details`, `/invoices`, `/payments`, `/invoices/:invoiceId/download`, `/payments/:paymentId/invoice`.
  - `POST /cancel-autopay`, `/cancel` (alias), `/pause`, `/resume`.
  - `/reactivate` and `/schedule-change` are removed.
- Overview returns `accessState: { state, canUseApp, canUseBilling, code, message, notice }`, taken from `req.access`.
- Cancel:
  - Requires a mandate in a live state. `atCycleEnd` is true only when the mandate is ENABLED.
  - An empty queue result or a P2002 error returns 409 `ALREADY_CANCELLING`.
  - It sets `cancelRequestedAt` and `cancellationReason`, kicks the worker, sends the tenant confirmation email and returns `pending: true`.
- Pause requires ENABLED. Resume requires PAUSED. Both call Razorpay only, write no DB status, audit `{ requested, confirmed:false }` and return `pending: true`. A gateway failure returns 502 `GATEWAY_ERROR`.
- Pause and resume emails are sent only from the webhook, once confirmed (user decision).
- Admin alert emails go out only when `ADMIN_ALERT_EMAIL` is set.

*3D. `webhook/razorpay/razorpay.webhook.controller.js`:*
- Signature and parsing:
  - Timing-safe HMAC over `req.rawBody` with a length check.
  - A missing secret returns 500. A missing raw body or invalid JSON returns 400.
- Dedup and retry:
  - Dedup is through `WebhookEvent` (`RAZORPAY_PLATFORM`), keyed on `x-razorpay-event-id`, with a body-hash fallback.
  - A processed duplicate returns 200 `already_processed`. An unprocessed one is re-dispatched. Errors return 500 so Razorpay retries.
- Mandate resolution:
  - A mandate is found by its own subscription id: the plan first, then the add-on.
  - Stale events are ignored. Add-on events can no longer overwrite plan autopay state.
- Event mapping:
  - `activated` sets ENABLED. `halted` sets FAILED.
  - `paused` and `resumed` set PAUSED and ENABLED. When applied for a plan mandate, they send tenant and admin emails.
  - `cancelled` and `completed` set CANCELLED and close cancel tasks.
- `subscription.charged` (captured only) calls `fulfillPayment` with `source: "AUTOPAY"`. It then moves PENDING or FAILED to ENABLED unless Razorpay says the mandate is cancelled, completed, expired, halted or paused.
- `order.paid` calls `fulfillPayment` with `source: "ONLINE"`. It skips payments that carry `invoice_id`.
- `payment.failed` marks only a null-`razorpayPaymentId` CREATED or PENDING row FAILED.
- Refunds read the authoritative `amount_refunded` via `payments.fetch`, apply only a higher total, and set REFUNDED or PARTIALLY_REFUNDED. A super-admin notification of type `payment_refunded` is raised. Access is unchanged.

*2C. `tenant/addons/`:*
- Mounted at `/tenant/billing/addons`, before `/tenant/billing`.
- Routes (all behind `authenticate, requireTenantBilling`): `GET /available`, `/mine`; `POST /purchase`, `/verify`, `/:id/cancel-autopay`, `/:id/pause`, `/:id/resume`.
- Zod schemas: `purchaseAddOnSchema` (`addOnId`, `quantity` 1..100, `autoPay`) and others.
- Recurring add-ons need a base plan in TRIALING, ACTIVE or GRACE_PERIOD. Top-ups need none and no AutoPay.
- 409 `ADDON_MANDATE_ACTIVE` when a live mandate exists.
- Cancel upserts a `RazorpayCancelTask` directly.

## 3. Changes versus the original plan

- No branch ceremony and no per-phase test scripts. Testing happens once, after B10 and F10. Do not deploy anywhere with live data until B8 and the cutover checklist.
- The old agent `-user` stack is kept. It shares one core with the new stack. Its URLs and shapes are frozen, with additive changes only.
- The plan's "new baseline migration" was replaced by Option B. Prod keeps its history, and a backfill migration is written at cutover.
- B3c absorbed the billing read path, revenue and reports, entitlement context and the fail-closed `operationalGate`.
- B4 was split into B4a, B4b-1, B4b-2, B4c and B4d.
- **B5, trials:** every trial is cardless. The card-trial endpoint was dropped at the user's direction. Cardless trials use a MONTHLY cycle.
- **B5, pause and resume:** only confirmed emails from the webhook. No "requested" emails.
- **B5, delivery:** B5 was delivered as module-by-module drops (libs, plans, billing, add-ons, then Drop 3 rewrites of fulfillment, plans, billing and webhook).
- Revenue figures and all money columns are integer paise in every admin response.

## 4. Decisions log

**Design document §16**
- [D1] Admin-created tenants start `isEmailVerified=false`.
- [D2] Admin Edit cannot change username or email.
- [D3] Admin plan assignment replaces a subscription block.
- [D4] Admin may deactivate/reactivate agents, and the seat limit applies on reactivate.
- [D5] "Extend paid period" works on a BLOCKED subscription without unblocking it.
- [D6] Scheduled "change plan at period end" is dropped.
- [D7] A deleted account's login returns the generic invalid-credentials error.
- [D8] Blocking a subscription with no end date is refused.

**Introduced during implementation (silence = approved)**
- [D9] The PENDING timer restarts on each successful login or resume.
- [D10] A tenant may change their username until COMPLETED, then it is frozen.
- [D11] `POST /auth/signup` returns 409 for every "already exists" case. Only a correct password on an unfinished, ACTIVE, `createdVia SELF` signup resumes it.
- [D12] Username is frozen from the start for admin-created tenants.
- [D13] The agent `/set-username` route and the old Google login route are removed.
- [D14] During a forced password change, only `/me` and the change-password routes are open.
- [D15] The legacy setup gate keeps its old behaviour.
- [D16] Agents never get BILLING_ALLOWED or SETUP routes. They get a plain 403.
- [D17] Support tickets stay FULL_APP.
- [D18] The whole add-on router uses BILLING_ALLOWED until B9.
- [D19] `enterpriseLead.routes.js` keeps `requireOnboarding` until B9.
- [D20] The unused `requireUser` import in `message.routes.js` is left alone.
- [D21] Delete is two-phase. Phase 2 can be finished later via `contentErasedAt`.
- [D22] The owner types the agent temp password. It is valid for `tempPasswordValidityDays` and no copy is stored.
- [D23] Admin Edit is strict. Forbidden fields return 422.
- [D24] Reactivating an agent on a tenant with no operational plan is refused.
- [D25] Delete wipes every integration row and the merchant Razorpay secrets, with no outbound calls.
- [D26] Tenant-side agent update: username frozen, email uniqueness kept, `isActive` goes through the dedicated logic.
- [D27] Deleted tenants are excluded from list, totals and subscription cards unless `account=DELETED`.
- [D28] Admin query schemas use `z.strictObject`. Unknown parameters return 422. Dates are UTC.
- [D29] "Expiring within N days" means TRIALING or ACTIVE with `planPeriodEnd` within N days. The stats card uses 7.
- [D30] Admin tenant detail loads tenant, agents, subscription summary and counts only. Billing and sessions come from sub-resources.
- [D31] Delete requires `{ confirmName }` matching the business `name` (or `email` if empty).
- [D32] Delete wipes merchant Razorpay credentials locally on `TenantSubscription`.

**B5 defaults**
- [P1] No add-on bundling in plan checkout: 1 product = 1 intent = 1 payment = 1 invoice.
- [P2] Tenant-frontend upgrade/downgrade logic is parked.
- [P3] Buying a plan while TRIALING forfeits the remaining trial days.
- [P4] Superseded by the user: every trial is cardless, and the tenant pays with a card only after the trial.
- [P5] Invoice number format is `INV-{FY}-{TIME}{RAND}`, Indian FY, settings-driven.
- [P6] Payment on a BLOCKED or DELETED tenant is recorded as `CHARGE_AFTER_BLOCK`, with no activation and no invoice.
- [P7] Refunds set REFUNDED or PARTIALLY_REFUNDED and notify the admin. Access is not auto-terminated.
- [P8] A payment for a plan archived after intent creation fulfills with an informational flag. An amount mismatch flags without activation.
- [P9] Add-on purchase, verify and cancel go through the fulfillment pipeline.
- [P10] `/cancel` is an alias of `/cancel-autopay`. `/reactivate` and `/schedule-change` are removed.
- [P11] A one-time order with a live mandate stacks the cycle. A replacing mandate cancels the old one through `RazorpayCancelTask`.
- [P12] Failure records are kept for known order attempts.

**B5 behaviours applied unless you object**
- No intent and no prior payment: record with `NO_INTENT`, no activation, no invoice.
- Intent already CANCELLED or EXPIRED but money arrived: fulfill normally.
- A tenant whose subscription is BLOCKED who pays for a new plan goes back to ACTIVE (legal in `transitions.js`).
- `NO_INTENT` is reused for several record-only cases, because `PaymentFlag` has no other value.
- A renewal charge on an admin-blocked subscription is `CHARGE_AFTER_BLOCK` and does not unblock.
- A recurring add-on renewal sets `quantity` to the latest payment's quantity.
- The unreachable card-trial authorisation branch in `fulfillment.service.js` stays (harmless).
- Refund P7: the webhook raises a super-admin notification (`payment_refunded`), not a payment flag. A flag would need a migration adding a `PaymentFlag` value.
- The four add-on decisions: base-plan requirement, AutoPay quantity above 1, direct `RazorpayCancelTask` write, route set and mount path.

**B6 decision (new)**
- [D33] `trialRequiresCard` is removed from the admin plan API. The column stays in the schema until a later cleanup migration. Note: `sradmin.plans.schema.js` already doesn't accept it. It survives only in `AUDITED_PLAN_FIELDS` in `sradmin.plans.service.js`.

**Other agreed behaviour**
- PENDING limit is 24 hours.
- Temp password is valid 7 days with regenerate.
- Unblocking a subscription gives ACTIVE inside the paid period, otherwise EXPIRED.
- WhatsApp connect (`exchange-token`) stays FULL_APP.
- The entitlement `access` verdict is computed for the tenant, not the logged-in person.
- Guard failures for a missing or deleted actor return a generic 401 `INVALID_CREDENTIALS`.
- Profile edits and logo upload stay FULL_APP.
- `DELETE /tenant/user/push-token` uses the password-change class.

## 5. Key technical facts

- **Razorpay:**
  - Verify signatures: order = `HMAC_SHA256(order_id|payment_id)`. Subscription = `HMAC_SHA256(payment_id|subscription_id)`.
  - Webhooks need `req.rawBody`. `app.js` captures it when the URL contains "webhook".
  - Razorpay rejects a cycle-end cancel for a mandate that never became active. It only pauses an active mandate.
  - `refund.created` and `refund.processed` both fire per refund, each with its own event id.
- **`autopayStatus` is written only by Razorpay webhooks.** `via: "SYSTEM"` may only set PENDING or NOT_APPLICABLE. Only `via: "WEBHOOK"` may set ENABLED, PAUSED, FAILED or CANCELLED. `NOT_APPLICABLE→PENDING` only, never straight to ENABLED.
- **`applyPaymentStatus`** is the only legal writer of `Payment.status`. A bad-signature check must never mark a CREATED payment FAILED, because FAILED is terminal.
- **`SubscriptionIntent` has no `razorpayOrderId` column.** The link is `Payment.intentId` plus `Payment.razorpayOrderId`.
- **`PaymentFlag`** has exactly four values: `CHARGE_AFTER_BLOCK`, `NO_INTENT`, `PLAN_ARCHIVED`, `AMOUNT_MISMATCH`.
- **Model names:** `PlanAddOn` (not `AddOn`), `TenantAddOn`, `SubscriptionPlan`, `TenantCreditPool`.
- **Import conventions:** `config/prisma.js`, `config/razorpay.js` (default export), `config/logger.js`, `lib/utils/http.error.js`, `utils/response.js`, `middleware/authenticate.js` (singular `middleware`).

## 6. B6 intake (Admin subscriptions and plans API)

**Scope (from the plan):**
- **Assign plan (§3.3):**
  - Inputs: payment received yes/no, end date or "no expiry".
  - It cancels a live mandate.
  - Refused for BLOCKED and DELETED accounts. It replaces a subscription block.
  - It reuses B5 fulfillment and the `activatePlanAccess` cascade with `planSource: ADMIN_ASSIGNED`.
- **Other actions:** extend paid period, set or lengthen grace, subscription block/unblock (reason required, mandate cancel), limits override, add-on grant/revoke (grant refused when the subscription is NONE).
- **List and detail** reshaped. `hasEverPaid` is replaced by `planSource` and `moneyReceived`.
- **Plans:**
  - `ARCHIVED` status and `POST /:id/archive` with the guard.
  - Bulk-block helper listing the affected subscriptions.
  - Price lock (plans and add-ons).
  - PL6: a CUSTOM plan's target tenant must be live.
  - PL7: a rename no longer rewrites subscription snapshots.
- **Removed:** pause, expire, reactivate, free-until, change-plan-at-period-end.
- **Money:** `seed.plans.js` converted to paise.

**Findings from the files received so far (old code not to be carried forward):**
- `sradmin.plans.service.js`:
  - `NOT_EXPIRED` uses lowercase `"expired"` (line 19) and the delete guard does the same (line 388). Both are invalid enum values and would throw at runtime.
  - Rename rewrites `currentPlan` on subscriptions (PL7).
  - The delete guard reads `pendingPlanId`.
  - `trialRequiresCard` sits in `AUDITED_PLAN_FIELDS`.
- `sradmin.plans.schema.js`:
  - Prices are rupee `z.number()` with 2 decimals up to 10,000,000. They become integer paise.
  - `PLAN_STATUSES` lacks ARCHIVED.
- `sradmin.plans.controller.js`:
  - Uses `logAdminAction` from `lib/utils/admin.audit.js`.
  - The B4 intake found that older admin audit calls used values matching no enum, with errors swallowed. I must check `admin.audit.js` before reusing it. B4 used `auditEvent` instead.
- `sradmin.subscriptions.service.js`:
  - Uses the old vocabulary throughout: lowercase statuses (`trialing`, `payment_failed`, `cancel_at_period_end`, `paused`, `expired`), `tenant.status`, `tenant.isActive`, `Payment.status: "SUCCESS"`, `paymentType`, `billingType`, the removed `freeUntilDate` and `gracePeriodEnd`, `autopayEnabled`, and a hand-rolled `loadLocked`.
  - It can't run against the current schema. It is replaced wholesale, not patched.
  - It imports `getRazorpay`, but the verified export of `config/razorpay.js` is the default `razorpay`.
- Admin subscription routes known so far: `POST /:tenantId/reactivate` (to be removed). The rest are confirmed when the routes file is read.
- Routes are mounted at `/sradmin/plans` and `/sradmin/subscriptions`. The admin-web currently calls `/admin/...` (frontend fix in F1).

**Proposed, to confirm when the schema file is read:**
- Drop `TenantSubscription.pendingPlanId`, `pendingBillingCycle` and the `pendingPlan` relation with a migration, per D6.
- Remove the pause, expire, reactivate, free-until, plan-change-scheduled and plan-change-cancelled audit enum values.
- Plan API input and output carry integer paise, consistent with the rest of the backend. The frontend divides by 100.

## 7. Work carried into later phases

**B6:** as in section 6, plus these items:
- Fix `middleware/access.guard.js` lines 43-44 and 60-61 if they are real leftovers.
- Decide the fate of `scheduledPlanChangeCancelled.js`. It is probably removable.
- Check `zoho.plan.service.js` for rupee assumptions.

**B7:**
- `issueSession()` replaces all session-creation sites.
- Until then, these still use `deleteMany` or the old helpers:
  - tenant provider-takeover
  - tenant, agent and SuperAdmin password reset
  - tenant `deactivateUserByIdService` and `deleteUserByIdService`
  - `revokeAllTenantTokens` and `revokeAllTokens` in the admin tenant service
- Owner `updateTenantPasswordService` must end other sessions.
- Agent `updateUserPasswordService` must end other sessions only.
- Sockets: handshake check and ownership fixes.
- Consume the `postCommit` descriptors from `cascade.js`.

**B8:**
- All jobs listed in the plan, plus the gate on workers and intervals.
- Rewrite the old-field readers:
  - `expired-subscriptions.job.js` (still uses `freeUntilDate`, `pendingPlanId`, `gracePeriodEnd`)
  - `expiry-reminders.job.js`
  - `abandoned-accounts.job`
  - `data-deletion.job`
- Webhook worker WK2 to WK7.
- The settings update service must call `invalidateAccessSettings()`.
- The PENDING purge audit entry passes `tenantId: null` and puts the ID in `metadata`.
- Remove the `FAIL_TEST` leftover.
- Finish interrupted erases via `contentErasedAt`.
- Fix the `reconcilePendingMoney` log field `reconciledCount`, which reports the number scanned, and review the scan window.

**B9:**
- Add-on status model and purchase gate.
- Old lowercase readers in `tenant.addons.service.js` and `sradmin.addons.service.js`.
- `enterpriseLead.controller.js` is still a live writer of the old vocabulary. Rewrite it through the B6 assign-plan service.
- Align the add-ons verify with the plans verify (502 and `assertPaymentCaptured`). It currently falls back to a null amount, which fails safe as `AMOUNT_MISMATCH`.

**B10 (verification items):**
- Every renewal charge calls `fulfillPayment` with an already-ENABLED mandate. Confirm `autopayStatus` is untouched. If not, it is a one-line fix in `fulfillment.service.js`.
- Prisma queries are validated only at runtime. Exercise every fulfillment and webhook lookup.
- Open question: is `"payment_received"` a notification enum or a free string?

**Frontend:**
- The F1 to F10 outline stands, plus these items:
  - Revenue and plan prices are paise, so divide by 100.
  - Admin web calls `/admin/subscriptions/...` with PATCH, but the backend mounts `/sradmin/subscriptions` with POST/PUT.
  - tenant-web: about 14 files read the old vocabulary.
  - Admin-created tenants must land on "Verify email" (step 2).
  - Add a forced change-password page and an agent locked screen.
  - Tenant checkout needs a "processing, confirming with the bank" state that refetches on `pending: true`.
  - Cancel, pause and resume return `pending: true` and are confirmed by webhook. The UI must refetch.
  - The verify response has three outcomes: pending, held for review, activated.
  - No card trial in the UI.

## 8. Cutover checklist (not for now)

- Write the prod backfill migration. Do not run the dev-generated migration on prod.
- Back-fill NULL `username` on legacy tenants and agents.
- Handle live `rzp_live_` mandates.
- Rotate the default passwords.
- Confirm the prod container runs `NODE_ENV=production`, because the OTP `0000` bypass depends on it.
- Old `-user` reset links issued before deploy stop working.
- Drop the orphaned `passwordReset` table.
- Docker, port and nginx hardening.
- Deploy order: build backend, then `migrate deploy`.
- Set `RAZORPAY_WEBHOOK_SECRET` and (optionally) `ADMIN_ALERT_EMAIL`.

## 9. Parked

- Merchant-webhook dedupe (WE5).
- A central "send to Meta" function.
- Cloudflare.
- Accountant items: invoice numbering, GST type, inclusive vs exclusive, invoice and billing-audit retention.
- Moving merchant-gateway fields off `TenantSubscription`.
- Upgrade/downgrade UI and the over-limit-agents guard.
- Whether `listTenantPlansService` should hide `HIDDEN_LINK_ONLY` plans from the tenant list. Today it lists them to everyone.
- Dropping the `trialRequiresCard` column.
- A `PaymentFlag` value for refunds (needs a migration).

## 10. Open items (non-blocking)

- Does the agent reset screen use a link token or a typed code? `password.service.js` was deleted on the assumption of a link token.
- If a cron crashes the dev server (`abandoned-accounts`, `data-deletion`, `expired-subscriptions`, `expiry-reminders`), disable that import until B8.
- The reports service's first-line path comment says `superadmin/`, but the file lives in `reports/`. Left as is.
- `assertPlanPurchasable`'s cycle-offered check is effectively a no-op. `createSubscriptionIntent` revalidates it.
- Dev DB runbook: stop the dev server, then `cd .\backend; npx prisma migrate dev; npx prisma generate`.

## 11. Working rules

- Ask for files by exact path. Never assume. Do not re-request files already pasted in the session.
- Deliver module by module, with no bundling across directories. Do not generate code until you say "go".
- The first line of every new or modified file is the exact relative path comment. Never alter existing ones.
- Zod for validation. ESM only. Windows PowerShell: no `Out-File`, and use `Get-ChildItem -Recurse | Select-String`.
- Run node checks from `backend/`. Stop the dev server before `prisma generate`.
- Email templates use blue `#2563EB` and no emojis.

---
