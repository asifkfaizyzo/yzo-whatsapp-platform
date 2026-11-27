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

# Progress Log

Last updated: end of B3. Next up: B4a.

## 1. Phase status

| Phase | Name | Status |
|---|---|---|
| B1 | Schema baseline | Done. `prisma validate` passes. Migration generated on the dev DB, not for prod. |
| B2 | State core library (`backend/src/lib/access/`) | Done |
| B3 | Auth and access enforcement, vocabulary sweep | Closed. B3a, B3b and B3c are applied and verified by grep. |
| B4 | Admin Tenants API | Next. Split into B4a to B4d (see section 4). |
| B5 | Money: webhook, fulfillment, trial and purchase | Not started |
| B6 | Admin subscriptions and plans API | Not started |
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
- `PlatformSettings` gained the pending, stale-signup, temp-password and audit-retention values.
- Removed: `TenantAuth`, `TenantDataDeletion`, `freeUntilDate`, `gracePeriodEnd`.

**B2. State core (`backend/src/lib/access/`)**
- Constants and error codes.
- `evaluateAccess`: a pure, date-driven function. The first matching row of the §4 table wins.
- `transitions.js` with a table per axis.
- One writer per axis. Writers refuse to run outside a transaction.
- `cascade.js` holds the cross-axis allow-list.
- `mandateCancel.queue.js` writes `RazorpayCancelTask` rows.
- Also: `settings.js`, `canonicalEmail.js`, `access.audit.js`.
- `isUsernameAvailable` is unique across Tenant and User and excludes SuperAdmin.

**B3. Enforcement**
- Tenant auth:
  - signup creates PENDING.
  - credentials move the tenant to ONBOARDING.
  - wizard step jumps are rejected with `ILLEGAL_TRANSITION`.
  - the password is verified before any account state is revealed.
  - `lastLoginAt` is written on every login.
- Agent auth:
  - both stacks (`user.auth.*` and the old `-user` URLs) share `user.auth.core.js`.
  - the parent-tenant check on refresh (the live hole) is closed.
- Guards:
  - `access.guard.js` is the single guard factory.
  - Route classes are PUBLIC, AUTH_ONLY, SETUP, BILLING_ALLOWED and FULL_APP.
  - `subscriptionAccess.js` is deleted.
- Sweep done in: entitlements, reports, revenue, tenant profile, webhook worker WK1 (the blocked-tenant hole), billing read path, `billingPeriod.js`.
- Deleted: `password.service.js`, `auth.utils.js`, the agent `/set-username` route, the old-stack Google login route.

## 3. Changes versus the plan above

- **No branch ceremony and no per-phase test scripts.** Testing happens once, after B10 and F10. Do not deploy anywhere with live data until B8 and the cutover checklist.
- **B2's test script was dropped** for the same reason.
- **The old agent `-user` stack is kept**, not deleted. It now shares one core with the new stack. URLs, methods, bodies and response shapes are frozen and changes are additive only (`code`, `access`, `passwordChangeRequired`). Logic behind the old routes did change.
- **B3c absorbed work** that the plan had elsewhere:
  - billing overview and list read path
  - revenue and reports services
  - entitlement context
  - the fail-closed `operationalGate` on every `check*` function
- **The plan's "new baseline migration" was replaced by Option B.** Prod keeps its history, and a backfill migration is written at cutover.
- **B4 is split into four steps**, because each step must boot on its own.
- **Revenue figures are integer paise** in every admin response.

## 4. B4 plan (Admin Tenants API)

