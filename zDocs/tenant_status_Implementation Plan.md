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





















---

# Progress Log (end of B7 and the tenant deletion fix, B8 intake)

Last updated: B1–B7 and the tenant deletion fix are closed and verified. Next up: B8 Drop 1. I am waiting for the output of the job-file listing command (section 8) so I can name the exact files.

## 1. Phase status

| Phase | Name | Status |
|---|---|---|
| B1 | Schema baseline | Done |
| B2 | State core library (`backend/src/lib/access/`) | Done |
| B3 | Auth and access enforcement, vocabulary sweep | Done |
| B4 | Admin Tenants API | Done |
| B5 | Money: webhook, fulfillment, trial, purchase, add-ons (tenant side) | Done |
| B6 | Admin subscriptions, plans and add-ons API, schema cleanup | Done and verified |
| B7 | Sessions and force logout | **Done and verified** (Drops 1–6) |
| Deletion fix | `tenantDeletion.js` rewrite plus admin delete callers | **Done and verified** (sections A–H) |
| B8 | Crons and background gate | **Intake.** Nothing written yet. |
| B9 | Add-ons (tenant side) and enterprise leads | Not started |
| B10 | Backend acceptance pass (§15 scenarios 1–20) | Not started |
| F1 to F10 | Frontend | Planning starts after B10 is approved |

## 2. What exists now

**B1. Schema**
- Three status axes replace `TenantStatus`, `isActive` and `onboardingCompleted`:
  - `onboardingStatus`: PENDING, ONBOARDING, COMPLETED.
  - `accountStatus`: ACTIVE, BLOCKED, DELETED.
  - `subscriptionStatus`: NONE, TRIALING, ACTIVE, BLOCKED, EXPIRED. GRACE_PERIOD is derived, never stored.
- AutoPay, Payment and add-on statuses have their own enums. New models: `SubscriptionIntent`, `RazorpayCancelTask`.
- `Payment` is one row per attempt. All money is integer paise.
- `RefreshToken` is the session row (fields in section 7). Enums `SessionPlatform` (WEB, MOBILE) and `SessionRevokeReason` (LOGOUT, REPLACED, FORCE_LOGOUT, ACCOUNT_BLOCKED, ACCOUNT_DELETED, USER_DEACTIVATED, PASSWORD_CHANGED, EXPIRED).
- `User.username` is required. Tombstone columns: `deletedEmail`, `deletedUsername`, `deletedGoogleId`, `deletedFacebookId`. `Tenant.contentErasedAt` marks Phase 2 erase completion.
- Schema is split under `backend/prisma/schema/*.prisma`.

