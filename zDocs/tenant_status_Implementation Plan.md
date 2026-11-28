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
---
# Progress Log (end of B9, B10 intake)

Last updated: **B1–B9 and the tenant deletion fix are closed and verified.** B9 Drop 2 (enterprise leads) printed `ALL PASSED` after one fix: `enterpriseLead.admin.routes.js` on disk was still the old file importing the removed `deleteLead`, and was replaced. Next up is **B10**, the backend acceptance pass. I'm waiting for the user to paste §15 (all 20 scenarios) and §2.6 (add-ons) as text. The design document is no longer in the session, and I won't write acceptance tests from guesses.

The "Implementation Plan" section above this log is unchanged.

## 1. Phase status

| Phase        | Name                                                                | Status                                                     |
| ------------ | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| B1           | Schema baseline                                                     | Done                                                       |
| B2           | State core library (`backend/src/lib/access/`)                      | Done                                                       |
| B3           | Auth and access enforcement, vocabulary sweep                       | Done                                                       |
| B4           | Admin Tenants API                                                   | Done                                                       |
| B5           | Money: webhook, fulfillment, trial, purchase, add-ons (tenant side) | Done                                                       |
| B6           | Admin subscriptions, plans and add-ons API, schema cleanup          | Done and verified                                          |
| B7           | Sessions and force logout                                           | Done and verified (Drops 1–6)                              |
| Deletion fix | `tenantDeletion.js` rewrite plus admin delete callers               | Done and verified                                          |
| B8           | Crons and background gate                                           | Done and verified (Drops 1, 2, 3A, 3B, 4 in Parts 1 and 2) |
| B9           | Add-ons (tenant side) and enterprise leads                          | **Done and verified** (Drop 1 add-ons, Drop 2 leads)       |
| B10          | Backend acceptance pass (§15 scenarios 1–20)                        | **Intake.** Needs §15 and §2.6 text from the user          |
| F1 to F10    | Frontend                                                            | Planning starts after B10 is approved                      |

## 2. What exists now

**B1. Schema**

- Three status axes replace `TenantStatus`, `isActive` and `onboardingCompleted`:
  - `onboardingStatus`: PENDING, ONBOARDING, COMPLETED.
  - `accountStatus`: ACTIVE, BLOCKED, DELETED.
  - `subscriptionStatus`: NONE, TRIALING, ACTIVE, BLOCKED, EXPIRED. GRACE_PERIOD is derived, never stored.
- AutoPay, Payment and add-on statuses have their own enums. New models: `SubscriptionIntent`, `RazorpayCancelTask`.
- `Payment` is one row per attempt. All money is integer paise.
- `RefreshToken` is the session row (section 7). Enums `SessionPlatform` and `SessionRevokeReason`.
- `User.username` is required. Tombstone columns: `deletedEmail`, `deletedUsername`, `deletedGoogleId`, `deletedFacebookId`. `Tenant.contentErasedAt` marks Phase 2 erase completion.
- Schema is split under `backend/prisma/schema/*.prisma`.
- B9 added `withdrawn` to `EnterpriseLeadStatus` (migration `20261128102305_b9_lead_withdrawn`, applied, Prisma Client v6.19.3 generated).

**B2. State core (`backend/src/lib/access/`)**