| Step | Scope |
|---|---|
| B4a | Read API: `GET /` (server filters, effective-state-aware including GRACE and "expiring in N days", pagination, plan by ID, nested per-axis shape), `GET /stats`, `GET /:id`. |
| B4b | Admin create. Temp-password reveal and regenerate (SuperAdmin only, audited). Welcome email plus a new temp-password email. Strict `decrypt` in `lib/crypto.js`. `tempPasswordExpiresAt` check in the tenant and agent login paths. Forced-change handling. Signup resume limited to `createdVia SELF`. Agent create, update and activate/deactivate in `tenant.users.*`. |
| B4c | Block and unblock. A retry-capable Razorpay cancel service over `RazorpayCancelTask`. Admin agent activate/deactivate. |
| B4d | Two-phase delete pipeline. Strict Edit. Removal of approve, deactivate/reactivate tenant and free-text status writes. Final controller, routes and schema. Keep old `tenantDeletion.js` exports alive until B8. |

**Findings from the intake review (old code not to be carried forward):**
- Old admin audit calls probably never wrote. They use `module: "TENANT_MANAGEMENT"` and `actorType: "SUPERADMIN"`, which match no enum, and `createAuditLog` swallows the error. B4 uses `auditEvent` with real enum values.
- `tenantDeletion.js` is broken today. Both exports use `tx.tenantDataDeletion`, which was removed in B1.
- `tenant.users.service.js`:
  - It logs plaintext agent passwords.
  - Creation returns tokens.
  - There is no username and no `deletedAt` filter.
  - The seat check is not atomic.
  - Errors carry no `code`.
- `crypto.decrypt` returns the ciphertext on failure. Reveal needs a strict variant that throws.
- Old `registerTenantService` creates tenants PENDING at step 6 and email-verified, with no username.
- The old delete is one 15-second transaction that will time out on large tenants.
- `User.email` is NOT nullable, so agent tombstones must write a unique placeholder email, not null.
- `SuperAdmin` has no role column. "SuperAdmin-only" therefore means any authenticated SuperAdmin, enforced by `requireSRAdmin`.
- No `USER_CREATED`, `USER_UPDATED` or `USER_DELETED` audit actions exist. Add them in B4b with the temp-password email template.
- Existing email templates: `tenantWelcome`, `accountBlocked`, `systemDeletionConfirmation`. No temp-password or unblock template exists.
- `cancelRazorpaySubscriptionBestEffort` lives in `lib/billingPeriod.js:503` and is imported by the billing service.
- `disconnectRazorpayOAuth` reads and writes `razorpay*` fields through `prisma.tenant`, but the schema notes put them on `TenantSubscription`. To be verified in B4d and fixed if it is a real bug.

## 5. Decisions log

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
- [D12] Username is frozen from the start for admin-created tenants. A username equal to the current one is accepted as a no-op.
- [D13] The agent `/set-username` route and the old Google login route are removed.
- [D14] During a forced password change, only `/me` and the change-password routes are open.
- [D15] The legacy setup gate keeps its old behaviour.
- [D16] Agents never get BILLING_ALLOWED or SETUP routes. They get a plain 403 "available to the account owner only".
- [D17] Support tickets stay FULL_APP. An EXPIRED owner cannot open a ticket until they renew.
- [D18] The whole add-on router uses BILLING_ALLOWED until B9.
- [D19] `enterpriseLead.routes.js` keeps `requireOnboarding` until B9.
- [D20] The unused `requireUser` import in `message.routes.js` is left alone.
- [D21] Delete is two-phase.
  - Phase 1: one short transaction for state, tombstones, agents, sessions, CUSTOM plan archive and the trial registry.
  - Phase 2: idempotent content erase.
  - A nullable `Tenant.contentErasedAt` lets B8 finish an interrupted erase.
- [D22] The owner types the agent temp password. It is valid for `tempPasswordValidityDays` and no copy is stored. An expired one is fixed through "Forgot password".
- [D23] Admin Edit is strict. `username`, `email`, `status`, `isActive`, `onboardingStep` and `planId` return 422.
- [D24] Reactivating an agent on a tenant with no operational plan is refused ("assign a plan first").
- [D25] Delete wipes every integration row and the merchant Razorpay secrets. No calls to Meta or Shopify.
- [D26] Tenant-side agent update:
  - username is frozen.
  - an email change keeps the global uniqueness check.
  - `isActive` changes go through the same activate/deactivate logic as the dedicated routes.