**B2. State core (`backend/src/lib/access/`)**
- `evaluateAccess(tenant, subscription, now, actor)`: pure and date-driven. Access states: DELETED, BLOCKED, USER_DEACTIVATED, NOT_OPERATIONAL, PASSWORD_CHANGE, SETUP, PLAN_REQUIRED, FULL, FULL_SUBSCRIPTION_BLOCKED, LOCKED_AGENT, BILLING_ONLY.
- `effectiveSubscription(sub, now)` returns `{ state, inGrace, paidThrough }`.
- `transitions.js` has a table per axis. Writers refuse to run outside a transaction. Lock helpers: `lockTenant`, `lockSubscription`, `lockPayment`, `lockAddOn`. `runInTx` has `maxWait 5000` and `timeout 15000`.
- `cascade.js` holds the cross-axis allow-list: `activatePlanAccess`, `startTrialAccess`, `cascadeAccountBlock`, `cascadeAccountDelete`, `cascadeSubscriptionBlock`, `cancelPlanMandateForAssignment`, `cascadeBaseExpired`, `unblockAccount`.
- Also `mandateCancel.queue.js`, `settings.js` (`getAccessSettings`, `invalidateAccessSettings`), `canonicalEmail.js`, `access.audit.js` (`auditEvent`, `auditSystem`, written outside the caller's transaction), and `AuthError(message, statusCode, code, details)`.

**B3. Enforcement**
- Tenant auth: signup creates PENDING, credentials move it to ONBOARDING, step jumps are rejected, the password is verified before account state is revealed, and `lastLoginAt` is written.
- Agent auth: both stacks (`user.auth.*` and the old `-user` URLs) share `user.auth.core.js`. The parent-tenant check on refresh is closed.
- `access.guard.js` is the single guard factory. Route classes: PUBLIC, AUTH_ONLY, SETUP, BILLING_ALLOWED, FULL_APP. Guards only read `req.actorType` and `req.actorId`.
- Deleted: `subscriptionAccess.js`, `password.service.js`, `auth.utils.js`, the agent `/set-username` route, the old-stack Google login route.

**B4. Admin Tenants API (`src/modules/superadmin/tenant/`)**
- List, stats, detail, create (temp password), edit (strict), block and unblock, delete (two-phase), agent activate/deactivate.
- `lib/razorpayCancel.service.js` processes `RazorpayCancelTask` rows with retries.
- Routes (behind `authenticate, requireSRAdmin, apiLimiter`): `GET /`, `/stats`, `/:id`, `/:id/sessions`; `POST /`, `/:id/temp-password/reveal`, `/:id/temp-password/regenerate`, `/:id/force-logout`; `PUT /:id`; `PATCH /:id/block`, `/unblock`, `/users/:id/deactivate`, `/users/:id/reactivate`; `DELETE /:id`.
- Files: `sradmin.tenant.{access.controller,access.schema,access.service,controller,routes,schema,service,write.controller,write.schema,write.service}.js`.

**B5. Money**
- `lib/fulfillment/fulfillment.service.js`: `topUpProblem`, `createSubscriptionIntent`, `fulfillPayment` (one idempotent transaction, with an `assignment` parameter). Result `kind` is FULFILLED, RECORDED, HANDLED or TRIAL.
- Tenant plans, billing and add-ons services and the Razorpay webhook controller are rewritten.
- Webhook dedup is through `WebhookEvent` (`RAZORPAY_PLATFORM`). Mandate state is written only by webhooks. Refunds read `amount_refunded` via `payments.fetch`.
- Add-ons are mounted at `/tenant/billing/addons`.

**B6. Admin subscriptions, plans and add-ons (all verified)**
- **Subscriptions** (`/sradmin/subscriptions`):
  - Routes: `GET /`, `GET /:tenantId`, `POST /:tenantId/assign-plan`, `/extend`, `/block`, `/unblock`, `/migrate-plan`, `PUT /:tenantId/grace`, `PUT /:tenantId/limits`, `POST /:tenantId/addons/grant`, `POST /:tenantId/addons/:tenantAddOnId/revoke`.
  - Assign has a PAID path (intent plus `fulfillPayment` with `source: "OFFLINE"`) and a FREE path (`activatePlanAccess` with `ADMIN_ASSIGNED`, no Payment row). It forgives grace debt.
  - Audits: `PLAN_ASSIGNED`, `SUBSCRIPTION_EXTENDED`, `SUBSCRIPTION_GRACE_UPDATED`, `SUBSCRIPTION_BLOCKED`, `SUBSCRIPTION_UNBLOCKED`, `SUBSCRIPTION_LIMITS_UPDATED`, `PLAN_CHANGE_APPLIED` (migrate).
  - List and detail exclude DELETED tenants [D27]. The list filter param is `subscription=` (NONE, TRIALING, ACTIVE, GRACE, BLOCKED, EXPIRED). Item shape: `{ tenant, subscription, hasCustomLimits, updatedAt }`.
- **Migrate plan:** preview is `dryRun: true`; confirm echoes `expectedAmountPaise` or returns 409 `PRICE_CHANGED`. Eligible only when stored status is ACTIVE, not in grace, and `planSource` is PURCHASE or ADMIN_ASSIGNED. TRIALING is not migratable. It cancels the old mandate, keeps the paid period, and sends `statusUpdate` with a `note`.
- **Plans** (`/sradmin/plans`):
  - Routes: `GET /registry`, `PATCH /reorder`, `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id/toggle-status`, `POST /:id/archive`, `DELETE /:id`.
  - Status model is ACTIVE, INACTIVE (shown as "Deprecated"), ARCHIVED.
  - `serializePlan` returns `statusLabel`, `locks { editLocked, liveSubscriptions, blockedInPeriod, activeMandates, pendingCheckouts, canArchive, canDelete }`, `totalSubscribers`, `activeSubscribers`.
  - Errors: 409 `PLAN_EDIT_LOCKED`, `PLAN_ALREADY_ARCHIVED`, `PLAN_NOT_DEPRECATED`, `PLAN_HAS_LIVE_SUBSCRIBERS`, `PLAN_HAS_HISTORY`.
  - Razorpay plan IDs are nulled only after the edit-lock check passes.
- **Add-ons** (`/sradmin/addons`):
  - Routes: `PATCH /reorder`, `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `PATCH /:id/toggle-status`.
  - Price is integer paise, minimum 100.
  - `locks { editLocked, liveHolders, activeMandates, pendingCheckouts, canDelete }`. Errors: 409 `ADDON_EDIT_LOCKED`, `ADDON_HAS_HISTORY`, `ADDON_KEY_EXISTS`, `ORDER_STALE`.
  - `isActive` is the deprecate switch.
- **Small fixes:**
  - `fulfillment.service.js` flags `PLAN_ARCHIVED` only for ARCHIVED plans on non-assigned payments.
  - `assertPlanPurchasable(plan, billingCycle, customTenantId, now, currentPlanId)`: an INACTIVE plan is purchasable only as a renewal. Offer expiry is skipped on renewal. A null quarterly or annual price gives `CYCLE_NOT_OFFERED`.
  - `tenant.plans.service.js` adds `renewalOnly` to plan items. A renewal is allowed only for ACTIVE or in-grace subscribers.
  - `archiveCustomPlansForTenant(tenantId, { actorId }, db, now)` is wired into both delete branches.
- **Schema cleanup** (migration `20261127093418_b6_drop_pending_plan`, applied):
  - Dropped `pendingPlanId`, `pendingPlan`, `pendingBillingCycle`, the pending index and `pendingSubscriptions`.
  - Dropped six audit enum values: `SUBSCRIPTION_PAUSED`, `_REACTIVATED`, `_EXPIRED`, `_FREE_UNTIL_UPDATED`, `PLAN_CHANGE_SCHEDULED`, `PLAN_CHANGE_CANCELLED`.
  - Kept `PLAN_CHANGE_APPLIED` and `SUBSCRIPTION_TRIAL_EXTENDED` (the latter is unused and harmless).

**B7. Sessions and force logout (all verified)**
- Summary is in section 7.

**Tenant deletion fix (verified)**
- Summary is in section 7b.

## 3. Changes versus the original plan

- No branch ceremony and no per-phase test scripts beyond the verify per drop. Full acceptance testing happens at B10 and F10. Do not deploy anywhere with live data until B8 and the cutover checklist. **No live testing until the frontend is also finished.**
- The old agent `-user` stack is kept, sharing one core with the new stack. Its URLs and shapes are frozen, with additive changes only.
- Prod keeps its migration history, and a backfill migration is written at cutover.
- Every trial is cardless. The card-trial endpoint was dropped.
- Pause and resume emails are sent only from the confirming webhook.
- Plan lifecycle was reworked (section 5). The bulk-block helper is dropped. `trialRequiresCard` is removed from the admin API [D33].
- Plan and add-on API money is integer paise everywhere.
- B7 was delivered as six drops, not three. The session count was three creation functions, not seven.
- Force logout is one person at a time. There is no "log out everyone" option.
- The `expired-subscriptions.job` import in `server.js` line 24 is still commented out until B8. **Do not deploy this state with live data.**
- A "tenant deletion fix" drop was inserted before B8, because B8's purge jobs run through the same pipeline.

## 4. Decisions log

**Design §16**
- [D1] Admin-created tenants start `isEmailVerified=false`.
- [D2] Admin Edit cannot change username or email.
- [D3] Admin plan assignment replaces a subscription block.
- [D4] Admin may deactivate/reactivate agents, and the seat limit applies on reactivate.
- [D5] Extend paid period works on a BLOCKED subscription without unblocking it.
- [D6] Scheduled change-plan-at-period-end is dropped.
- [D7] A deleted account's login returns the generic invalid-credentials error.
- [D8] Blocking a subscription with no end date is refused.

**Implementation (silence = approved)**
- [D9] The PENDING timer restarts on each successful login or resume.
- [D10] A tenant may change username until COMPLETED.
- [D11] `POST /auth/signup` returns 409 for every "already exists" case. Only a correct password on an unfinished, ACTIVE, `createdVia SELF` signup resumes.
- [D12] Username is frozen for admin-created tenants.
- [D13] The agent `/set-username` route and the old Google login route are removed. (`user.auth.controller.js` still has a `googleLogin` handler and `loginAgentWithGoogle` exists in the core; both were kept and given `platform`.)
- [D14] During a forced password change, only `/me` and the change-password routes are open.
- [D15] The legacy setup gate keeps its old behaviour.
- [D16] Agents never get BILLING_ALLOWED or SETUP routes (plain 403).
- [D17] Support tickets stay FULL_APP.
- [D18] The add-on router uses BILLING_ALLOWED until B9.
- [D19] `enterpriseLead.routes.js` keeps `requireOnboarding` until B9.
- [D20] The unused `requireUser` import in `message.routes.js` is left alone.
- [D21] Delete is two-phase. Phase 2 can be finished via `contentErasedAt`.
- [D22] The owner types the agent temp password. It is valid for `tempPasswordValidityDays` and no copy is stored.
- [D23] Admin Edit is strict (forbidden fields return 422).
- [D24] Reactivating an agent on a tenant with no operational plan is refused.
- [D25] Delete wipes every integration row and merchant Razorpay secrets, with no outbound calls.
- [D26] Tenant-side agent update: username frozen, email uniqueness kept, `isActive` via dedicated logic.
- [D27] Deleted tenants are excluded from list, totals and subscription cards unless `account=DELETED`.
- [D28] Admin query schemas use `z.strictObject`. Unknown params return 422. Dates are UTC.
- [D29] "Expiring within N days" means TRIALING or ACTIVE with `planPeriodEnd` within N days. The stats card uses 7.
- [D30] Admin tenant detail loads tenant, agents, subscription summary and counts only.
- [D31] Delete requires `{ confirmName }` matching the business `name` (or `email` if empty).
- [D32] Delete wipes merchant Razorpay credentials locally on `TenantSubscription`.
- [D33] `trialRequiresCard` is removed from the admin plan API. The column stays until a later cleanup migration. This wins over design §3.2 and §7.3.
- [D34] A plan's entitlements are frozen like its price once subscribers depend on it (overrides design §3.1). The same applies to add-ons. One-off changes use the per-tenant limits override.

**B5 defaults**
- [P1] 1 product = 1 intent = 1 payment = 1 invoice.
- [P2] Tenant-frontend upgrade/downgrade logic is parked.
- [P3] Buying a plan while TRIALING forfeits the remaining trial days.
- [P4] Every trial is cardless and uses a MONTHLY cycle.
- [P5] Invoice number is `INV-{FY}-{TIME}{RAND}`.
- [P6] Payment on a BLOCKED or DELETED tenant is recorded with `CHARGE_AFTER_BLOCK`, with no activation and no invoice.
- [P7] Refunds set REFUNDED or PARTIALLY_REFUNDED and notify the admin. Access is not auto-terminated.
- [P8] A payment for a plan archived after intent creation fulfills with an informational flag. An amount mismatch flags without activation.
- [P9] Add-on purchase, verify and cancel go through fulfillment.
- [P10] `/cancel` is an alias of `/cancel-autopay`. `/reactivate` and `/schedule-change` are removed.
- [P11] A one-time order with a live mandate stacks the cycle. A replacing mandate cancels the old one via `RazorpayCancelTask`.
- [P12] Failure records are kept for known order attempts.

**B6 decisions**
- M1: existing subscribers of a deprecated plan can renew (AutoPay and one-time), new subscribers cannot buy it, no cutoff date. Renewal only for ACTIVE or in-grace subscribers. EXPIRED, TRIALING and BLOCKED cannot.
- M2: archive requires INACTIVE first.
- M3: TRIALING subscribers are not migrated.
- M4: INACTIVE is shown as "Deprecated".
- M5: the migrate email reuses `statusUpdate` with a note.
- Q1: `assignment` parameter on `fulfillPayment`.
- Q2: "payment received = yes" requires an end date. "No expiry" only with payment = no.
- Q3: the admin may enter the amount in integer paise. The default is the plan's GST-inclusive price for the cycle.
- Q4: Assign refuses ARCHIVED plans. An INACTIVE plan is assignable only to a tenant already on it. A CUSTOM plan goes only to its target tenant. BLOCKED, DELETED and onboarding-PENDING tenants are refused.
- Q5: extend accepts exactly one of `days` or `newPeriodEnd`. `days` counts from the later of the current end and now.
- Q6: block and unblock emails include the reason and the paid-through date.
- Grant add-on is allowed only when the subscription is ACTIVE or TRIALING.
- Parked items treated as accepted: `HIDDEN_LINK_ONLY` plans are listed to every tenant. `NO_INTENT` is reused for record-only cases. `CHARGE_AFTER_BLOCK` does not unblock. A recurring add-on renewal sets `quantity` to the latest payment's quantity. The unreachable card-trial branch is kept. Refund P7 raises the `payment_refunded` super-admin notification.

**B7 decisions**
- One live session per tenant owner and per agent. SuperAdmin keeps many.
- **A second login replaces only that same person's older session, never other users under the tenant.** Force logout is likewise per person. Block is the only action that ends everyone under a tenant.
- `sid` is carried in the access token and is mandatory in `authenticate` and the socket handshake.
- Platform comes from the optional `x-client-platform: mobile` header, else WEB.
- `join_user` is self, or an owner for an agent in their own tenant.
- `join_conversation`: owners may join any conversation in their tenant, agents only those with `assignedTo` = their id, SuperAdmin is denied (the user answered "sure").

**Deletion-fix decisions (assistant-proposed, not objected to)**
- Calling data is found only through `TenantWhatsApp.whatsappPhoneId` (= `WaCall.businessPhoneId`).
- Never delete by `"unknown"`, and never delete a phone id held by another tenant's `TenantWhatsApp` row.
- The `TenantWhatsApp` row is deleted only if calling succeeded. Otherwise it is kept with `whatsappAccessToken`, `whatsappPin` and `whatsappVerifyToken` nulled.
- `Enquiry` has no tenant link and is not erased. No email matching unless the user asks.

**Other agreed behaviour**
- PENDING limit is 24 hours. Temp password is valid 7 days with regenerate.
- Unblocking a subscription gives ACTIVE inside the paid period, otherwise EXPIRED.
- WhatsApp connect (`exchange-token`) stays FULL_APP.
- The entitlement `access` verdict is computed for the tenant, not the logged-in person.
- Guard failures for a missing or deleted actor return a generic 401 `INVALID_CREDENTIALS`.
- Profile edits and logo upload stay FULL_APP.
- `DELETE /tenant/user/push-token` uses the password-change class.
- No intent and no prior payment: record with `NO_INTENT`.
- Intent CANCELLED or EXPIRED but money arrived: fulfill normally.
- A BLOCKED-subscription tenant who pays for a new plan goes back to ACTIVE.
- The tenant must get an email when their subscription is blocked and when it is unblocked.

## 5. Plan-lifecycle requirements (user's own words, binding)

1. Never modify the price or entitlements of a plan that existing subscribers depend on. Create a new plan whenever price, features or limits change.
2. Retire the old plan from new subscriptions without disturbing existing subscribers. Deprecation never blocks, cancels or migrates anyone.
3. Admins individually decide per subscriber: stay on the old plan or migrate. Migration shows the new price and billing details and requires confirmation. No automatic migration.
4. The old plan keeps its Razorpay plan IDs. New versions get their own.
5. Archive only when no TRIALING or ACTIVE subscriptions remain.
6. `archiveCustomPlansForTenant` runs atomically in the B4 delete transaction (done) and in the B8 data-deletion path (to do).
7. No bulk-block.
8. Keep safeguards: Razorpay price and checkout protections, no-expiry handling, real-delete restrictions, tenant validation, minimum ₹1 non-zero price, strict list-query validation, no `trialRequiresCard` in output or audited fields.
9. Deprecation, migration and archival are separate operations.
10. Minimal change: reuse `INACTIVE` as "Deprecated". The simplest maintainable solution, never at the cost of billing safety.
11. Existing subscribers on deprecated plans keep working normally (AutoPay and one-time renewals) while ACTIVE or in grace. Price and entitlements stay locked while subscriptions depend on the plan, including BLOCKED subscribers whose paid period has not ended.

## 6. Key technical facts

- **Razorpay:**
  - Verify signatures: order = `HMAC_SHA256(order_id|payment_id)`. Subscription = `HMAC_SHA256(payment_id|subscription_id)`.
  - Webhooks need `req.rawBody`. `app.js` captures it when the URL contains "webhook".
  - A cycle-end cancel is refused for a mandate that never became active. Only an active mandate can be paused.
  - A Razorpay plan is immutable, and a mandate cannot move to a different plan. Razorpay cannot charge below ₹1.
- `autopayStatus` is written only by webhooks (`via: "WEBHOOK"`). `via: "SYSTEM"` may only set PENDING or NOT_APPLICABLE. `setPlanAutopay` and `setAddOnAutopay` are `(tx, id, to, { via, strict, extra })`.
- `applyPaymentStatus` is the only legal writer of `Payment.status`. A bad signature must never mark a CREATED payment FAILED.
- `SubscriptionIntent` has no `razorpayOrderId`. The link is `Payment.intentId` plus `Payment.razorpayOrderId`.
- `PaymentFlag` values: `CHARGE_AFTER_BLOCK`, `NO_INTENT`, `PLAN_ARCHIVED`, `AMOUNT_MISMATCH`.
- Model names: `PlanAddOn`, `TenantAddOn`, `SubscriptionPlan`, `TenantCreditPool`.
- `HttpError(statusCode, message, details)`: the third argument is `details`, returned as `errors`, not a code. `AuthError` is not an `HttpError`. Controllers map both via `statusCode`. Plans and add-ons services use a local `refuse(status, code, message, details)` that sets `err.code`.
- Purchase-gate errors (`assertPlanPurchasable`, `createSubscriptionIntent`) put the code under `errors`, not `code`. Left as is (B10 and F-phase).
- Select-String is case-insensitive by default.
- `SuperAdmin` has no role column. "SuperAdmin-only" means any authenticated SuperAdmin via `requireSRAdmin`.
- Imports (from `src/modules/superadmin/<module>/`): `../../../config/prisma.js`, `../../../config/logger.js`, `../../../lib/utils/http.error.js`, `../../../lib/utils/admin.audit.js` (`logAdminAction`, `buildChangeSet`), `../../../middleware/authenticate.js`, `../../../middleware/requireSRAdmin.js`, `../../../utils/response.js`. Session service: `../../../services/session.service.js` from `modules/superadmin/*` and `modules/tenant/users`, `../../services/session.service.js` from `modules/users`.
- `createAuditLog` swallows errors, so a rejected audit row does not fail the action.
- **Sessions:**
  - `ioredis` with `maxRetriesPerRequest: null` queues commands forever while Redis is down, so the session cache guards on `redisConnection.status === "ready"` and a 150 ms timeout.
  - Prisma's default for an optional relation with no `onDelete` is `SET NULL`.
- **Known accepted edge-case risks:**
  - A BLOCKED-in-period subscriber does not stop archiving. If unblocked afterwards they would be ACTIVE on an archived plan until the period ends.
  - There is no row lock on plans or add-ons, so a checkout started during an edit would hit `AMOUNT_MISMATCH`, which is recorded and flagged and never silently activated.
  - An old-mandate charge landing between migration or assign and Razorpay processing the cancel could extend the new plan at the old amount (B10).
  - Dev data only: subscriptions on the old 3× or 12× fallback prices, and add-on rows saved in rupees.
  - An agent opening an unassigned conversation no longer joins its live room. The user has not said whether that matters.
- Old seed files must not be run on the new schema (`seed.plans.js` stores `2999` as paise, `seed.js` fails on the tenant insert).

## 7. B7 (closed): sessions and force logout

**Core (`backend/src/services/session.service.js`)**
- Exports: `SESSION_TTL_MS` (7 days), `REVOKE_REASON`, `SCOPE.owner/agent/admin/tenant`, `platformFrom`, `onSessionsRevoked`, `revokeSessions(db, scope, reason, { exceptSessionId, now })` → `{ count, sessionIds, purge }` (caller calls `purge()` after commit), `endSessions`, `issueSession`, `mintRefreshToken`, `mintAccessToken`, `resolveRefresh`, `rotateRefreshToken` (CAS), `checkSession`, `logoutSession`, `findDeadSessions`, `listLiveSessions`, `deleteDeadSessions({ retentionDays = 30, now })`.
- `issueSession` takes an advisory lock per person (`pg_advisory_xact_lock(hashtext('session:TYPE:id'))`), revokes that person's live rows as REPLACED (skipped for SUPERADMIN), and returns `{ sessionId, accessToken, refreshToken, expiresAt, replacedCount }`.
- `checkSession` reads Redis first (live cache 30 s, tombstone 20 min), then the DB.
- `RefreshToken` model (table `refresh_tokens`): `id` (session id), `token`, `tenantId?`, `userId?`, `superAdminId?` (exactly one set, no `onDelete`), `expiresAt`, `isRevoked`, `createdAt`, `platform`, `userAgent?`, `ipAddress?`, `lastUsedAt`, `revokedAt?`, `revokedReason?`.

**Drops**
- **Drop 1:** `session.service.js` (above).
- **Drop 2, owner stack:** `issueTokens(tenant, ctx)`, idempotent `logoutService`, `refreshTokenService` re-checks the tenant and ends sessions with the right reason, `updateTenantPasswordService` revokes with `exceptSessionId`.
- **Drop 3, agent stack:**
  - Files: `user.auth.core.js`, `user.auth.service.js`, `user.auth.controller.js`, `tenant.users.service.js`, small edits to `user.service.js` and `user.controller.js`.
  - Agent login replaces only that agent's older session. Refresh keeps the session id and rotates with CAS (replays and simultaneous refreshes lose).
  - Deactivate, `isActive=false` update and delete end that agent's session in the same transaction, then purge after commit.
  - Password change keeps the caller's session and ends the rest. Password reset ends all of that agent's sessions.
  - The legacy `-user` stack keeps its old shapes with a non-rotating refresh.
- **Drop 4, SuperAdmin stack:** `sradmin.auth.service.js` and controller. Many sessions allowed. Logout is idempotent. Reset ends sessions with `PASSWORD_CHANGED`.
- **Drop 5, admin tenant operations:**
  - `GET /:id/sessions` lists live sessions (owner first, then newest `lastUsedAt`).
  - `POST /:id/force-logout` `{ agentId?, reason? }` ends one person. No `agentId` ends the owner only. An agent not in the tenant returns 404. It is idempotent.
  - Block ends every session (`ACCOUNT_BLOCKED`). Delete uses `ACCOUNT_DELETED`. Regenerating the temp password uses `PASSWORD_CHANGED` (409 `PASSWORD_ALREADY_SET` if the password is permanent). Admin agent deactivate uses `USER_DEACTIVATED`.
- **Drop 6, sockets and enforcement:**
  - `authenticate.js`: `sid` is mandatory. No `sid` → 401 `INVALID_CREDENTIALS`. `checkSession` failure → 503 `SESSION_CHECK_FAILED` (fail closed). Dead session → `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `USER_DEACTIVATED`, else `INVALID_CREDENTIALS`.
  - `lib/socket.js` (whole file):
    - Handshake checks the session and rejects with `e.data = { code }`.
    - `session_ended` is emitted before `disconnectSockets`.
    - A sweep runs every `SOCKET_SWEEP_MS` (default 60 s).
    - `join_tenant`, `join_superadmin`, `join_user` and `join_conversation` have ownership checks.
  - Client `socket.js` in admin-web and tenant-web stop reconnecting on `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `USER_DEACTIVATED`, `SESSION_ENDED`. `SESSION_CHECK_FAILED` retries every 5 s up to 5 times.
  - Deleted: `modules/auth/refreshToken.service.js`, `utils/tokens.js`.

**Cutover:** tokens issued before deploy have no `sid` and are rejected, so every user (owners, agents, SuperAdmins, the mobile app) logs in once.

**Contract:** the cookie and body token names are unchanged (`refreshToken`, `admin_refreshToken`, `tenant_refreshToken`, `user_refreshToken`). Login shapes: tenant `{ tenant, accessToken, requiresUsername: false, requiresOnboarding, passwordChangeRequired }`; agent `{ user, accessToken, requiresUsername, passwordChangeRequired, access }`; SuperAdmin `{ srAdmin, accessToken }`; legacy `-user` `{ user, accessToken, refreshToken, passwordChangeRequired, requiresUsername: false }`.

## 7b. Tenant deletion fix (closed)

**Cause:** `runStep` swallowed errors, and the old erase statements used fields that don't exist (`WaCall.tenantId`, `shopifyProduct.shopifyConnection`, `Enquiry.tenantId`). Calling data, the Shopify connection with its access token (breaking D25), and leads survived a delete, and `contentErasedAt` was stamped even after failures.

**`backend/src/utils/tenantDeletion.js` (whole file)**
- Calling data is found only through `TenantWhatsApp.whatsappPhoneId`. Rows are never deleted for the phone id `"unknown"` or for a phone id held by another tenant.
- The `TenantWhatsApp` row is deleted only if the calling step succeeded. Otherwise it is kept with `whatsappAccessToken`, `whatsappPin` and `whatsappVerifyToken` nulled, so a retry can still find the phone id.
- Shopify steps are reordered and use real relations: connection, back-in-stock subscriptions, images, variants, products.
- Leads erase only `EnterpriseLead`. `Enquiry` has no tenant link and is not touched. Payments and invoices are never deleted.
- Exports and returns:
  - `eraseTenantWorkspaceData(tenantId, { db })` → `{ failedSteps }`.
  - `purgeTenantWorkspaceData(tenantIds, { db })` → `{ purged, failed }`.
  - `deleteTenantsCompletely(tenantIds, { db })` → `{ deleted, failed }`.
  - `removeTenantMediaDirectories(tenantId)`.
- A failed step keeps the tenant, and `contentErasedAt` is stamped only when nothing failed.

**Admin delete (`sradmin.tenant.write.service.js`)**
- Hard delete (PENDING tenant, no billing rows) fails with 500 `ERASE_FAILED` and `errors` listing the step names, and the tenant is kept.
- Soft delete returns `erasePending: true` and `failedSteps` when Phase 2 is unfinished. `contentErasedAt` stays null, and the audit metadata records both.

**Verified:** sections A–H all passed, including the real hard-delete and soft-delete service paths. The `Erase step "calling" failed` and "also held by another tenant" log lines in the output are the intended forced-failure and shared-number cases.

**Accepted limits**
- Calls stored under an old phone id (tenant reconnected another number) can't be linked to the tenant.
- `deleteTenantsCompletely` does not delete session rows, so B8's `abandoned-accounts.job` must go through the delete pipeline.
- The real `deleteTenantService` failure path is covered only through the legacy exports.

## 8. Work carried into later phases

**B8 plan (drops).** I don't know the job and worker file paths yet. The user has been asked to run this listing and paste the output (it only lists files, no contents):

```powershell
Get-ChildItem .\src -Recurse -Include *.job.js,*.worker.js,*.cron.js | ForEach-Object { $_.FullName.Replace((Get-Location).Path + '\','') }
Get-ChildItem .\src -Recurse -Filter *.js | Select-String -Pattern 'setInterval|node-cron|cron\.schedule|new Worker\(|\.add\(.*repeat' | ForEach-Object { "$($_.Path.Replace((Get-Location).Path + '\',''))`:$($_.LineNumber): $($_.Line.Trim())" }
```

1. **Drop 1:** subscription expiry and reminders. Rewrite `expired-subscriptions.job` and `expiry-reminders.job`, and re-enable the import in `server.js` line 24.
2. **Drop 2:** deletion jobs. `data-deletion.job` (retention purge through the pipeline, retry of interrupted erases), `abandoned-accounts.job` (PENDING purge, stale-signup purge with the day-5 warning), and `archiveCustomPlansForTenant` in that path.
3. **Drop 3:** webhook worker WK2–WK7, removal of the `FAIL_TEST` leftover, Redis dedupe-key release on failure (WK4), per-provider webhook cleanup, and the Razorpay cancel retry.
4. **Drop 4:** audit cleanup with `SYSTEM` as actor, session cleanup via `deleteDeadSessions`, the gate on workers and intervals, `invalidateAccessSettings()` in the settings service, and the `reconcilePendingMoney` fixes.

**B8 requirements**
- All jobs from the plan, plus the gate on workers and intervals.
- Rewrite `expired-subscriptions.job.js`, which still uses removed `pendingPlanId`, `pendingPlan`, `pendingBillingCycle`, `freeUntilDate`, `gracePeriodEnd` and the removed `sendScheduledPlanChangeCancelledEmail`. It must not audit with `SUBSCRIPTION_EXPIRED` (no longer in the enum). An "expired" audit value would need a new migration.
- Rewrite `expiry-reminders.job` (skip blocked and deleted tenants), `abandoned-accounts.job` (line 59 joins tenant emails; it should go through the delete pipeline, which also deletes session rows), and `data-deletion.job`.
- Legacy exports `purgeTenantWorkspaceData` (used by `data-deletion.job.js`) and `deleteTenantsCompletely` (used by `abandoned-accounts.job.js`) now take `{ db }` and return `{ purged|deleted, failed }`. The B8 jobs must handle `failed`.
- Retry job: find soft-deleted tenants with `contentErasedAt` null and re-run the erase.
- Call `archiveCustomPlansForTenant` in the data-deletion/purge path.
- Webhook worker WK2–WK7. Remove the `FAIL_TEST` leftover. Release the Redis dedupe key on failure (WK4).
- The settings service must call `invalidateAccessSettings()`.
- The PENDING purge audit passes `tenantId: null` and puts the id in `metadata`.
- Fix the `reconcilePendingMoney` log field `reconciledCount` and review the scan window.
- Session cleanup job calling `deleteDeadSessions`.
- BLOCKED accounts are skipped by every purge. The post-unblock purge date follows L40.
- Inbound handling follows the §4 table: store-only for EXPIRED, dropped for BLOCKED and DELETED. WooCommerce handlers return identical responses for unknown tenants and bad signatures.

**B9**
- Add-on status model and purchase gate. Old lowercase readers in `tenant.addons.service.js`.
- `enterpriseLead.controller.js` still writes the old lowercase `subscriptionStatus: "inactive"` (line 145). Rewrite it through the B6 assign-plan service.
- Align the add-ons verify (falls back to a null amount if the Razorpay fetch fails) with the plans verify.
- Per-route access classes on the add-on mount (AD9). Merge the duplicated `extractAddOnUnits`.
- Enterprise leads become a request record with controlled transitions. WITHDRAWN replaces deleting. `getLead` stops returning the whole tenant row (X25).

**B10 checks**
- Scenarios 1–20. B6's "done when" is 8, 9, 12, 13, 17, 18. B7's is 16.
- Old-mandate charge landing after assign or migrate but before the Razorpay cancel.
- Every renewal charge calls `fulfillPayment` with an already-ENABLED mandate. Confirm `autopayStatus` is untouched.
- Exercise every fulfillment and webhook Prisma lookup at runtime.
- Is `"payment_received"` an enum or a free string?
- A deprecated-plan holder (ACTIVE or grace only) can renew by AutoPay and one-time. A new buyer cannot. A renewing holder with an expired promo offer still passes.
- An AutoPay renewal on an INACTIVE plan no longer raises the false `PLAN_ARCHIVED` flag.
- Purchase-gate error codes land under `errors`. Decide whether to fix.
- Hard-delete of a PENDING tenant leaves no orphan CUSTOM plan.
- Migrate-plan: preview vs confirm (`PRICE_CHANGED`), mandate cancel, paid period unchanged.
- Add-on edit lock and deprecate behaviour. Plan archive and edit-lock scenarios 17 and 18.
- Scenario 16 under concurrent logins. Block and force logout killing HTTP and sockets.
- Tenant deletion actually erases calling, Shopify and leads data (verified at the service level; re-check end to end).

**Frontend**
- All plan, add-on and revenue prices are paise (divide by 100).
- Admin web calls `/admin/...` with PATCH, but the backend mounts `/sradmin/...` with POST/PUT (fix in F1).
- tenant-web: about 14 files read the old vocabulary.
- Admin-created tenants land on "Verify email" (step 2). Add a forced change-password page and an agent locked screen.
- Tenant checkout needs a "processing, confirming with the bank" state that refetches on `pending: true`. Cancel, pause and resume return `pending: true` and are webhook-confirmed. The verify response has three outcomes: pending, held for review, activated. No card trial in the UI.
- Plans: label "Deprecated" from `statusLabel` (the registry returns `enums.statusLabels`). The archive UI is two steps (deprecate, then archive). Archiving a non-deprecated plan returns 409 `PLAN_NOT_DEPRECATED`. Use the plan `locks` object.
- Add-ons: `locks` object, `activeSubscribers` (= `liveHolders`), `totalPurchases`, price in paise (minimum 100).
- Tenant plan items carry `renewalOnly` (true only for the tenant's own deprecated plan). Show a renewal-only label and hide it from new-purchase flows.
- The migrate UI is a `dryRun: true` preview followed by a confirm that echoes `expectedAmountPaise`.
- Admin subscription list: item shape `{ tenant, subscription, hasCustomLimits, updatedAt }`, filter param `subscription=`.
- Tenant-side `assertPlanPurchasable` errors return their code under `errors`, not `code`.
- F4: the Sessions tab and a per-row Force logout button in the admin drawer (`GET /sradmin/tenants/:id/sessions`, `POST /sradmin/tenants/:id/force-logout`).
- F7: an axios interceptor for `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `ACCOUNT_NOT_OPERATIONAL`, `PASSWORD_CHANGE_REQUIRED`. It must also handle 503 `SESSION_CHECK_FAILED` (transient, do not log the user out) and `USER_DEACTIVATED`, plus the tenant-web in-app "you were signed out" screen/redirect (the tenant-web `socket.js` only stops the socket).
- The admin delete response may include `erasePending: true` and `failedSteps`; the UI should show it. Hard delete can fail with 500 `ERASE_FAILED` and `errors` listing step names.

## 9. Cutover checklist (not for now)

- Write the prod backfill migration. Do not run the dev-generated migration on prod. Include the B6 drops (3 columns, 1 index, 6 enum values), preceded by an audit-row check for the dropped actions.
- Back-fill NULL `username` on legacy tenants and agents.
- Handle live `rzp_live_` mandates. Rotate the default passwords.
- Confirm prod runs `NODE_ENV=production` (the OTP `0000` bypass depends on it).
- Old `-user` reset links issued before deploy stop working.
- Drop the orphaned `passwordReset` table.
- Docker, port and nginx hardening. Deploy order: build backend, then `migrate deploy`.
- Set `RAZORPAY_WEBHOOK_SECRET` and optionally `ADMIN_ALERT_EMAIL`.
- Re-enable the `expired-subscriptions` job import in `server.js` (B8).
- After B7 Drop 6, all pre-deploy tokens (no `sid`) are rejected, so every user logs in once.

## 10. Parked

- Merchant-webhook dedupe (WE5). A central "send to Meta" function. Cloudflare.
- Accountant items: invoice numbering, GST type, inclusive vs exclusive, invoice and billing-audit retention.
- Moving merchant-gateway fields off `TenantSubscription`.
- Upgrade/downgrade UI and the over-limit-agents guard.
- `HIDDEN_LINK_ONLY` plans listed to every tenant.
- Dropping the `trialRequiresCard` column. Removing the unused `SUBSCRIPTION_TRIAL_EXTENDED` enum value (only if asked).
- A `PaymentFlag` value for refunds (needs a migration).
- Clone-plan endpoint (not included unless asked).
- Stored replacement-plan link and `deprecatedAt`/`deprecatedBy` columns.
- A deprecated-plan renewal cutoff date (M1: none).
- A GST-inclusive total in the migrate preview.
- Letting lapsed, trialing or blocked tenants renew a deprecated plan (confirmed not allowed).
- A tenant in-app notice alongside block/unblock emails (offered, not requested).
- The `HttpError` code-as-details mis-shaping in the tenant purchase gate.
- SuperAdmin joining tenant conversations over sockets (denied by default).
- Console mojibake `??` remains in other files' logs (`contact.queue.service.js`, `shopify`, `woocommerce`). Only `lib/socket.js` was cleaned.
- The legacy `-user` logout still depends on the refresh token being sent. The `-user` stack is slated for removal once the mobile app is updated.
- Matching `Enquiry` rows to a tenant by email on delete (not done unless asked).
- Calls under an old phone id or `"unknown"` remain after tenant delete (accepted).

## 11. Open items (non-blocking)

- **Audit actor type (check first in B8):**
  - The deletion verify script passed `type: "SUPERADMIN"` as the actor, and the audit write failed with "Invalid value for argument `actorType`. Expected SenderType." The delete still worked because `createAuditLog` swallows the error.
  - It is not yet known what the real admin controller passes. The user has been asked to run a command that prints the `SenderType` enum and the `actorType` usages in `superadmin/tenant`.
  - If the real path passes `SUPERADMIN`, every admin audit row is being dropped and fixing it becomes the first item of B8. If it passes a valid type, nothing to fix.
- Tenant-web two-browser socket check (log in as the same user in two browsers; the first should log "Session ended: SESSION_REPLACED" and stop retrying).
- The `join_conversation` allow-path has not been checked by hand. `call.socket.js` tenant-ownership checks are unverified.
- Does the agent reset screen use a link token or a typed code? `password.service.js` was deleted on the assumption of a link token.
- If another cron crashes the dev server (`abandoned-accounts`, `data-deletion`, `expiry-reminders`), disable that import until B8.
- The reports service's first-line path comment says `superadmin/` but the file lives in `reports/`. Left as is.
- Dev DB runbook: stop the dev server, then `cd .\backend; npx prisma migrate dev; npx prisma generate`.
- The user said live testing happens only after the frontend is also finished.

## 12. Working rules

- Ask for files by exact path. Never assume. Do not re-request files already pasted in the live session. Do not rewrite whole files from summaries; ask for the real file. List exactly what is outstanding.
- Split work into drops and request files per drop only. Each drop touches whole files so a file is edited once.
- Deliver module by module. Do not generate code until the user says "go" or "proceed".
- The first line of every new or modified file is the exact relative path comment. Never alter existing ones.
- Zod for validation (not Joi). ESM only.
- Windows PowerShell: no `Out-File`. Use `Get-ChildItem -Recurse | Select-String` (never `Select-String -Recurse`).
- Run node checks from `backend/` with a dynamic `import()` or a here-string piped to `node --input-type=module`. Verifies must exercise real Prisma fields and create their own throwaway rows (the dev DB has no tenant and no SuperAdmin). Stop the dev server before `prisma generate`.
- Email templates use blue `#2563EB` and no emojis.
- Give find-and-replace blocks against the user's actual pasted text, state what is done and what remains, and keep checklists short.
- Minimal-change preference: avoid unnecessary endpoints, abstractions, columns, enum renames and audit enum values.

---