- `evaluateAccess(tenant, subscription, now, actor)`: pure and date-driven. States: DELETED, BLOCKED, USER_DEACTIVATED, NOT_OPERATIONAL, PASSWORD_CHANGE, SETUP, PLAN_REQUIRED, FULL, FULL_SUBSCRIPTION_BLOCKED, LOCKED_AGENT, BILLING_ONLY.
- `effectiveSubscription(sub, now)` returns `{ state, inGrace, paidThrough }`.
- `transitions.js` has a table per axis. Writers refuse to run outside a transaction. Lock helpers: `lockTenant`, `lockSubscription`, `lockPayment`, `lockAddOn`. `runInTx` has `maxWait 5000` and `timeout 15000`.
- `cascade.js` is the cross-axis allow-list. `unblockAccount` is in `writers/account.writer.js`.
- Also `mandateCancel.queue.js`, `settings.js` (`getAccessSettings`, `invalidateAccessSettings`), `canonicalEmail.js`, `access.audit.js` (`auditEvent`, `auditSystem`, written outside the caller's transaction), `AuthError(message, statusCode, code, details)`, and `tenantMode.js` (B8).

**B3. Enforcement**

- Tenant auth: signup creates PENDING, credentials move it to ONBOARDING, step jumps are rejected, the password is verified before account state is revealed, and `lastLoginAt` is written.
- Agent auth: both stacks (`user.auth.*` and the old `-user` URLs) share `user.auth.core.js`. The parent-tenant check on refresh is closed.
- `access.guard.js` is the single guard factory. Route classes: PUBLIC, AUTH_ONLY, SETUP, BILLING_ALLOWED, FULL_APP.
- Deleted: `subscriptionAccess.js`, `password.service.js`, `auth.utils.js`, the agent `/set-username` route, the old-stack Google login route.

**B4. Admin Tenants API (`src/modules/superadmin/tenant/`)**

- List, stats, detail, create (temp password), edit (strict), block and unblock, delete (two-phase), agent activate/deactivate, sessions list, force logout.
- Routes (behind `authenticate, requireSRAdmin, apiLimiter`): `GET /`, `/stats`, `/:id`, `/:id/sessions`; `POST /`, `/:id/temp-password/reveal`, `/:id/temp-password/regenerate`, `/:id/force-logout`; `PUT /:id`; `PATCH /:id/block`, `/unblock`, `/users/:id/deactivate`, `/users/:id/reactivate`; `DELETE /:id`.
- `lib/razorpayCancel.service.js` processes `RazorpayCancelTask` rows with retries.

**B5. Money**

- `lib/fulfillment/fulfillment.service.js`: `topUpProblem`, `createSubscriptionIntent`, `fulfillPayment` (one idempotent transaction, with an `assignment` parameter). Result `kind` is FULFILLED, RECORDED, HANDLED or TRIAL.
- Tenant plans, billing and add-ons services and the Razorpay webhook controller are rewritten.
- Webhook dedup is through `WebhookEvent` (`RAZORPAY_PLATFORM`). Mandate state is written only by webhooks. Refunds read `amount_refunded` via `payments.fetch`.

**B6. Admin subscriptions, plans and add-ons (verified)**

- **Subscriptions** (`/sradmin/subscriptions`):
  - Routes: `GET /`, `GET /:tenantId`, `POST /:tenantId/assign-plan`, `/extend`, `/block`, `/unblock`, `/migrate-plan`, `PUT /:tenantId/grace`, `PUT /:tenantId/limits`, `POST /:tenantId/addons/grant`, `POST /:tenantId/addons/:tenantAddOnId/revoke`.
  - Assign has a PAID path (intent plus `fulfillPayment` with `source: "OFFLINE"`) and a FREE path (`activatePlanAccess` with `ADMIN_ASSIGNED`, no Payment row). It forgives grace debt.
  - Audits: `PLAN_ASSIGNED`, `SUBSCRIPTION_EXTENDED`, `SUBSCRIPTION_GRACE_UPDATED`, `SUBSCRIPTION_BLOCKED`, `SUBSCRIPTION_UNBLOCKED`, `SUBSCRIPTION_LIMITS_UPDATED`, `PLAN_CHANGE_APPLIED` (migrate).
  - List and detail exclude DELETED tenants [D27]. Filter param `subscription=` (NONE, TRIALING, ACTIVE, GRACE, BLOCKED, EXPIRED). Item shape `{ tenant, subscription, hasCustomLimits, updatedAt }`.
  - `assignPlanSchema` (`z.strictObject`): `planId`, `billingCycle` (default MONTHLY), `periodEnd`, `noExpiry`, `paymentReceived`, `payment { reference, amountPaise? }`, `graceDays`, `reason`.
- **Migrate plan:** preview is `dryRun: true`; confirm echoes `expectedAmountPaise` or returns 409 `PRICE_CHANGED`. Eligible only when stored status is ACTIVE, not in grace, and `planSource` is PURCHASE or ADMIN_ASSIGNED (else 409 `SUBSCRIPTION_NOT_MIGRATABLE`). It cancels the old mandate, keeps the paid period, and sends `statusUpdate` with a `note`.
- **Plans** (`/sradmin/plans`):
  - Routes: `GET /registry`, `PATCH /reorder`, `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `PATCH /:id/toggle-status`, `POST /:id/archive`, `DELETE /:id`.
  - Status model ACTIVE, INACTIVE (shown "Deprecated"), ARCHIVED.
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
  - `tenant.plans.service.js` adds `renewalOnly` to plan items.
  - `archiveCustomPlansForTenant(tenantId, { actorId }, db, now)` is wired into both delete branches.
- **Schema cleanup** (migration `20261127093418_b6_drop_pending_plan`, applied): dropped `pendingPlanId`, `pendingPlan`, `pendingBillingCycle`, the pending index, `pendingSubscriptions`, and six audit enum values (`SUBSCRIPTION_PAUSED`, `_REACTIVATED`, `_EXPIRED`, `_FREE_UNTIL_UPDATED`, `PLAN_CHANGE_SCHEDULED`, `PLAN_CHANGE_CANCELLED`). Kept `PLAN_CHANGE_APPLIED` and `SUBSCRIPTION_TRIAL_EXTENDED`.

**B7. Sessions and force logout (verified).** Summary in section 7.
**Tenant deletion fix (verified).** Summary in section 7b.
**B8. Crons and background gate (verified).** Summary in section 7c.
**B9. Tenant add-ons and enterprise leads (verified).** Summary in section 7d.

## 3. Changes versus the original plan

- No branch ceremony and no per-phase test scripts beyond one lean verify per drop. Full acceptance testing happens at B10 and F10. **Do not deploy anywhere with live data until the cutover checklist is done. No live testing until the frontend is also finished.**
- The old agent `-user` stack is kept, sharing one core with the new stack. Its URLs and shapes are frozen, with additive changes only.
- Prod keeps its migration history, and a backfill migration is written at cutover.
- Every trial is cardless. The card-trial endpoint was dropped.
- Pause and resume emails are sent only from the confirming webhook.
- Plan lifecycle was reworked (section 5). The bulk-block helper is dropped. `trialRequiresCard` is removed from the admin API [D33].
- Plan and add-on API money is integer paise everywhere.
- B7 was six drops. B8 was five. B9 was two (Drop 1 add-ons, Drop 2 leads). A "tenant deletion fix" drop was inserted before B8 because B8's purge jobs use the same pipeline.
- Force logout is one person at a time. There is no "log out everyone" option.
- **Verifies are paste-in terminal blocks, not new script files.** The existing `backend/scripts/verify-b8-drop*.js` files stay.
- The `expired-subscriptions` job is rewritten and wired in `server.js`.
- **B9 differences from the plan text:**
  - The plan said to replace an `isBaseSubscriptionOperational` copy. That function did not exist. The real copy was `hasBasePlan` plus `BASE_PLAN_STATES`, now replaced by `addOnPurchaseRefusal` over `evaluateAccess`.
  - The lead module moved from `express-validator` to Zod.
  - The lead "WITHDRAWN" state needed a schema migration (`withdrawn`).
  - Lead transitions are logged in the lead's own `history`. No audit enum value was added.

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
- [D13] The agent `/set-username` route and the old Google login route are removed (`googleLogin` handler and `loginAgentWithGoogle` kept, given `platform`).
- [D14] During a forced password change, only `/me` and the change-password routes are open.
- [D15] The legacy setup gate keeps its old behaviour.
- [D16] Agents never get BILLING_ALLOWED or SETUP routes (plain 403).
- [D17] Support tickets stay FULL_APP.
- [D18] The add-on router used BILLING_ALLOWED until B9. It is now per-route (see B9 Drop 1).
- [D19] **Closed as "keep":** `enterpriseLead.routes.js` keeps `requireOnboarding`. It is already the SETUP class. `requireSetupAccess` has a legacy exception that lets COMPLETED tenants through, which would let an active tenant file a lead.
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
- [D33] `trialRequiresCard` is removed from the admin plan API. The column stays until a later cleanup. This wins over design §3.2 and §7.3.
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

- M1: existing subscribers of a deprecated plan can renew (AutoPay and one-time), new subscribers cannot buy it, no cutoff date. Renewal only for ACTIVE or in-grace subscribers.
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
- Accepted as parked: `HIDDEN_LINK_ONLY` plans are listed to every tenant. `NO_INTENT` is reused for record-only cases. `CHARGE_AFTER_BLOCK` does not unblock. A recurring add-on renewal sets `quantity` to the latest payment's quantity. The unreachable card-trial branch is kept. Refund P7 raises the `payment_refunded` super-admin notification.

**B7 decisions**

- One live session per tenant owner and per agent. SuperAdmin keeps many.
- **A second login replaces only that same person's older session, never other users under the tenant.** Force logout is likewise per person. Block is the only action that ends everyone under a tenant.
- `sid` is carried in the access token and is mandatory in `authenticate` and the socket handshake.
- Platform comes from the optional `x-client-platform: mobile` header, else WEB.
- `join_user` is self, or an owner for an agent in their own tenant.
- `join_conversation`: owners may join any conversation in their tenant, agents only those with `assignedTo` = their id, SuperAdmin is denied.

**Deletion-fix decisions (not objected to)**

- Calling data is found only through `TenantWhatsApp.whatsappPhoneId`.
- Never delete by `"unknown"`, and never delete a phone id held by another tenant.
- The `TenantWhatsApp` row is deleted only if calling succeeded. Otherwise it is kept with token, pin and verify token nulled.
- `Enquiry` has no tenant link and is not erased.

**B8 decisions (all in force)**

- _Drop 1, expiry and reminders:_
  1. Aging skips BLOCKED and DELETED accounts. The first run after an unblock persists EXPIRED and starts the retention clock.
  2. A `planSource TRIAL` that never paid gets `trialRetentionDays`. Everything else gets `paidRetentionDays`. "Ever paid" means a Payment with status CAPTURED, PARTIALLY_REFUNDED or REFUNDED. Retention is counted from when the job persists EXPIRED. An existing `dataDeletionDate` is kept.
  3. Reminder dedupe keys embed the period date and are sent once per period, claim-then-send under `pg_advisory_xact_lock`, claim released if the send throws.
  4. The grace-started email goes once per period. With AutoPay ENABLED it waits 24 h after period end.
  5. Add-ons past `expiresAt` go EXPIRED via `setAddOnStatus(..., { strict:false })`. ENABLED-mandate add-ons get a 24 h buffer. Re-checked under `lockTenant` and `lockAddOn`.
  6. Both crons use `{ timezone: "UTC" }` with `running` guards.
  7. No audit row for expiry (no enum value).
  8. Removed from the old aging job: the stale PENDING payment sweep (now `reconcilePendingMoney`), the "account blocked" email on expiry, and the 7d/2d deletion warnings (now Drop 2).
- _Drop 2, deletion jobs:_
  1. Retention purge runs through `deleteTenantService` with `SYSTEM_ACTOR`, only for EXPIRED tenants with `dataDeletionDate <= now` on ACTIVE accounts. BLOCKED is skipped.
  2. `trialDeleted` email goes to never-paid tenants. `systemDeletionConfirmation` goes to paid ones.
  3. `unblockAccount` pushes an EXPIRED tenant's `dataDeletionDate` to `max(existing, now + postUnblockRetentionDays)`, only where it is non-null and earlier (L40).
  4. 7-day and 2-day deletion warnings use `deliverReminder`. The 7-day warning is skipped when `dataDeletionDate - planPeriodEnd <= 8 days`. The 2-day warning is always sent.
  5. PENDING purge: ACTIVE accounts, onboarding PENDING, `pendingExpiresAt` non-null and past, no payment or invoice. The audit uses `tenantId: null` with the id in `metadata`.
  6. Stale-signup scope: `createdVia SELF`, onboarding ONBOARDING, subscription NONE or missing, no payment or invoice. Admin-created tenants are never auto-purged.
  7. The stale clock is `staleOnboardingDays` (7) after the latest of `createdAt`, `updatedAt`, `lastLoginAt` and the newest session `lastUsedAt`. The day-5 warning is keyed `STALE_SIGNUP_WARN:<last-activity date>`. A stale signup is purged only after its warning was sent.
  8. The subscription and account are re-read right before delete. The deletion email goes right after delete even if erase steps are pending.
  9. Erase retry: soft-deleted tenants with `contentErasedAt` null get `eraseTenantWorkspaceData` re-run and stamped. Tenants deleted less than 10 minutes ago are left alone.
- _Drop 3A:_
  1. Webhook events are kept 90 days for `RAZORPAY` and 7 days for other providers. A row is deleted only if both `createdAt` and `processedAt` are older than the cutoff.
  2. Cleanup runs in batches of 1000, up to 200 batches per group.
  3. Cancel retry runs up to 5 passes of 50 tasks. `GAVE_UP` tasks are left alone.
- _Drop 3B:_
  1. STORE_ONLY applies only to EXPIRED subscriptions. A subscription BLOCKED past its paid date, BLOCKED or DELETED accounts, NONE, and unfinished signups are DROPPED. To store blocked subscriptions too, change the one condition in W4.
  2. Store-only saves the contact, media, conversation and message and nothing else (no notifications, sockets, push, flows, Zoho, Woo handlers, orders or call-permission replies). Messenger and Instagram store-only handle new inbound messages only.
  3. A retry never saves the same message twice (`already_saved` by `wamid`). A notification failure no longer fails the job.
  4. Dedupe keys are released only when the job throws. `markClaimDone` runs once the message is saved.
  5. Call events are processed only for FULL tenants. Template approval status is always saved. Socket and email only for FULL.
  6. A message from a blocked contact is dropped quietly.
  7. Woo signed endpoints return one 401 `"Invalid webhook request"`. A signed request from a non-operational tenant returns 200 `{ accepted:false, reason:"not_available" }`. A missing tenantId or raw body stays 400.
  8. Outbound send gate `assertTenantCanSend` is on `sendMessageService`, `sendMediaMessageService` (unlinks the uploaded file on refusal) and `sendTemplateMessageService`. Only `canUseApp` tenants may send. It throws an Error with `code` and `statusCode 403`.
- _Drop 4:_
  1. The email worker gets no gate, so block, expiry and deletion notices still reach blocked and deleted tenants.
  2. Broadcasts: a non-FULL tenant's recipient is closed FAILED (`errorMessage: "Account not available"`), then `checkCampaignCompletion` closes the campaign.
  3. Call media: downloads run for FULL and STORE_ONLY. Blocked, deleted and no-plan tenants are skipped. Sockets only for FULL.
  4. FULL-only gates: Zoho sync worker, Zoho watch renewal, Zoho stale tasks, Shopify reorder and win-back scans, Woo low-stock and daily-summary alerts, and `routeJob` (when `job.data.tenantId` exists).
  5. One shared helper, `lib/access/tenantMode.js`, returns `"FULL"`, `"STORE_ONLY"` or `false`.
  6. The `server.js` interval loops need no edit.
  7. Audit cleanup deletes non-billing rows older than `nonBillingAuditRetentionMonths` (fallback 12). Billing rows and `SYSTEM_CLEANUP` rows are kept forever. It uses the SYSTEM actor.
  8. Reconcile runs every 15 minutes (it never ran before).

**B9 Drop 1 decisions (add-ons, tenant side)**

- **Purchase gate, all add-ons including top-ups:** allowed only when the account is operational (`canUseApp` or `canUseBilling`) and the effective subscription state is exactly ACTIVE.
  - BLOCKED subscription: 403 `SUBSCRIPTION_BLOCKED`.
  - TRIALING, GRACE, EXPIRED, NONE: 400 `BASE_PLAN_REQUIRED`, with distinct messages.
  - Blocked or deleted account: the `evaluateAccess` code (`ACCOUNT_BLOCKED`; deleted gives 403 `INVALID_CREDENTIALS`).
  - To allow trialing, add one `case SUBSCRIPTION.TRIALING: return null;` line in `addOnPurchaseRefusal`.
- **Route classes on `/tenant/billing/addons`:**
  - BILLING_ALLOWED (`requireTenantBilling`): `GET /available`, `GET /mine`, `POST /verify`, `POST /:id/cancel-autopay`, `POST /:id/pause`.
  - FULL_APP (`requireTenant`): `POST /purchase`, `POST /:id/resume`.
- Pause and resume are refused on a non-ACTIVE add-on (409 `ADDON_NOT_ACTIVE`) and while `cancelRequestedAt` is set (409 `AUTOPAY_CANCELLING`).
- `/available` items include `unavailableMessage` and `requiresBasePlan: true`. `/mine` shows `effectiveStatus` EXPIRED once `expiresAt` passes, even if the stored status is still ACTIVE.
- **Verify flow:** signature (no DB write on a bad signature) → own intent → `fetchRazorpayPayment` (502 `PAYMENT_PROVIDER_ERROR`) → order-id match (`PAYMENT_ORDER_MISMATCH`) → `assertPaymentCaptured` (pending returns `pendingResult()`) → `fulfillPayment` with `readRazorpayAmount` → `summarizeFulfillment`. Returns `success, pending, kind, activated, alreadyHandled, paymentId, invoiceNumber, flag`. The old `blocked` field is removed.
- Gateway errors in add-ons return generic messages (`ORDER_CREATE_FAILED`, `SUBSCRIPTION_CREATE_FAILED`, `GATEWAY_ERROR`).

**B9 Drop 2 decisions (enterprise leads; stated by the assistant, not objected to)**

- Lead keeps its lowercase vocabulary: `pending → contacted → negotiating → converted`, plus `rejected` and `withdrawn`.
- Admin moves forward one step at a time, or to `rejected` from any open state. `converted` only via activation. `converted`, `rejected` and `withdrawn` are final.
- One open lead per tenant (a second submit returns 409 `LEAD_ALREADY_OPEN`).
- Withdraw replaces delete. The tenant's "choose a different plan" (`POST /reset`) sets the open lead to `withdrawn`. Admin `DELETE /:id` is removed. History records every transition.
- Activation goes through `assignPlanService`, with a body equal to the admin assign-plan body. The lead becomes `converted` only after assign succeeds, and only from `contacted` or `negotiating`.
- No whole-tenant leaks anywhere in lead responses.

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
- The tenant gets an email when their subscription is blocked and when it is unblocked.

## 5. Plan-lifecycle requirements (user's own words, binding)

1. Never modify the price or entitlements of a plan that existing subscribers depend on. Create a new plan whenever price, features or limits change.
2. Retire the old plan from new subscriptions without disturbing existing subscribers. Deprecation never blocks, cancels or migrates anyone.
3. Admins individually decide per subscriber: stay on the old plan or migrate. Migration shows the new price and billing details and requires confirmation. No automatic migration.
4. The old plan keeps its Razorpay plan IDs. New versions get their own.
5. Archive only when no TRIALING or ACTIVE subscriptions remain.
6. `archiveCustomPlansForTenant` runs atomically in the B4 delete transaction and in the data-deletion path (through `deleteTenantService`, which the B8 jobs call). The SYSTEM-actor path is not yet exercised with a CUSTOM-plan fixture (B10).
7. No bulk-block.
8. Keep safeguards: Razorpay price and checkout protections, no-expiry handling, real-delete restrictions, tenant validation, minimum ₹1 non-zero price, strict list-query validation, no `trialRequiresCard` in output or audited fields.
9. Deprecation, migration and archival are separate operations.
10. Minimal change: reuse `INACTIVE` as "Deprecated". The simplest maintainable solution, never at the cost of billing safety.
11. Existing subscribers on deprecated plans keep working normally (AutoPay and one-time renewals) while ACTIVE or in grace. Price and entitlements stay locked while subscriptions depend on the plan, including BLOCKED subscribers whose paid period has not ended.

## 6. Key technical facts

- **Razorpay:**
  - Verify signatures: order = `HMAC_SHA256(order_id|payment_id)`. Subscription = `HMAC_SHA256(payment_id|subscription_id)`.
  - Webhooks need `req.rawBody`. `app.js` captures it when the URL contains "webhook" or "auth-events".
  - A cycle-end cancel is refused for a mandate that never became active. Only an active mandate can be paused.
  - A Razorpay plan is immutable, and a mandate cannot move to a different plan. Razorpay cannot charge below ₹1.
  - `refund.created` and `refund.processed` both fire per refund with separate event ids. `payments.fetch` returns the authoritative `amount_refunded`.
- `autopayStatus` is written only by webhooks (`via: "WEBHOOK"`). `via: "SYSTEM"` may only set PENDING or NOT_APPLICABLE. `setPlanAutopay` and `setAddOnAutopay` are `(tx, id, to, { via, strict, extra })`.
- `applyPaymentStatus` is the only legal writer of `Payment.status`. A bad signature must never mark a CREATED payment FAILED.
- `SubscriptionIntent` has no `razorpayOrderId`. The link is `Payment.intentId` plus `Payment.razorpayOrderId`.
- `PaymentFlag` values: `CHARGE_AFTER_BLOCK`, `NO_INTENT`, `PLAN_ARCHIVED`, `AMOUNT_MISMATCH`.
- Model names: `PlanAddOn`, `TenantAddOn` (table `tenant_add_ons`), `SubscriptionPlan`, `TenantCreditPool`.
- `HttpError(statusCode, message, details)`: the third argument is `details`, returned as `errors`, not a code. `AuthError` is not an `HttpError`. Controllers map both via `statusCode`. Plans, add-ons and leads services use a local `refuse(status, code, message, details)` that sets `err.code`.
- Purchase-gate errors (`assertPlanPurchasable`, `createSubscriptionIntent`, and now the add-on gate) put the code under `errors`, not `code`. Left as is (B10 and F-phase decision).
- `createAuditLog` swallows errors, so a rejected audit row does not fail the action.
- **Audit actor type:** real admin controllers pass `type: "SUPER_ADMIN"` (a valid `SenderType`). The JWT type `"SUPERADMIN"` is never an audit value.
- `SuperAdmin` has no role column. "SuperAdmin-only" means any authenticated SuperAdmin via `requireSRAdmin`. **`req.srAdmin` is confirmed set** by `requireSRAdmin.js` or `authenticate.js` (B9 verify), so the B6 subscriptions controller's `actorOf` works.
- `billingPeriod.js` holds the single definition of `extractAddOnUnits` (line 186). It is used by `fulfillment.service.js`, `sradmin.subscriptions.service.js` and `tenant.addons.service.js`.
- Sessions: `ioredis` with `maxRetriesPerRequest: null` queues commands forever while Redis is down, so the session cache guards on `redisConnection.status === "ready"` and a 150 ms timeout. Prisma's default for an optional relation with no `onDelete` is `SET NULL`.
- Actor columns are plain strings with no FK (`Tenant.blockedBy`, `deletedBy`, `SubscriptionPlan.archivedBy`, `TenantSubscription.subscriptionBlockedBy`), so `SYSTEM_ACTOR.id` is safe through the delete pipeline.
- `getTenantMode(tenantId, { fresh, now })` uses a 5 s cache and does not swallow DB errors.
- **Email config note (found in the B9 verify):** deleting `ADMIN_ALERT_EMAIL` and `SES_FROM_EMAIL` inside a script does not hold, because the config loads `.env` later. Lead notification emails therefore went to the real configured admin address (`info@sudoreply.com`), and the lead confirmation went to the verify's own test address. Future verifies must use `.invalid` addresses only.
- **Known accepted edge-case risks:**
  - A BLOCKED-in-period subscriber does not stop archiving.
  - No row lock on plans or add-ons, so a checkout during an edit hits `AMOUNT_MISMATCH` (recorded, flagged, never silently activated).
  - An old-mandate charge landing between migration or assign and the Razorpay cancel could extend the new plan at the old amount (B10).
  - Dev data only: subscriptions on the old 3× or 12× fallback prices, and add-on rows saved in rupees.
  - An agent opening an unassigned conversation no longer joins its live room.
  - A tenant withdraw landing just before an admin's lead-activation claim can still be followed by the assign (rare, accepted).
- Old seed files must not be run on the new schema.

## 7. B7 (closed): sessions and force logout

**Core (`backend/src/services/session.service.js`)**

- Exports: `SESSION_TTL_MS` (7 days), `REVOKE_REASON`, `SCOPE.owner/agent/admin/tenant`, `platformFrom`, `onSessionsRevoked`, `revokeSessions(db, scope, reason, { exceptSessionId, now })` → `{ count, sessionIds, purge }` (caller calls `purge()` after commit), `endSessions`, `issueSession`, `mintRefreshToken`, `mintAccessToken`, `resolveRefresh`, `rotateRefreshToken` (CAS), `checkSession`, `logoutSession`, `findDeadSessions`, `listLiveSessions`, `deleteDeadSessions({ retentionDays = 30, now })`.
- `issueSession` takes an advisory lock per person, revokes that person's live rows as REPLACED (skipped for SUPERADMIN), and returns `{ sessionId, accessToken, refreshToken, expiresAt, replacedCount }`.
- `checkSession` reads Redis first (live cache 30 s, tombstone 20 min), then the DB.
- `RefreshToken` (table `refresh_tokens`): `id` (session id), `token`, `tenantId?`, `userId?`, `superAdminId?` (exactly one set, no `onDelete`), `expiresAt`, `isRevoked`, `createdAt`, `platform`, `userAgent?`, `ipAddress?`, `lastUsedAt`, `revokedAt?`, `revokedReason?`.

**Drops**

- **Drop 1:** `session.service.js`.
- **Drop 2, owner stack:** `issueTokens(tenant, ctx)`, idempotent `logoutService`, `refreshTokenService` re-checks the tenant, `updateTenantPasswordService` revokes with `exceptSessionId`.
- **Drop 3, agent stack:**
  - Files: `user.auth.core.js`, `user.auth.service.js`, `user.auth.controller.js`, `tenant.users.service.js`, small edits to `user.service.js` and `user.controller.js`.
  - Agent login replaces only that agent's older session. Refresh keeps the session id and rotates with CAS.
  - Deactivate, `isActive=false` update and delete end that agent's session in the same transaction, then purge after commit.
  - Password change keeps the caller's session and ends the rest. Password reset ends all of that agent's sessions.
  - The legacy `-user` stack keeps its old shapes with a non-rotating refresh.
- **Drop 4, SuperAdmin stack:** many sessions allowed, logout idempotent, reset ends sessions with `PASSWORD_CHANGED`.
- **Drop 5, admin tenant operations:**
  - `GET /:id/sessions` lists live sessions (owner first, then newest `lastUsedAt`).
  - `POST /:id/force-logout` `{ agentId?, reason? }` ends one person. No `agentId` ends the owner only. It is idempotent.
  - Block ends every session (`ACCOUNT_BLOCKED`). Delete uses `ACCOUNT_DELETED`. Regenerating the temp password uses `PASSWORD_CHANGED` (409 `PASSWORD_ALREADY_SET` if permanent). Admin agent deactivate uses `USER_DEACTIVATED`.
- **Drop 6, sockets and enforcement:**
  - `authenticate.js`: `sid` is mandatory. No `sid` → 401 `INVALID_CREDENTIALS`. `checkSession` failure → 503 `SESSION_CHECK_FAILED`. Dead session → `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `USER_DEACTIVATED`, else `INVALID_CREDENTIALS`. Sets `req.actorId`, `req.actorType`, `req.actorEmail`, `req.sessionId`.
  - `lib/socket.js`: handshake session check (rejects with `e.data = { code }`), `session_ended` before `disconnectSockets`, a sweep every `SOCKET_SWEEP_MS` (default 60 s), ownership checks on all four join events.
  - Client `socket.js` in admin-web and tenant-web stop reconnecting on `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `USER_DEACTIVATED`, `SESSION_ENDED`. `SESSION_CHECK_FAILED` retries every 5 s up to 5 times.
  - Deleted: `modules/auth/refreshToken.service.js`, `utils/tokens.js`.

**Cutover:** tokens issued before deploy have no `sid` and are rejected, so every user logs in once.
**Contract:** cookie and body token names are unchanged (`tenant_refreshToken`, `user_refreshToken`, `admin_refreshToken`). Login shapes: tenant `{ tenant, accessToken, requiresUsername: false, requiresOnboarding, passwordChangeRequired }`; agent `{ user, accessToken, requiresUsername, passwordChangeRequired, access }`; SuperAdmin `{ srAdmin, accessToken }`; legacy `-user` `{ user, accessToken, refreshToken, passwordChangeRequired, requiresUsername: false }`.

## 7b. Tenant deletion fix (closed)

**Cause:** `runStep` swallowed errors, and the old erase statements used fields that don't exist (`WaCall.tenantId`, `shopifyProduct.shopifyConnection`, `Enquiry.tenantId`). Calling data, the Shopify connection and leads survived a delete, and `contentErasedAt` was stamped even after failures.

**`backend/src/utils/tenantDeletion.js` (whole file)**

- Calling data is found only through `TenantWhatsApp.whatsappPhoneId`. Rows are never deleted for `"unknown"` or for a phone id held by another tenant.
- The `TenantWhatsApp` row is deleted only if the calling step succeeded. Otherwise it is kept with token, pin and verify token nulled.
- Shopify steps use real relations: connection, back-in-stock subscriptions, images, variants, products.
- Leads erase only `EnterpriseLead` (`db.enterpriseLead.deleteMany({ where: { tenantId } })`, line 225). `Enquiry` is not touched. Payments and invoices are never deleted.
- Exports: `eraseTenantWorkspaceData(tenantId, { db })` → `{ failedSteps }`, `purgeTenantWorkspaceData` → `{ purged, failed }`, `deleteTenantsCompletely` → `{ deleted, failed }`, `removeTenantMediaDirectories`. A failed step keeps the tenant, and `contentErasedAt` is stamped only when nothing failed.

**Admin delete (`sradmin.tenant.write.service.js`)**

- Hard delete (PENDING tenant, no billing rows) fails with 500 `ERASE_FAILED` and `errors` listing the steps, and the tenant is kept.
- Soft delete returns `erasePending: true` and `failedSteps` when Phase 2 is unfinished.

**Accepted limits:** calls under an old phone id can't be linked. The real `deleteTenantService` failure path is covered only through the legacy exports.

## 7c. B8 (closed): crons and background gate

**Nightly UTC schedule (all with `running` guards)**

| Time         | Job                                           |
| ------------ | --------------------------------------------- |
| 00:05        | expiry aging (`expired-subscriptions.job.js`) |
| 01:40        | stale signup (`abandoned-accounts.job.js`)    |
| 02:00        | data deletion (`data-deletion.job.js`)        |
| 03:00        | webhook cleanup                               |
| 03:30        | audit cleanup                                 |
| 03:50        | session cleanup                               |
| 08:00        | expiry reminders                              |
| hourly :10   | PENDING purge                                 |
| every 5 min  | Razorpay cancel retry                         |
| every 15 min | reconcile                                     |

**Drop 1**

- `expired-subscriptions.job.js`: persists EXPIRED via `cascadeBaseExpired` under `lockTenant`, sets `dataDeletionDate`, kicks the cancel worker, sends the expired email, expires add-ons, stamps missing retention dates. Exports `checkExpiredSubscriptions({ now })` and `startExpiredSubscriptionsJob()`.
- `expiry-reminders.job.js`: paid reminders at 15, 7, 3 and 1 days, trial reminders at 3 and 1, grace reminders at 2 and 1. Exports `processExpiryReminders({ now })` and `startExpiryRemindersJob()`.
- `testReminders.js` and `triggerReminders.js` were told to be deleted.

**Drop 2**

- New `lib/cronHelpers.js`: `PAGE_SIZE`, `dayKey`, `formatDate`, `dayWindow`, `eachPage`, `claimReminder`, `releaseReminder`, `deliverReminder`.
- New `staleSignupWarning.js` and `systemDeletionConfirmation.js` email templates.
- `account.writer.js`: `unblockAccount` returns `{ before, unblockedBy, retentionExtendedTo }`.
- `data-deletion.job.js` exports `sendDeletionWarnings`, `purgeExpiredTenantsPastRetention`, `retryInterruptedErases`, `purgeSoftDeletedMedia`, `runDataDeletionJob`, `startDataDeletionJob`.
- `abandoned-accounts.job.js` exports `purgeExpiredPendingTenants`, `sweepStaleSignups`, `startCleanupWorker`.

**Drop 3A:** `webhook-cleanup.job.js` and `razorpay-cancel-retry.job.js`.

**Drop 3B**

- `lib/idempotency.js` (`isNewWebhookEvent`, `releaseWebhookEvent`).
- `message.service.js` (`assertTenantCanSend`, `safeCreateNotification`, `storeOnly`, `already_saved`).
- `webhook.worker.js` (store-only, `FAIL_TEST` removed, claim release on failure).
- Woo: `woocommerce.webhook.shared.js`, the auth and cart webhook controllers, two edits in the order webhook controller.

**Drop 4, Part 1**

- `lib/access/tenantMode.js` (`modeFromRows`, `clearTenantModeCache`, `getTenantMode`).
- `audit-cleanup.job.js` (exports `KEPT_FOREVER_ACTIONS`, `cleanupAuditLogs({ now })`, `startAuditCleanupJob`).
- `session-cleanup.job.js` (30-day retention via `deleteDeadSessions`).
- Gates in `zoho.task.service.js`, `order-webhook.worker.js` (`routeJob`) and `contact.queue.service.js`.
- `server.js` wiring for `startSessionCleanupJob()`.

**Drop 4, Part 2**

- Gates in `broadcast.worker.js`, `call-media.worker.js`, `zoho-sync.worker.js`, `shopify-reorder.job.js`, `shopify-win-back.job.js`, `zoho-watch-renewal.job.js`, `woocommerce.alert.service.js`.
- Both settings services call `invalidateAccessSettings()`.
- `reconcile.service.js` fixed: `reconciledCount` counts payments actually fulfilled, oldest-first cursor paging with a 14-day scan window (`olderThanWindow` is reported for manual review), unpaid for more than a day marked FAILED, stale PENDING intents expired. Returns `{ scanned, reconciledPayments, failedPayments, errors, olderThanWindow, expiredIntents }`.
- New `reconcile.job.js` (`runReconcile`, `startReconcileJob`), and `server.js` wiring for `startReconcileJob()`.

`server.js` start calls: `startCleanupWorker(); startExpiredSubscriptionsJob(); startExpiryRemindersJob(); startDataDeletionJob(); startRazorpayCancelRetryJob(); startAuditCleanupJob(); startSessionCleanupJob(); startReconcileJob(); startWebhookEventsCleanupJob(); startZohoStaleTaskJob(); startZohoWatchRenewalJob(); initQuickReplyIndexes();`

## 7d. B9 (closed): tenant add-ons and enterprise leads

### Drop 1: tenant add-ons (verified)

- **Files:** `backend/src/modules/tenant/addons/tenant.addons.{controller,routes,schema,service}.js`, plus new exports in `tenant.plans.service.js`: `describeError`, `abandonIntent(intentId, err)`, `fetchRazorpayPayment`, `assertPaymentCaptured`, `readRazorpayAmount`, `pendingResult`, `summarizeFulfillment`.
- **`tenant.addons.service.js` exports:** `addOnPurchaseRefusal(tenant, now)` → `null | { status, code, message }`, `listAvailableAddOnsService`, `listTenantAddOnsService`, `purchaseAddOnService`, `verifyAddOnPaymentService`, `cancelAddOnAutopayService`, `pauseAddOnAutopayService`, `resumeAddOnAutopayService`.
- **Schemas:** `purchaseAddOnSchema { addOnId, quantity 1..100 default 1, autoPay default false }`, `verifyAddOnPaymentSchema` (exactly one of order id or subscription id), `cancelAddOnAutopaySchema { reason? ≤500 }`.
- Rules are in section 4 (B9 Drop 1 decisions). The add-on verify now uses the same pending/captured/fulfill shape as the plans verify.
- **Add-on models:**
  - `PlanAddOn`: `id`, `name`, `key @unique`, `description?`, `type AddOnType (RECURRING | ONE_TIME_TOPUP)`, `billingCycle`, `price Int` (paise), `isActive`, `sortOrder`, `entitlementKey`, `entitlementValue Json`, `razorpayPlanId?`.
  - `TenantAddOn`: `status AddOnStatus`, `source AddOnSource`, `autopayStatus`, `quantity`, `startsAt`, `expiresAt?`, `cancelRequestedAt?`, `grantedBy?`, `revokedAt?`, `revokedBy?`, `razorpaySubscriptionId? @unique`.

### Drop 2: enterprise leads (verified, `ALL PASSED`)

- **Folder `backend/src/modules/enterprise-leads/` (5 files):** `enterpriseLead.schema.js` and `.service.js` (new), `.controller.js`, `.routes.js`, `.admin.routes.js` (whole-file replacements).
- **Routes.**
  - Tenant (mounted at `/sradmin/register/enterprise-lead` and `/tenant/register/enterprise-lead`): `GET /` (the tenant's latest lead or null), `POST /`, `POST /reset`. All run `authenticate, requireOnboarding`.
  - Admin (mounted `/sradmin/admin/enterprise-leads`, behind `authenticate, requireSRAdmin`): `GET /`, `GET /:id`, `PATCH /:id/status`, `PATCH /:id/notes`, `POST /:id/activate`. `DELETE /:id` is removed.
- **Schema file (Zod):**
  - Exports `COMPANY_SIZES`, `TIMELINES`, `CONTACT_METHODS`, `LEAD_STATUSES`, `submitLeadSchema`, `leadIdParamSchema`, `listLeadsQuerySchema` (strict, limit 1..100, params `status`, `company_size`, `timeline`, `search`), `updateStatusSchema` (`{ status, note? }`), `updateNotesSchema` (`{ internal_notes ≤5000 }`).
  - `submitLeadSchema` trims and lowercases the email, turns blank optionals into undefined, and takes `estimatedUsers` as an int 1..1,000,000.
- **Service exports:** `OPEN_STATUSES`, `ACTIVATABLE_STATUSES`, `nextStatuses`, `leadTransition(from, to)`, `submitLeadService`, `getMyLeadService`, `withdrawLeadService`, `listLeadsService`, `getLeadService`, `updateLeadStatusService`, `updateLeadNotesService`, `activateLeadService`.
- **Error codes:** `LEAD_NOT_FOUND`, `TENANT_NOT_FOUND`, `ONBOARDING_COMPLETE`, `ONBOARDING_STEP_REQUIRED`, `LEAD_ALREADY_OPEN`, `LEAD_BEING_ACTIVATED`, `ILLEGAL_LEAD_TRANSITION`, `LEAD_CHANGED`, `LEAD_ALREADY_CONVERTED`, `LEAD_NOT_ACTIVATABLE`, `LEAD_RECORD_NOT_UPDATED` (all 409 except not-found).
- **Rules.**
  - Submit runs under `lockTenant`. It needs onboarding ONBOARDING and `onboardingStep >= 5`, and refuses COMPLETED.
  - Submit no longer writes `onboardingStep: 6`. History starts with a System entry.
  - Emails go out after commit. The admin notification goes to `ADMIN_ALERT_EMAIL || SES_FROM_EMAIL` and is skipped if neither is set.
  - Withdraw uses compare-and-swap. It returns `{ withdrawn, lead, tenant }`, where `tenant` is `{ id, onboardingStatus, onboardingStep }`. It is a no-op when nothing is open, and refused during a live activation claim.
  - Admin status changes use compare-and-swap.
  - **Activation claim:** reuses `activatedAt` and `activatedByAdminId` as a claim with a 5-minute TTL (stale claims are ignored). The claim is released if assign throws. On success the lead is set `converted` with history "Enterprise account activated.". If that update fails, the response is 409 `LEAD_RECORD_NOT_UPDATED` ("Do not activate again"). The activation email is sent in the background. Returns `{ lead, assignment }`.
  - Serialization is field by field. The admin lead carries `allowed: { statuses, canActivate }` and a small tenant summary (`id, tenantName, firstName, lastName, email, createdAt, onboardingStatus, accountStatus, subscriptionStatus, currentPlan, planPeriodEnd`). `history` appears only in the detail view. The tenant's own view hides internal notes and history. List order is `status asc, createdAt desc, id asc`.
  - Controller: same `handle/ok/parse/actorOf` pattern as the subscriptions controller. `activateTenant` parses with `assignPlanSchema` from the subscriptions schema. Submit returns 201 `{ success, message, status: "pending", data }`. List returns `{ success, message, data: [...], pagination }`.
- **Verify coverage (passed):** exports, 15 transition cases, exact route lists and middleware order, `req.srAdmin`, schemas, and real throwaway rows. The rows covered submit, the one-open rule, two simultaneous submits (exactly one wins), withdraw with history kept, resubmit after reject, illegal transitions, activation refusals, a failed activation releasing its claim, live and stale claims, notes, 404s, list filters, tenant summary whitelist, and the step/onboarding refusals.
- **Not proven by the verify (carried to B10):**
  - A real `assignPlanService` success from a lead (needs a real plan and SuperAdmin; test paid and no-expiry).
  - Whether `assignPlanService` already emails the tenant, in which case the tenant would get both that email and the enterprise activation email.

## 8. Work carried into later phases

### B10 (next): backend acceptance pass

**What I need from the user before anything is written**

1. **§15, all 20 acceptance scenarios, as text.**
2. **§2.6 (add-ons), as text.** B9's "done when" refers to it, and it is not in the session.

**Approach:** paste-in terminal blocks only, using real throwaway rows (tenants, plans, payments, subscriptions). No Razorpay calls and no dev server. Payments and webhooks are simulated locally. The user won't run the dev server until the frontend is done, and live testing waits until then. Each verify uses `.invalid` email addresses only.

**Planned drops (all 20 scenarios are already assigned to phases)**

| Drop | Scenarios                | Area                                               |
| ---- | ------------------------ | -------------------------------------------------- |
| 1    | 1, 2, 10, 11, 14, 15, 20 | Signup, onboarding, admin tenants, deletion, crons |
| 2    | 3, 4, 5, 6, 7, 19        | Money: payments, webhooks, refunds, AutoPay        |
| 3    | 8, 9, 12, 13, 17, 18     | Admin subscriptions, plans, add-ons                |
| 4    | 16                       | Sessions, block and force logout, HTTP and sockets |

- Phase owners: B4 owns 10, 11, 14, 15. B5 owns 3, 4, 5, 6, 7, 19. B6 owns 8, 9, 12, 13, 17, 18. B7 owns 16. B8 owns 1, 2, 10 (still not purged), 20.
- The carried-forward checks below are folded into the drop they belong to.
- For each drop I ask only for the files needed to write that drop's verify (exact paths, checked against the tree, nothing already live). I don't ask for the next drop's files until the current one passes or the user says "go".

**Carried-forward B10 checks**

- **Billing and plans:**
  - An old-mandate charge landing after assign or migrate but before the Razorpay cancel.
  - Every renewal charge calls `fulfillPayment` with an already-ENABLED mandate (confirm `autopayStatus` is untouched).
  - Exercise every fulfillment and webhook Prisma lookup at runtime. Is `"payment_received"` an enum or a free string?
  - A deprecated-plan holder (ACTIVE or grace only) can renew by AutoPay and one-time. A new buyer cannot. A renewing holder with an expired promo offer still passes.
  - An AutoPay renewal on an INACTIVE plan no longer raises the false `PLAN_ARCHIVED` flag.
  - Purchase-gate error codes land under `errors` (plans and add-ons). Decide whether to fix.
  - Hard-delete of a PENDING tenant leaves no orphan CUSTOM plan.
  - Migrate-plan: preview vs confirm (`PRICE_CHANGED`), mandate cancel, paid period unchanged.
  - Add-on edit lock and deprecate. Plan archive and edit-lock scenarios 17 and 18.
  - Grace debt (§3.4): always 0 today. The user chooses between implementing the deduction in fulfillment or dropping §3.4.
- **Add-ons (B9 Drop 1):**
  - Real purchase, verify and cancel against real rows (never exercised).
  - `/mine` `effectiveStatus` flips to EXPIRED at `expiresAt`, but the expiry job gives ENABLED-mandate add-ons a 24 h buffer. Check what the entitlement resolver does inside that buffer.
  - Add-on expiry with real rows (verified only against an empty table).
  - Razorpay cancel kick after expiry, and cancel retry with a real `RazorpayCancelTask` (only smoke-tested).
- **Enterprise leads (B9 Drop 2):**
  - Real activation through `assignPlanService` with a real plan (paid and no-expiry).
  - The possible duplicate tenant email on activation.
  - Tenant withdraw and resubmit through the real HTTP routes.
- **Sessions and deletion:**
  - Scenario 16 under concurrent logins. Block and force logout killing HTTP and sockets.
  - Tenant deletion erasing calling, Shopify and leads data end to end.
  - SYSTEM-actor `archiveCustomPlansForTenant` in the purge path (needs a CUSTOM plan fixture) and audit rows from SYSTEM-actor deletes.
- **B8 Drop 1:** the reminders verify's `notDue` fixture received a trial-expiring email. Probably correct; check when the script is next touched.
- **B8 Drop 3B:**
  - Store-only end to end with a real expired tenant (message saved, no socket, no notification).
  - A real failing job (key released, retry saves the message).
  - Blocked-contact drop and the `already_saved` guard.
  - A status event that fails partway can lose a broadcast counter increment on retry.
  - Delivery receipts under store-only not proven.
  - Batched Meta webhook: only the first message or status of a batch is processed.
  - Woo order webhook signature check (needs `webhook.routes.js`).
  - A failed image or audio download loses the media.
- **B8 Drop 4:**
  - Not exercised with real rows: the broadcast gate, the `routeJob` gate, the Woo and Shopify scan gates, a real `fulfillPayment` through reconcile.
  - The `shopify-order` job at `order.webhook.controller.js:1630` carries no `tenantId`, so `routeJob` can't cover it.
  - The background gate ignores `mustChangePassword`.
  - A blocked tenant's broadcast campaign closes FAILED and still creates a completion notification.
  - No API edits `nonBillingAuditRetentionMonths` (stays 12).
  - Reconcile has never run in production, so confirm it with real payments.
  - The old `cleanupOldAuditLogsService` in `audit.service.js` is unused (safe to delete later).

### Frontend (F1–F10, after B10)

- All plan, add-on and revenue prices are paise (divide by 100).
- Admin web calls `/admin/...` with PATCH, but the backend mounts `/sradmin/...` with POST/PUT (fix in F1).
- tenant-web: about 14 files read the old vocabulary.
- Admin-created tenants land on "Verify email" (step 2). Add a forced change-password page and an agent locked screen.
- Tenant checkout needs a "processing, confirming with the bank" state that refetches on `pending: true`. Cancel, pause and resume return `pending: true` and are webhook-confirmed. The verify response has three outcomes: pending, held for review, activated. No card trial in the UI.
- **Add-ons (tenant side):**
  - Verify returns the same shape as plan verify (`pending`, `activated`, `alreadyHandled`, `flag`, `paymentId`, `invoiceNumber`). The old `blocked` field is gone.
  - `/available` items carry `unavailableReason` (code), `unavailableMessage` and `requiresBasePlan`.
  - Purchase is refused for trialing, grace, expired or no-plan tenants (`BASE_PLAN_REQUIRED`) and for a blocked subscription (`SUBSCRIPTION_BLOCKED`).
  - Pause and resume may return `ADDON_NOT_ACTIVE` or `AUTOPAY_CANCELLING`.
  - Purchase and resume need FULL_APP. Everything else on the add-on mount is BILLING_ALLOWED.
  - `/mine` items carry `effectiveStatus`.
- **Plans:** label "Deprecated" from `statusLabel` (registry returns `enums.statusLabels`). Archive UI is two steps (deprecate, then archive); archiving a non-deprecated plan returns 409 `PLAN_NOT_DEPRECATED`. Use the plan `locks` object.
- **Admin add-ons:** `locks` object, `activeSubscribers` (= `liveHolders`), `totalPurchases`, price in paise (minimum 100), `isActive` is the deprecate switch.
- Tenant plan items carry `renewalOnly` (true only for the tenant's own deprecated plan). Show a renewal-only label and hide it from new-purchase flows.
- Migrate UI: a `dryRun: true` preview, then a confirm that echoes `expectedAmountPaise`.
- Admin subscription list: item shape `{ tenant, subscription, hasCustomLimits, updatedAt }`, filter param `subscription=`.
- Tenant-side purchase-gate errors (plans and add-ons) return their code under `errors`, not `code`.
- **Enterprise leads (F8 and the admin leads page):**
  - States are `pending`, `contacted`, `negotiating`, `converted`, `rejected`, `withdrawn`.
  - The tenant submit no longer writes `onboardingStep 6`. The page reads `GET .../enterprise-lead` and shows pending when `status` is open.
  - `POST /reset` returns `{ success, message, data: { withdrawn, lead, tenant } }` (the old full `tenant` key is gone). "Choose a different plan" withdraws the open lead.
  - Submit validation errors come as `errors: [{ field, message }]`. A second submit returns 409 `LEAD_ALREADY_OPEN`.
  - Admin has no delete. Each lead carries `allowed.statuses` and `allowed.canActivate`. The tenant summary is small.
  - The Activate form takes the assign-plan body.
  - List `data` is an array with a sibling `pagination`. `history` only appears in the detail view.
- F4: Sessions tab and per-row Force logout (`GET /sradmin/tenants/:id/sessions`, `POST /sradmin/tenants/:id/force-logout`).
- F7: an axios interceptor for `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `ACCOUNT_NOT_OPERATIONAL`, `PASSWORD_CHANGE_REQUIRED`. It must also handle 503 `SESSION_CHECK_FAILED` (transient, do not log out) and `USER_DEACTIVATED`, plus the tenant-web in-app "you were signed out" screen (tenant-web `socket.js` only stops the socket).
- The admin delete response may include `erasePending: true` and `failedSteps`; show it. Hard delete can fail with 500 `ERASE_FAILED` and `errors` listing step names.
- Send-gate refusals from `assertTenantCanSend` throw an Error with `code` (default `ACCOUNT_NOT_OPERATIONAL`) and `statusCode: 403`. Check how HTTP controllers map plain Errors when the frontend reaches messaging.
- The admin settings UI has no field for `nonBillingAuditRetentionMonths`.
- **Outline (unchanged):** admin web F1 foundation, F2 tenants list, F3 tenant actions, F4 detail drawer, F5 subscription modals, F6 plans page. Tenant web F7 vocabulary and guards, F8 onboarding and plan selection, F9 billing page, F10 frontend acceptance pass (scenarios 1–20 and a regression pass).

## 9. Cutover checklist (not for now)

- Write the prod backfill migration. Do not run the dev-generated migration on prod.
  - Include the B6 drops (3 columns, 1 index, 6 enum values), preceded by an audit-row check for the dropped actions.
  - **Also add `withdrawn` to `EnterpriseLeadStatus`** (B9 Drop 2).
- Back-fill NULL `username` on legacy tenants and agents.
- Handle live `rzp_live_` mandates. Rotate the default passwords.
- Confirm prod runs `NODE_ENV=production` (the OTP `0000` bypass depends on it).
- Old `-user` reset links issued before deploy stop working.
- Drop the orphaned `passwordReset` table.
- Docker, port and nginx hardening. Deploy order: build backend, then `migrate deploy`.
- Set `RAZORPAY_WEBHOOK_SECRET` and optionally `ADMIN_ALERT_EMAIL` (lead notifications go to `ADMIN_ALERT_EMAIL || SES_FROM_EMAIL`).
- After B7 Drop 6, all pre-deploy tokens (no `sid`) are rejected, so every user logs in once.
- Reconcile starts running on first boot after deploy (it never ran before). Watch its first runs against real payments.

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
- A deprecated-plan renewal cutoff date (M1: none). A GST-inclusive total in the migrate preview.
- Letting lapsed, trialing or blocked tenants renew a deprecated plan (confirmed not allowed).
- Allowing add-on purchase while TRIALING (one `case` line in `addOnPurchaseRefusal`; currently refused).
- A tenant in-app notice (`createNotification`) alongside block/unblock emails (offered, not requested).
- The `HttpError` code-as-details mis-shaping in the tenant purchase gates (plans and add-ons).
- SuperAdmin joining tenant conversations over sockets (denied by default).
- Console mojibake `??` remains in other files' logs. Only `lib/socket.js` was cleaned.
- The legacy `-user` logout still depends on the refresh token being sent. The `-user` stack is slated for removal once the mobile app is updated.
- Matching `Enquiry` rows to a tenant by email on delete (not done unless asked).
- Calls under an old phone id or `"unknown"` remain after tenant delete (accepted).
- Refactor the Drop 1 job files to use `lib/cronHelpers.js` (not requested).
- Stale doc comments at `tenantDeletion.js:245` and `:278` left alone.
- Delete the unused `cleanupOldAuditLogsService`. Add an API to edit `nonBillingAuditRetentionMonths`.
- The reports service's first-line path comment says `superadmin/` but the file lives in `reports/`. Left as is.
- `onboardingStepSchema` allows `step` up to 7 while the service enforces 4..5. Left as is.
- Batched Meta webhook, Woo order webhook signature check, failed-media-download retry (from B8 3B).

## 11. Open items (non-blocking)

- Tenant-web two-browser socket check (log in as the same user in two browsers; the first should log "Session ended: SESSION_REPLACED" and stop retrying).
- The `join_conversation` allow-path has not been checked by hand. `call.socket.js` tenant-ownership checks are unverified.
- Does the agent reset screen use a link token or a typed code? (`password.service.js` was deleted on the assumption of a link token.)
- The B8 boot-log check (`[SessionCleanup] scheduled`, `[Reconcile] scheduled`, no import error) is deferred. The user won't start the dev server until the frontend is finished, so do not raise it.
- Dev DB runbook: stop the dev server, then `cd .\backend; npx prisma migrate dev; npx prisma generate`.
- Three stray emails from the B9 verify (one lead confirmation to `a@acme.com`, three admin notifications to `info@sudoreply.com`) can be ignored or deleted.

## 12. Working rules

- Ask for files by exact path. Never assume. Do not re-request files already pasted in the live session. Do not rewrite whole files from summaries; ask for the real file. List exactly what is outstanding.
- Read the real file before trusting notes. The B9 notes named a function that didn't exist.
- Split work into drops and request files per drop only. Each drop touches whole files so a file is edited once. Do not ask for the next drop's files until the current drop's verify has passed or the user says go.
- Deliver module by module. Do not generate code until the user says "go" or "proceed".
- The first line of every new or modified file is the exact relative path comment. Never alter existing ones.
- Files whose pasted text has corrupted emoji (`?` or `�`) get find/replace edits, not whole-file replacement. Small clean files may be replaced whole.
- Zod for validation (not Joi). ESM only.
- Windows PowerShell: no `Out-File`. Use `Get-ChildItem -Recurse | Select-String` (never `Select-String -Recurse`; it is case-insensitive by default, so use `-CaseSensitive` when it matters).
- **Verifies are paste-in terminal blocks** (`@'...'@ | node --input-type=module`, run from `backend/`), not new script files. They must exercise real Prisma fields and create their own throwaway rows (the dev DB has no tenant and no SuperAdmin). Use `.invalid` email addresses only. Stop the dev server before `prisma generate` and before running a verify that loads workers.
- Email templates use blue `#2563EB` and no emojis.
- Give find-and-replace blocks against the user's actual pasted text, state what is done and what remains, and keep checklists short. Explain problems in plain words, not just by code name.
- Keep verifies lean, offer to move on, but be honest about gaps and log them for B10.
- Minimal-change preference: avoid unnecessary endpoints, abstractions, columns, enum renames and audit enum values.
- When a verify fails, check first whether the file on disk is the one that was delivered. The B9 Drop 2 failure was a stale file, not a code bug.