**Other agreed behaviour**
- PENDING limit is 24 hours.
- Temp password is valid 7 days with regenerate.
- Unblocking a subscription gives ACTIVE inside the paid period, otherwise EXPIRED.
- WhatsApp connect (`exchange-token`) stays FULL_APP.
- The entitlement `access` verdict is computed for the tenant, not the logged-in person.
- Guard failures for a missing or deleted actor return a generic 401 `INVALID_CREDENTIALS`.
- Mobile receives `PASSWORD_CHANGE_REQUIRED` for tenant-created agents with temp passwords.
- Profile edits and logo upload stay FULL_APP.
- `DELETE /tenant/user/push-token` uses the password-change class so logout still works.

## 6. Work carried into later phases

**B4**
- The admin email-change branch inside `updateTenantByIdService` (profile service) stays until admin Edit is rewritten.
- `tenantDeletion.js` old exports stay alive until B8.

**B5**
- Intent-first purchase flow.
- One fulfillment service.
- Webhook rewrite with `RAZORPAY_PLATFORM` dedupe.
- Trial service.
- Billing service:
  - Rewrite cancel, pause, resume and reactivate. They still use old statuses and will fail until then.
  - Return shaped payment and invoice rows.
  - Invoice GET must not create invoices.
  - PDFs are served from the stored snapshot.
- Remove the `schedule-change` routes.
- Remove the old-field writes in `tenant.plans.service.js` (`gracePeriodEnd`, `freeUntilDate`).
- Verify the six Razorpay claims first.
- Seed `seed.plans.js` only after it is converted to paise (B6).

**B6**
- Assign, extend, grace, subscription block/unblock, limits, add-on grant/revoke.
- Plans: ARCHIVED, archive guard, price lock, `trialRequiresCard`, PL6, PL7.
- Fix the lowercase `expired` filters in `sradmin.plans.service.js` (lines 19 and 388).
- Reshape `sradmin.subscriptions.service.js`.
- Remove the pause, expire, reactivate and free-until audit enum values.
- Decide the fate of `pendingPlanId` and `pendingBillingCycle`.

**B7**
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

**B8**
- All jobs listed in the plan, plus the gate on workers and intervals.
- Rewrite the old-field readers: `expired-subscriptions.job`, `expiry-reminders.job`, `abandoned-accounts.job`, `data-deletion.job`.
- Webhook worker WK2 to WK7.
- The settings update service must call `invalidateAccessSettings()`.
- The PENDING purge audit entry passes `tenantId: null` and puts the ID in `metadata`.
- Remove the `FAIL_TEST` leftover.
- Finish interrupted erases via `contentErasedAt`.

**B9**
- Add-on status model and purchase gate.
- Old lowercase readers in `tenant.addons.service.js` and `sradmin.addons.service.js`.
- `enterpriseLead.controller.js` is still a live writer of the old vocabulary. Rewrite it through the B6 assign-plan service.

**Frontend**
- The F1 to F10 outline above stands, with these additions:
  - Revenue page: figures are paise, so divide by 100.
  - Admin web calls `/admin/subscriptions/...` with PATCH, but the backend mounts `/sradmin/subscriptions` with POST/PUT.
  - tenant-web: about 14 files read the old vocabulary.
  - Admin-created tenants must land on "Verify email" (step 2).
  - Add a forced change-password page and an agent locked screen.

## 7. Cutover checklist (not for now)

- Write the prod backfill migration. Do not run the dev-generated migration on prod.
- Back-fill NULL `username` on legacy tenants and agents.
- Handle live `rzp_live_` mandates.
- Rotate the default passwords.
- Confirm the prod container runs `NODE_ENV=production`, because the OTP `0000` bypass depends on it.
- Old `-user` reset links issued before deploy stop working.
- Drop the orphaned `passwordReset` table.
- Docker, port and nginx hardening.
- Deploy order: build backend, then `migrate deploy`.

## 8. Parked

- Merchant-webhook dedupe (WE5).
- A central "send to Meta" function.
- Cloudflare.
- Accountant items: invoice numbering, GST type, inclusive vs exclusive, invoice and billing-audit retention.
- Moving merchant-gateway fields off `TenantSubscription`.
- Upgrade/downgrade UI and the over-limit-agents guard.

## 9. Open items (non-blocking)

- Does the agent reset screen use a link token or a typed code? `password.service.js` was deleted on the assumption of a link token.
- If a cron crashes the dev server (`abandoned-accounts`, `data-deletion`, `expired-subscriptions`, `expiry-reminders`), disable that import until B8.
- The reports service's first-line path comment says `superadmin/`, but the file lives in `reports/`. Left as is.
- Dev DB runbook: stop the dev server, then `cd .\backend; npx prisma migrate dev; npx prisma generate`.




Yes — we are **100% on track with the plan**. Every item in B1, B2, B3, and B4 (B4a through B4d) has been delivered and migrated cleanly.

Below is the **updated Progress Log** (updated through the end of B4) so you can replace or append to your document, followed by the intake checklist to kick off **B5 (Money: webhook, fulfillment, trial and purchase)**.

---

# Progress Log (Updated — End of B4)

Last updated: end of B4. Next up: B5.

## 1. Phase status

| Phase | Name | Status |
|---|---|---|
| B1 | Schema baseline | Done. `prisma validate` passes. Migration generated on the dev DB, not for prod. |
| B2 | State core library (`backend/src/lib/access/`) | Done |
| B3 | Auth and access enforcement, vocabulary sweep | Done. B3a, B3b and B3c applied and verified by grep. |
| B4 | Admin Tenants API | Done. B4a, B4b-1, B4b-2, B4c and B4d applied; migration `b4_tenant_admin_complete` applied. |
| B5 | Money: webhook, fulfillment, trial and purchase | Next |
| B6 | Admin subscriptions and plans API | Not started |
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
- `Tenant.contentErasedAt` tracks completion of Phase 2 workspace data erasure.
- `PlatformSettings` gained the pending, stale-signup, temp-password and audit-retention values.
- Audit enums gained `USER_CREATED`, `USER_UPDATED`, `USER_DELETED`.
- Removed: `TenantAuth`, `TenantDataDeletion`, `freeUntilDate`, `gracePeriodEnd`.

**B2. State core (`backend/src/lib/access/`)**
- Constants and error codes.
- `evaluateAccess`: a pure, date-driven function. The first matching row of the §4 table wins.
- `transitions.js` with a table per axis.
- One writer per axis. Writers refuse to run outside a transaction.
- `cascade.js` holds the cross-axis allow-list.
- `mandateCancel.queue.js` writes `RazorpayCancelTask` rows.
- Also: `settings.js`, `canonicalEmail.js`, `access.audit.js`.
- `isUsernameAvailable` is unique across Tenant and User and excludes SuperAdmin.

**B3. Enforcement**
- Tenant auth:
  - signup creates PENDING.
  - credentials move the tenant to ONBOARDING.
  - wizard step jumps are rejected with `ILLEGAL_TRANSITION`.
  - the password is verified before any account state is revealed.
  - `lastLoginAt` is written on every login.
- Agent auth:
  - both stacks (`user.auth.*` and the old `-user` URLs) share `user.auth.core.js`.
  - the parent-tenant check on refresh (the live hole) is closed.
- Guards:
  - `access.guard.js` is the single guard factory.
  - Route classes are PUBLIC, AUTH_ONLY, SETUP, BILLING_ALLOWED and FULL_APP.
  - `subscriptionAccess.js` is deleted.
- Sweep done in: entitlements, reports, revenue, tenant profile, webhook worker WK1 (the blocked-tenant hole), billing read path, `billingPeriod.js`.
- Deleted: `password.service.js`, `auth.utils.js`, the agent `/set-username` route, the old-stack Google login route.

**B4. Admin Tenants API & Agent Management**
- **B4a (Read API):**
  - `GET /sradmin/tenants` with strict Zod query validation (`z.strictObject`), server-side filtering across all status axes (including derived `GRACE_PERIOD` and `expiringInDays`), pagination, and nested per-axis response shape. Excludes `DELETED` tenants unless `account=DELETED` is requested.
  - `GET /sradmin/tenants/stats` server-computed counts (excluding `DELETED` from totals and subscription breakdowns; `expiringWithin7Days` scoped to `TRIALING`/`ACTIVE`).
  - `GET /sradmin/tenants/:id` returns tenant detail, non-deleted agents, subscription summary, and workspace counts.
- **B4b-1 (Admin Create & Temp-Password Lifecycle):**
  - `POST /sradmin/tenants` creates tenant in `ONBOARDING` (step 2), `isEmailVerified=false`, `mustChangePassword=true`, encrypted temp password (`tempPasswordEnc`) with 7-day expiry (`tempPasswordExpiresAt`).
  - `POST /sradmin/tenants/:id/temp-password/reveal` (audited, uses `decryptStrict`) and `POST /sradmin/tenants/:id/temp-password/regenerate` (revokes sessions, issues new temp password).
  - Welcome and regenerated temp-password emails are sent directly via `sendEmail` (bypassing BullMQ/Redis so plaintext passwords never persist in Redis or DLQ).
  - Tenant and agent login paths enforce `tempPasswordExpiresAt` (`TEMP_PASSWORD_EXPIRED`).
- **B4b-2 (Tenant-Side Agent Management):**
  - Rewrote `tenant.users.*`: owner must be `COMPLETED`, agent `username` required and globally unique, owner-typed temp password sets `mustChangePassword=true` with expiry, no tokens returned on agent creation, no plaintext password logging, atomic seat-limit check under tenant lock, soft-delete tombstoning on agent delete.
- **B4c (Block/Unblock, Mandate Cancel Worker, Admin Agent Activate/Deactivate):**
  - `PATCH /sradmin/tenants/:id/block` and `/unblock` wired to `cascadeAccountBlock` / `unblockAccount`, revoking sessions, kicking the Razorpay cancel worker, and sending `accountBlocked` email.
  - `backend/src/lib/razorpayCancel.service.js` processes `RazorpayCancelTask` rows with short leases, 8-attempt exponential backoff, cycle-end-to-immediate fallback, and `SuperAdminNotification` on exhaustion.
  - `PATCH /sradmin/tenants/users/:id/deactivate` and `/reactivate` with operational-plan and seat-limit enforcement.
- **B4d (Two-Phase Delete, Strict Edit, Route & Profile Cleanup):**
  - `PUT /sradmin/tenants/:id` strictly updates profile fields only (`username`, `email`, `status`, `isActive`, `onboardingStep`, `planId` rejected with 422).
  - `DELETE /sradmin/tenants/:id` requires `{ confirmName }`. Hard-deletes `PENDING` tenants with zero billing rows; runs two-phase soft-delete + workspace content erasure for all other tenants, setting `contentErasedAt` on completion and wiping merchant gateway secrets on `TenantSubscription`.
  - Rewrote `tenantDeletion.js` over the new two-phase delete pipeline (keeping legacy export names alive until B8).
  - Cleaned up `tenant.profile.service.js` so `updateTenantPasswordService` verifies current password and clears `mustChangePassword` and temp-password columns, and removed the dead admin email-change branch.
  - Removed legacy `/approve`, `/deactivate`, `/reactivate`, and `/status` routes from `sradmin.tenant.routes.js`.

## 3. Changes versus the original plan

- **No branch ceremony and no per-phase test scripts.** Testing happens once, after B10 and F10. Do not deploy anywhere with live data until B8 and the cutover checklist.
- **B2's test script was dropped** for the same reason.
- **The old agent `-user` stack is kept**, not deleted. It now shares one core with the new stack. URLs, methods, bodies and response shapes are frozen and changes are additive only (`code`, `access`, `passwordChangeRequired`).
- **B3c absorbed work** that the plan had elsewhere: billing overview/list read path, revenue and reports services, entitlement context, and the fail-closed `operationalGate` on every `check*` function.
- **The plan's "new baseline migration" was replaced by Option B.** Prod keeps its history, and a backfill migration is written at cutover.
- **B4 was split into B4a, B4b-1, B4b-2, B4c, B4d** so each step stayed reviewable and bootable.
- **Revenue figures are integer paise** in every admin response.
- **Temp-password emails bypass BullMQ** so plaintext credentials never touch Redis or `dlqQueue`.

## 4. Decisions log (additions from B4)

- [D27] Deleted tenants are excluded from the admin list, Total cards, and subscription filter cards unless explicitly filtered (`account=DELETED`).
- [D28] Admin query schemas use `z.strictObject`; unknown query parameters return 422. Dates are parsed as UTC.
- [D29] "Expiring within N days" = `TRIALING` or `ACTIVE` subscription with `planPeriodEnd` within N days (grace, blocked, expired excluded). Stats card uses N=7.
- [D30] Admin Tenant detail (`GET /sradmin/tenants/:id`) loads Tenant, Agents, Subscription summary, and workspace counts only; billing history and session rows come from sub-resource endpoints.
- [D31] SuperAdmin `DELETE /sradmin/tenants/:id` requires body `{ confirmName }` matching the tenant's business `name` (or `email` if name is empty) exactly.
- [D32] Delete wipes merchant Razorpay OAuth/direct credentials locally on `TenantSubscription` without outbound calls to Razorpay/Meta/Shopify.

## 5. Work carried into later phases

**B5 (Next)**
- Verify the six Razorpay claims (§13).
- Intent-first purchase flow (`SubscriptionIntent`).
- Single idempotent fulfillment service (plan orders, add-on orders, top-ups, autopay charges, offline admin assignment).
- Webhook rewrite with `WebhookEvent` (`RAZORPAY_PLATFORM`) dedupe, AutoPay/Payment writers, `CHARGE_AFTER_BLOCK` alert, partial refund handling, and unflagged/orphan payment alerting.
- Trial service (no-card vs card-mandate trial, `TrialEmailRegistry`, `planActivatedAt`).
- Tenant billing service rewrite (cancel AutoPay at cycle end, pause/resume AutoPay only, remove reactivate subscription, remove `schedule-change`, invoice GET never creates invoices, PDF from snapshot).
- Remove old-field writes in `tenant.plans.service.js` (`gracePeriodEnd`, `freeUntilDate`).

**B6**
- Admin subscriptions and plans API (assign plan reusing B5 fulfillment, extend, grace, sub block/unblock, limits, add-on grant/revoke, `ARCHIVED` plans, price lock, `seed.plans.js` in paise).

**B7**
- `issueSession()` transactional session swap, Redis/DB session check, force-logout endpoint, socket handshake & room ownership fixes, and wiring `updateTenantPasswordService` / `updateUserPasswordService` to revoke other sessions.

**B8**
- Cron jobs rewrite (aging, PENDING purge, stale-signup purge, retention purge + interrupted `contentErasedAt` sweep, reminders, Razorpay cancel retry cron, webhook cleanup, audit cleanup) and background worker operational gates.

**B9**
- Add-ons status model & purchase gate, and enterprise leads rewrite.

---
