# SudoReply Backend: Final Reference

**Audience:** an AI or engineer who will build or adapt the frontends (admin-web and tenant-web) against this backend and has no other context.
**Scope:** this document describes the backend: what it does, what changed from the original version, and the exact contracts and rules. It does not prescribe frontend work.
**Status:** backend phases B1–B9, the tenant-deletion fix and the grace-debt drop are built and verified. The final acceptance pass (B10) was skipped. Section 20 lists what was never exercised against real rows.

**Precedence when documents disagree:** this document wins over `zDocs/TENANT_STATUS_DESIGN.md`, which wins over the boss's original "Tenant Status Definitions" spec. Section 2 lists where the implementation deliberately differs from the spec.

---

## 0. Conventions that apply everywhere

| Topic                 | Rule                                                                                                                                                                                                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Money**             | Every amount is an **integer in paise** (₹1 = 100). This covers plan prices, add-on prices, payments, invoices, revenue and `amountPaise` request fields. Never floats.                                                                                                                                                        |
| **Minimum price**     | A non-zero price must be at least 100 paise (₹1). Plan prices are 0 or 100 to 1,000,000,000. Razorpay cannot charge below ₹1.                                                                                                                                                                                                  |
| **Success envelope**  | `{ success: true, message, data }`. Lists add a sibling `pagination`.                                                                                                                                                                                                                                                          |
| **Error envelope**    | `{ success: false, message, code?, errors? }`. `code` is a machine-readable string. `errors` is either a details object or an array of `{ field, message }` for validation.                                                                                                                                                    |
| **Known mis-shaping** | Tenant-side purchase-gate errors (plan purchase, add-on purchase, intent creation) put the code **under `errors`**, not `code`. `HttpError(status, message, details)` has `details` as its third argument, and that is what gets returned as `errors`. See §19.                                                                |
| **Validation status** | Admin Zod validation failures return 400 `"Validation failed"` with `errors`. Admin query schemas are strict (`z.strictObject`), so unknown query params return 422. Writer-level invalid arguments return 422. Illegal state transitions return 409. Not-found returns 404.                                                   |
| **Dates**             | ISO strings in UTC. All cron schedules and date windows are UTC.                                                                                                                                                                                                                                                               |
| **Auth transport**    | Access token in the `Authorization` header (Bearer). Refresh token in an httpOnly cookie: `tenant_refreshToken` (owner), `user_refreshToken` (agent), `admin_refreshToken` (SuperAdmin).                                                                                                                                       |
| **Platform header**   | Optional `x-client-platform: mobile`. Missing means WEB. It is stored on the session row.                                                                                                                                                                                                                                      |
| **Access token**      | Carries a session id (`sid`). **Tokens without `sid` are rejected**. The JWT type for SuperAdmin is `"SUPERADMIN"`.                                                                                                                                                                                                            |
| **Mounts**            | `/sradmin/tenants`, `/sradmin/plans`, `/sradmin/addons`, `/sradmin/subscriptions`, `/sradmin/admin/enterprise-leads`, `/sradmin/register/enterprise-lead`, `/tenant/register/enterprise-lead`, `/tenant/billing`, `/tenant/billing/addons`. The tenant plans mount prefix is not recorded in my notes. Confirm it in `app.js`. |

---

## 1. Starting version vs now

This table summarises the original system's defects and how each is addressed today. The frontends currently in the repo were written against the **starting version**.

| Area               | Starting version                                                                                                                                                      | Now                                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tenant status      | One `TenantStatus` field plus `isActive`, `onboardingCompleted`, `TenantAuth`, `TenantDataDeletion`, `freeUntilDate`. Statuses written as free text, often lowercase. | **Three independent axes** (onboarding, account, subscription) plus separate AutoPay, Payment and add-on status enums. Old fields are removed from the schema.     |
| Grace              | Mixed into status.                                                                                                                                                    | **Derived, never stored.** `GRACE_PERIOD` is computed from dates (§3.3).                                                                                           |
| Access enforcement | `subscriptionAccess` middleware wrote state during requests and bypassed anything whose URL contained `/tenant/billing`.                                              | A single pure function, `evaluateAccess`, behind one guard factory. Routes are declared with a **route class**. Requests never write status.                       |
| Blocked accounts   | Agents could refresh tokens on a blocked tenant (live hole). The webhook worker kept processing blocked tenants.                                                      | Blocked tenants and their agents cannot log in or refresh. Live sessions die. Inbound messages are dropped. Mandates are cancelled.                                |
| Login              | Account state could be revealed before the password was checked.                                                                                                      | Password is verified **first**. A wrong password always gives a generic error.                                                                                     |
| Sessions           | Seven separate session-creation sites. No single-session rule.                                                                                                        | One live session per tenant owner and per agent. The session id rides in the access token and is checked on every request and socket handshake.                    |
| Money              | Floats. The client sent trusted `planId`, `addOnId` and `quantity`. One payment path per product.                                                                     | Integer paise. **Server-side intent first**, then Razorpay. Verify compares against the stored intent. One idempotent `fulfillPayment` for every payment path.     |
| Webhooks           | Gaps (charge with no intent silently dropped; no dedupe).                                                                                                             | Deduped via `WebhookEvent`. Mandate state is written only by webhooks. Unmatched charges are recorded and flagged.                                                 |
| Plans              | Price and entitlements editable under live subscribers. Archive concept was fuzzy.                                                                                    | **Lifecycle model** (§10): price and entitlements frozen once subscribers depend on a plan; Active → Deprecated → Archived; admin migrates subscribers one by one. |
| Admin actions      | Approve, deactivate/reactivate tenant, pause, expire-now, reactivate subscription, free-until, change-plan-at-period-end.                                             | **All removed.** Replaced by Assign, Extend, Grace, Block/Unblock subscription, Limits, Add-on grant/revoke, Migrate, Force logout.                                |
| Delete             | Erase steps used nonexistent fields and failed silently. Calling data, Shopify data and leads survived. `contentErasedAt` was stamped even on failure.                | Two-phase delete. Real relations. Failures are reported and retried by a job.                                                                                      |
| Crons              | Used removed fields and wrong email signatures. A stale-PENDING-payment sweep marked payments FAILED.                                                                 | Rewritten. Schedule in §14. The reconcile job replaces the sweep.                                                                                                  |
| Enterprise leads   | Used `express-validator`, nonexistent fields, returned the tenant's password hash, wrote `onboardingStep: 6`, allowed delete.                                         | Zod. Controlled state machine. Withdraw replaces delete. No tenant-row leaks.                                                                                      |
| Trials             | Card trial endpoint.                                                                                                                                                  | **Every trial is cardless**, MONTHLY cycle. No card trial exists.                                                                                                  |
| Admin audit        | `fulfillPayment` and webhook audit rows were never saved (a null `actorEmail` bug).                                                                                   | Fixed. Rows are written, and a paid admin assign records the admin as actor.                                                                                       |

---

## 2. Where the implementation differs from the boss's spec

| Spec statement                                                                  | Implementation                                                                                                                                                              |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subscription BLOCKED: "tenant cannot use the subscription's remaining benefits" | The tenant keeps **full access until the paid-through date**, then drops to billing-only. The mandate is cancelled immediately and payment on the same plan is refused.     |
| Admin-created accounts "directly enter ONBOARDING"                              | Correct, but they also start with `isEmailVerified=false`, `mustChangePassword=true` and `onboardingStep=2`.                                                                |
| Admin can configure or modify grace                                             | Admin can **only lengthen** grace. Trials get no grace. The default is 7 days.                                                                                              |
| TRIALING = "plan with a trial period"                                           | Every trial is cardless and MONTHLY. Started through the start-trial endpoint. Buying a plan while TRIALING forfeits the remaining trial days.                              |
| Pause                                                                           | Applies to the **AutoPay mandate only**. A subscription is never paused.                                                                                                    |
| Deleted account                                                                 | The username and email are released for reuse. Original values are kept in non-unique tombstone columns. The canonical email hash is kept for the one-trial-per-email rule. |
| Admin-assigned plan                                                             | With no money: no Payment row, audit only. With "payment received": an OFFLINE Payment plus an invoice.                                                                     |
| `trialRequiresCard` (design §3.2, §7.3)                                         | Removed from the admin plan API [D33]. The column stays but is unused.                                                                                                      |
| Plan entitlements editable with an "entitlement change" (design §3.1)           | **Frozen** like price once subscribers depend on the plan [D34]. One-off changes use the per-tenant limits override.                                                        |
| Grace-debt: stored snapshot and monthly-equivalent comparison (design §3.4)     | Computed at payment time with no stored debt, using raw list-price comparison (§12.6).                                                                                      |

---

## 3. Core vocabulary

### 3.1 Axes and enums

| Axis                                   | Values                                                                                                  | Written by                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `onboardingStatus`                     | `PENDING`, `ONBOARDING`, `COMPLETED`                                                                    | System only                                                                |
| `accountStatus`                        | `ACTIVE`, `BLOCKED`, `DELETED`                                                                          | Admin or system                                                            |
| `subscriptionStatus` (stored)          | `NONE`, `TRIALING`, `ACTIVE`, `BLOCKED`, `EXPIRED`                                                      | Admin, system, payments                                                    |
| Effective subscription state (derived) | `NONE`, `TRIALING`, `ACTIVE`, `GRACE_PERIOD`, `BLOCKED`, `EXPIRED`                                      | Computed from dates                                                        |
| `autopayStatus`                        | `PENDING`, `ENABLED`, `PAUSED`, `FAILED`, `CANCELLED`, `NOT_APPLICABLE`                                 | **Webhooks only** (a system caller may only set PENDING or NOT_APPLICABLE) |
| Payment `status`                       | `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `REFUNDED`, `PARTIALLY_REFUNDED`, `CANCELLED` | One legal writer, `applyPaymentStatus`                                     |
| Payment `source`                       | `ONLINE`, `AUTOPAY`, `OFFLINE`                                                                          |                                                                            |
| `planSource`                           | `TRIAL`, `PURCHASE`, `ADMIN_ASSIGNED`                                                                   |                                                                            |
| `createdVia`                           | `SELF`, `ADMIN`                                                                                         |                                                                            |
| Plan `status`                          | `ACTIVE`, `INACTIVE` (shown as **"Deprecated"**), `ARCHIVED`                                            |                                                                            |
| Plan `planType`                        | `REGULAR`, `PROMO`, `CUSTOM`                                                                            |                                                                            |
| Plan `visibility`                      | includes `ADMIN_ONLY`, `HIDDEN_LINK_ONLY`                                                               |                                                                            |
| Add-on status                          | `ACTIVE`, `EXPIRED`, `REVOKED`                                                                          |                                                                            |
| Add-on type / source                   | type `RECURRING`, `ONE_TIME_TOPUP`; source includes an admin-grant value                                |                                                                            |
| `PaymentFlag`                          | `CHARGE_AFTER_BLOCK`, `NO_INTENT`, `PLAN_ARCHIVED`, `AMOUNT_MISMATCH`                                   |                                                                            |
| Billing cycle                          | `MONTHLY`, `QUARTERLY`, `ANNUAL`                                                                        |                                                                            |
| Enterprise lead status                 | `pending`, `contacted`, `negotiating`, `converted`, `rejected`, `withdrawn` (lowercase)                 |                                                                            |

**COMPLETED is permanent.** It is set the first time a plan is activated (trial, purchase or admin assign). Missed payments never revert it.

### 3.2 Derived effective state (`effectiveSubscription(sub, now)`)

It returns `{ state, inGrace, paidThrough }`.

- **Trial** with a missing or passed end date → `EXPIRED`, no grace.
- **ACTIVE** with null end date → no expiry, stays ACTIVE.
- **ACTIVE** past `planPeriodEnd` but before `graceEndsAt` → `GRACE_PERIOD` (`inGrace: true`).
- **ACTIVE** past `graceEndsAt` → `EXPIRED`. The stored status may lag until the aging job persists it, but access is computed from dates, so the lag is invisible.
- **BLOCKED**: `paidThrough = end != null && now <= end`.

### 3.3 Grace

`graceEndsAt` is written together with the period end: period end plus the tenant's grace-days override, or else the global `defaultGraceDays` (7). Trials and no-end subscriptions have none. In practice grace never exceeds 7 days.

---

## 4. Access model (what a client experiences)

`evaluateAccess(tenant, subscription, now, actor)` returns a verdict. The first matching rule wins, in this order:

| Order | Verdict                            | Meaning                                                                              | Visible result                                                                                                                             |
| ----- | ---------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | DELETED                            | Account deleted                                                                      | Generic invalid credentials. HTTP 403 `INVALID_CREDENTIALS` on guarded routes.                                                             |
| 2     | BLOCKED                            | Account blocked                                                                      | `ACCOUNT_BLOCKED` ("This account has been blocked. Please contact support."). At login this is revealed **only after a correct password**. |
| 3     | USER_DEACTIVATED / NOT_OPERATIONAL | Agent deactivated, or agent on a tenant that is not COMPLETED                        | `USER_DEACTIVATED` / `ACCOUNT_NOT_OPERATIONAL`                                                                                             |
| 4     | PASSWORD_CHANGE                    | `mustChangePassword` is true                                                         | `PASSWORD_CHANGE_REQUIRED`. Only `/me` and the change-password routes are open.                                                            |
| 5     | SETUP                              | Onboarding not finished                                                              | Only setup routes (the onboarding wizard) are open.                                                                                        |
| 6     | PLAN_REQUIRED                      | No plan yet                                                                          | `PLAN_REQUIRED` for full-app routes                                                                                                        |
| 7     | FULL                               | Trialing, active, in grace, or subscription BLOCKED but before the paid-through date | Everything allowed                                                                                                                         |
| 8     | FULL_SUBSCRIPTION_BLOCKED          | Subscription BLOCKED, still inside the paid period                                   | Same as FULL (a later verdict applies after the date)                                                                                      |
| 9     | LOCKED_AGENT / BILLING_ONLY        | EXPIRED, or subscription BLOCKED past paid-through                                   | Owner: billing routes only. Agent: locked screen (plain 403).                                                                              |

The authoritative table is `checkRoute(access, routeClass)` in `backend/src/lib/access/evaluateAccess.js`. It returns `{ allowed, code, message, status }`.

### 4.1 Route classes

| Class             | Who passes                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `PUBLIC`          | Anyone                                                                                                 |
| `AUTH_ONLY`       | Any authenticated actor, including during forced password change where listed (`/me`, change-password) |
| `SETUP`           | Owner during onboarding (and the legacy gate keeps its old behaviour for COMPLETED tenants)            |
| `BILLING_ALLOWED` | Owner when billing is reachable (FULL and BILLING_ONLY). **Agents never** (plain 403)                  |
| `FULL_APP`        | FULL verdicts only                                                                                     |

Guard exports: `ownerGuard`, `agentGuard`, `eitherGuard` in `middleware/access.guard.js`. Wrappers: `requireTenant` (FULL_APP), `requireTenantBilling` (BILLING_ALLOWED), `requireTenantMinimal`, `requireTenantPasswordChange`.

Other facts:

- Support tickets are FULL_APP.
- Profile edits and logo upload are FULL_APP.
- WhatsApp connect (`exchange-token`) is FULL_APP.
- `DELETE /tenant/user/push-token` uses the password-change class.
- `enterpriseLead.routes.js` keeps `requireOnboarding`, which is the SETUP class.
- Guard failures for a missing or deleted actor return a generic 401 `INVALID_CREDENTIALS`.
- The entitlement response carries an `access` verdict computed **for the tenant**, not for the logged-in person.

### 4.2 Error code catalogue

`INVALID_CREDENTIALS`, `ACCOUNT_BLOCKED`, `ACCOUNT_NOT_OPERATIONAL`, `PASSWORD_CHANGE_REQUIRED`, `SESSION_REPLACED`, `SETUP_REQUIRED`, `PLAN_REQUIRED`, `PLAN_NOT_PURCHASABLE` (defined, not thrown anywhere), `SUBSCRIPTION_BLOCKED`, `USER_DEACTIVATED`, `TEMP_PASSWORD_EXPIRED`, `ILLEGAL_TRANSITION`, `INVALID_ARGUMENT`, `NOT_FOUND`, `SESSION_CHECK_FAILED` (503, transient). Domain codes are listed per module below.

---

## 5. Authentication, onboarding and sessions

### 5.1 Tenant owner

**Self-signup flow**

1. `POST /auth/signup` creates a tenant: `onboardingStatus=PENDING`, `accountStatus=ACTIVE`, `createdVia=SELF`, `onboardingStep=2`, a `pendingExpiresAt` 24 h out, an OTP, a session and an audit entry. Signup is reCAPTCHA-guarded (passes if `RECAPTCHA_SECRET_KEY` is unset).
2. **409 for every "already exists" case.** The only exception: a correct password on an unfinished, ACTIVE, `createdVia SELF` signup **resumes** it.
3. Email OTP verification, resend OTP, profile update, then `setPasswordService`. When a PENDING tenant has both `username` and `password`, it becomes **ONBOARDING**.
4. Wizard steps run 1–5 (`MAX_WIZARD_STEP = 5`). **The server rejects step jumps.** The onboarding-step schema allows up to 7, but the service enforces 4..5. Known quirk.
5. COMPLETED only on first plan activation.

**Other owner rules**

- The PENDING timer **restarts on each successful login or resume** [D9].
- The tenant may change username until COMPLETED [D10]. It is frozen for admin-created tenants [D12].
- `lastLoginAt` is written on every login.
- OAuth signup and login follow the same rules. Google `email_verified` is checked.
- Trial start requires a server-side verified email.
- Other service functions exist for forgot and reset password, username check and suggestions, refresh and logout.

**Login response shapes (unchanged URLs, additive only)**

| Actor                | Body                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| Tenant owner         | `{ tenant, accessToken, requiresUsername: false, requiresOnboarding, passwordChangeRequired }` |
| Agent (new stack)    | `{ user, accessToken, requiresUsername, passwordChangeRequired, access }`                      |
| SuperAdmin           | `{ srAdmin, accessToken }`                                                                     |
| Legacy `-user` stack | `{ user, accessToken, refreshToken, passwordChangeRequired, requiresUsername: false }`         |

The login order for owners is: wrong password → `LOGIN_FAILED` audit plus 401 "Invalid credentials"; then the account-state check (`ACCOUNT_BLOCKED` etc.); then the temp-password validity check (`TEMP_PASSWORD_EXPIRED`).

### 5.2 Agents (two stacks, one core)

- Both the new `user.auth.*` URLs and the old `-user` URLs call the shared `user.auth.core.js`. The legacy stack keeps its old response shapes and a non-rotating refresh. It is slated for removal once the mobile app is updated.
- The agent `/set-username` route is removed. The old Google-login route is removed. The `googleLogin` handler and `loginAgentWithGoogle` remain and accept `platform`.
- Agent usernames are required and frozen in tenant-side updates [D26]. Email uniqueness is kept. `isActive` goes through dedicated activate/deactivate logic.
- Agent creation: username required, tenant must be COMPLETED, the **owner types the temporary password** (valid `tempPasswordValidityDays`, no copy stored) [D22], and tokens are no longer returned.
- Agents on a tenant with no operational plan cannot be reactivated [D24]. The seat limit applies on reactivate [D4].
- The parent tenant is re-checked on refresh.
- A forced password change only opens `/me` and the change-password routes [D14].

### 5.3 SuperAdmin

Many concurrent sessions are allowed. Logout is idempotent. A password reset ends all sessions (`PASSWORD_CHANGED`). `SuperAdmin` has no role column: any authenticated SuperAdmin passes `requireSRAdmin`.

### 5.4 Session rules

- **One live session per tenant owner and per agent.** A second login replaces only **that same person's** older session. That session then gets `SESSION_REPLACED`.
- **Force logout is per person.** There is no "log out everyone" action. **Account block is the only action that ends every session under a tenant.**
- Session TTL is 7 days. Refresh rotation uses compare-and-swap and keeps the session id.
- Reasons stored on the session row: `LOGOUT`, `REPLACED`, `FORCE_LOGOUT`, `ACCOUNT_BLOCKED`, `ACCOUNT_DELETED`, `USER_DEACTIVATED`, `PASSWORD_CHANGED`, `EXPIRED`.
- Session end triggers:
  - Password change keeps the caller's session and ends the others.
  - Password reset ends all of that person's sessions.
  - Agent deactivate, `isActive=false` and delete end that agent's session.
  - Block ends all sessions. Delete ends all with `ACCOUNT_DELETED`.
  - Regenerating a temp password ends that person's sessions (`PASSWORD_CHANGED`).
- `authenticate` behaviour:
  - No `sid` → 401 `INVALID_CREDENTIALS`.
  - Session check failure (Redis or DB trouble) → 503 `SESSION_CHECK_FAILED` (**transient, not a logout**).
  - Dead session → `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `USER_DEACTIVATED` or `INVALID_CREDENTIALS`.
  - It sets `req.actorId`, `req.actorType`, `req.actorEmail`, `req.sessionId`.
- Session cache: Redis (30 s live, 20 min tombstone) with a DB fallback. It is skipped if Redis is not ready, with a 150 ms timeout.

### 5.5 Sockets (`lib/socket.js`)

- The handshake checks the session. Rejection uses `next(err)` with `err.data = { code }`.
- On kick or block the server emits `session_ended { code, reason }` and then disconnects. A sweep runs every 60 s (`SOCKET_SWEEP_MS`).
- Ownership checks:
  - `join_user`: self, or the owner for an agent in their own tenant.
  - `join_conversation`: owners any conversation in their tenant, agents only conversations where `assignedTo` equals their id, **SuperAdmin denied**.
- The existing client `socket.js` files stop reconnecting on `SESSION_REPLACED`, `ACCOUNT_BLOCKED`, `USER_DEACTIVATED` and `SESSION_ENDED`. `SESSION_CHECK_FAILED` retries every 5 s up to 5 times.
- Side effect: an agent opening an unassigned conversation no longer joins its live room.

---

## 6. Tenant lifecycle events

| Event                            | Effects                                                                                                                                                                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Self signup, stops at step 1** | PENDING row is **hard-deleted by the hourly job** once `pendingExpiresAt` passes. Only if there is no payment or invoice.                                                                                                                                 |
| **ONBOARDING, idle**             | After `staleOnboardingDays` (7) of inactivity: warning email at day 5 (`staleOnboardingWarnDays`), purge at day 7 after the warning. Self-created tenants with no subscription and no billing rows only. **Admin-created tenants are never auto-purged.** |
| **Start trial**                  | Cardless, MONTHLY. Subscription TRIALING, onboarding COMPLETED.                                                                                                                                                                                           |
| **Trial end**                    | Subscription → EXPIRED. No grace.                                                                                                                                                                                                                         |
| **Plan purchase captured**       | ACTIVE, COMPLETED. Period computed per §12.6.                                                                                                                                                                                                             |
| **Account block**                | `accountStatus=BLOCKED` with reason, `blockedAt`, `blockedBy`. All sessions ended. Plan and add-on mandates cancelled (via the retry-capable cancel queue). Inbound messages dropped. Never purged while blocked.                                         |
| **Account unblock**              | Back to ACTIVE. An EXPIRED tenant's `dataDeletionDate` is pushed to at least now + `postUnblockRetentionDays` (7) (only if non-null and earlier). The next aging run persists EXPIRED if due.                                                             |
| **Subscription block**           | Needs a reason and a period end date (a no-end-date block is refused [D8]). Mandate cancelled. Full access until paid-through, then billing-only. Emails tenant with reason and paid-through date.                                                        |
| **Subscription unblock**         | ACTIVE if still inside the paid period, otherwise EXPIRED. The mandate is **not** restored. Emails tenant.                                                                                                                                                |
| **EXPIRED**                      | The aging job sets `dataDeletionDate`: `trialRetentionDays` (7) for a trial that never paid, else `paidRetentionDays` (90), counted from when the job persists EXPIRED. "Ever paid" means a Payment in CAPTURED, PARTIALLY_REFUNDED or REFUNDED.          |
| **Retention purge**              | EXPIRED, `dataDeletionDate <= now`, account ACTIVE (BLOCKED skipped). Runs through `deleteTenantService` with the SYSTEM actor.                                                                                                                           |
| **Delete**                       | See §6.1.                                                                                                                                                                                                                                                 |

### 6.1 Delete (two-phase)

The admin sends `DELETE /sradmin/tenants/:id` with body `{ confirmName }` (the business `name`, or `email` if the name is empty).

- **Phase 1 (transaction):**
  - Soft-delete the tenant.
  - Cancel Razorpay plan and add-on mandates (queued, with retry).
  - Revoke sessions (`ACCOUNT_DELETED`).
  - Soft-delete agents.
  - Release email, username, `googleId` and `facebookId` (nulled on the live row, originals in `deletedEmail/Username/GoogleId/FacebookId`).
  - Wipe every integration row and the merchant Razorpay credentials stored on the subscription (no outbound calls).
  - Archive CUSTOM plans targeted at the tenant.
  - Write the trial-registry entry (canonical email) so the email still cannot get another trial.
- **Phase 2 (erase):**
  - Erase workspace content: contacts, conversations, messages, media, Shopify data, WhatsApp calling data, leads and onboarding business details.
  - Stamp `contentErasedAt` **only if every step succeeded**.
  - **Kept forever:** payments, invoices (with their bill-to and tax snapshot), billing-related audit rows.
  - If Phase 2 fails, the response includes `erasePending: true` and `failedSteps`. A retry job re-runs it after 10 minutes.
- **Hard delete** is allowed only for PENDING tenants with no payments or invoices. If erase fails, the response is 500 `ERASE_FAILED` with `errors` listing the steps, and the tenant is kept.
- **Calling data** is found only via `TenantWhatsApp.whatsappPhoneId`. It is never deleted for `"unknown"` or for a phone id held by another tenant. The `TenantWhatsApp` row is deleted only if calling succeeded. Otherwise it is kept with token, pin and verify token nulled.
- `Enquiry` has no tenant link and is not erased.
- Login to a deleted account returns the generic invalid-credentials response [D7].

---

## 7. Admin: Tenants API (`/sradmin/tenants`)

All routes are behind `authenticate, requireSRAdmin, apiLimiter`.

| Method and path                                        | Purpose                                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /`                                                | List. Server-side filters, pagination, plan-by-id filter, nested per-axis shape. Strict query schema. Deleted tenants are excluded unless `account=DELETED` [D27]. |
| `GET /stats`                                           | Server-computed counts. "Expiring" means TRIALING or ACTIVE with `planPeriodEnd` within 7 days [D29].                                                              |
| `GET /:id`                                             | Detail: tenant, agents, subscription summary and counts only [D30].                                                                                                |
| `GET /:id/sessions`                                    | Live sessions, owner first, then newest `lastUsedAt`                                                                                                               |
| `POST /`                                               | Create tenant (below)                                                                                                                                              |
| `PUT /:id`                                             | Edit. **Strict:** forbidden fields return 422 [D23]. Cannot change status, `isActive`, step, email or username [D2].                                               |
| `PATCH /:id/block`                                     | Body includes a required reason                                                                                                                                    |
| `PATCH /:id/unblock`                                   |                                                                                                                                                                    |
| `DELETE /:id`                                          | Body `{ confirmName }`                                                                                                                                             |
| `POST /:id/temp-password/reveal`                       | SuperAdmin-only, audited                                                                                                                                           |
| `POST /:id/temp-password/regenerate`                   | 409 `PASSWORD_ALREADY_SET` if the password is already permanent                                                                                                    |
| `POST /:id/force-logout`                               | Body `{ agentId?, reason? }`. With no `agentId`, ends the owner only. Idempotent.                                                                                  |
| `PATCH /users/:id/deactivate`, `/users/:id/reactivate` | Agent activate/deactivate                                                                                                                                          |

**Create:**

- The admin sets the username and either types a temporary password or has one generated.
- The tenant starts with `onboardingStatus=ONBOARDING`, `onboardingStep=2`, `isEmailVerified=false` [D1], `mustChangePassword=true`, an encrypted temp-password copy (`tempPasswordEnc`), `tempPasswordExpiresAt` (7 days) and subscription NONE. A welcome email is sent.
- First login forces a password change. Other routes return `PASSWORD_CHANGE_REQUIRED` (scenario 15).
- The exact create and list field names live in `modules/superadmin/tenant/sradmin.tenant.*`. They are not reproduced here.

**Removed from the admin API:** approve, deactivate/reactivate tenant, and any free-text status write.

---

## 8. Admin: Subscriptions API (`/sradmin/subscriptions`)

| Method and path                                | Purpose                                                                                                                                                                          |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /`                                        | List. Item shape `{ tenant, subscription, hasCustomLimits, updatedAt }`. Filter `subscription=` (NONE, TRIALING, ACTIVE, GRACE, BLOCKED, EXPIRED). Deleted tenants are excluded. |
| `GET /:tenantId`                               | Detail                                                                                                                                                                           |
| `POST /:tenantId/assign-plan`                  | Assign (below)                                                                                                                                                                   |
| `POST /:tenantId/extend`                       | Extend paid period                                                                                                                                                               |
| `POST /:tenantId/block`                        | Block subscription                                                                                                                                                               |
| `POST /:tenantId/unblock`                      | Unblock                                                                                                                                                                          |
| `POST /:tenantId/migrate-plan`                 | Move one subscriber to another plan                                                                                                                                              |
| `PUT /:tenantId/grace`                         | Set or lengthen grace                                                                                                                                                            |
| `PUT /:tenantId/limits`                        | Per-tenant entitlement overrides (`customLimitsOverride[key]` wins over the plan)                                                                                                |
| `POST /:tenantId/addons/grant`                 | Grant add-on                                                                                                                                                                     |
| `POST /:tenantId/addons/:tenantAddOnId/revoke` | Revoke add-on                                                                                                                                                                    |

### 8.1 Subscription object (`shapeSubscription`)

Fields:
`state` (effective), `storedState`, `inGrace`, `planId`, `planName`, `planType`, `billingCycle`, `planSource`, `moneyReceived`, `periodStart`, `periodEnd`, `noExpiry`, `graceEndsAt`, **`graceDaysOverdue`**, `graceDaysOverride`, `cancelRequestedAt`, `autopay`, `block` and more. `graceDaysOverdue` is the whole days past the period end while in grace (0 otherwise). `graceDebtDays` and `graceDebtPlanPrice` still return 0 and null and are unused.

### 8.2 Assign plan (`assignPlanSchema`, strict)

| Field             | Rule                                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `planId`          | required                                                                                                                   |
| `billingCycle`    | default `MONTHLY`                                                                                                          |
| `periodEnd`       | ISO date, optional                                                                                                         |
| `noExpiry`        | default false. **Exactly one of `noExpiry` / `periodEnd`.**                                                                |
| `paymentReceived` | boolean, required                                                                                                          |
| `payment`         | required when `paymentReceived` is true: `{ reference (required), amountPaise?, method?, paidAt? }`. Forbidden when false. |
| `graceDays`       | 0..365, nullable, optional (grace override)                                                                                |
| `graceDebt`       | `"FORGIVE"` (default) or `"DEDUCT"` (§12.6)                                                                                |
| `reason`          | optional                                                                                                                   |

Rules:

- **Payment received = yes requires an end date.** "No expiry" is only allowed with payment = no [Q2].
- **DEDUCT with no expiry is refused.**
- `amountPaise` defaults to the plan's GST-inclusive price for the cycle [Q3].
- **Refused targets** [Q4]:
  - ARCHIVED plans.
  - INACTIVE plans, unless the tenant is already on it.
  - CUSTOM plans for any tenant other than their target.
  - BLOCKED, DELETED and onboarding-PENDING tenants.
- Assign **replaces a subscription block** [D3].
- It cancels a live mandate (`cancelPlanMandateForAssignment`).
- **Paid path:** creates an intent and calls `fulfillPayment` with `source: "OFFLINE"`. It creates an OFFLINE Payment (`razorpayPaymentId = OFFLINE:<tenantId>:<normalizedRef>`), an invoice and a `PAYMENT_SUCCESS` audit row.
- **Free path:** `activatePlanAccess` with `ADMIN_ASSIGNED`, **no Payment row**, audit `PLAN_ASSIGNED`.
- The response includes `graceDaysDeducted`.
- The refusal text for a DEDUCT that would leave the end in the past is: "Deducting N overdue day(s) would put the end date in the past. Choose a later end date, or forgive the days."

### 8.3 Other actions

- **Extend:** exactly one of `days` or `newPeriodEnd` [Q5]. `days` counts from the later of the current end and now. Works for ACTIVE, TRIALING, grace and BLOCKED (does not unblock) [D5]. EXPIRED uses Assign.
- **Grace:** lengthen only. Not for DELETED tenants or trials.
- **Block:** TRIALING, ACTIVE or in-grace only. Reason required. Refused when there is no end date. Cancels the mandate.
- **Unblock:** ACTIVE inside the paid period, else EXPIRED.
- **Limits:** override per entitlement key. Requires a subscription to exist.
- **Grant add-on:** only when the subscription is ACTIVE or TRIALING. Source is admin grant, with no payment.
- **Revoke add-on:** works on any active add-on.

### 8.4 Migrate plan

- **Eligible** only when the stored status is ACTIVE, effective state is ACTIVE (not in grace), and `planSource` is PURCHASE or ADMIN_ASSIGNED. Otherwise 409 `SUBSCRIPTION_NOT_MIGRATABLE`. **TRIALING subscribers are not migratable.**
- **Two-step:** `dryRun: true` returns a preview. The confirm call echoes `expectedAmountPaise`. If the price changed in between: 409 `PRICE_CHANGED`.
- It cancels the old mandate, **keeps the paid period unchanged**, and emails the tenant using the `statusUpdate` template with a note.
- Other errors: `SAME_PLAN`, `PLAN_NOT_ASSIGNABLE`.
- Audit action is `PLAN_CHANGE_APPLIED`.

### 8.5 Audit actions written by this module

`PLAN_ASSIGNED`, `SUBSCRIPTION_EXTENDED`, `SUBSCRIPTION_GRACE_UPDATED`, `SUBSCRIPTION_BLOCKED`, `SUBSCRIPTION_UNBLOCKED`, `SUBSCRIPTION_LIMITS_UPDATED`, `PLAN_CHANGE_APPLIED`, plus `PAYMENT_SUCCESS` from a paid assign. Audit metadata for assign includes `graceDebt` and `graceDaysDeducted`.

---

## 9. Admin: Plans (`/sradmin/plans`)

| Method and path            | Purpose                                     |
| -------------------------- | ------------------------------------------- |
| `GET /registry`            | Enums and `statusLabels`                    |
| `PATCH /reorder`           |                                             |
| `GET /`, `GET /:id`        | List and detail (strict list query)         |
| `POST /`                   | Create                                      |
| `PUT /:id`                 | Update                                      |
| `PATCH /:id/toggle-status` | Deprecate or reactivate (ACTIVE ↔ INACTIVE) |
| `POST /:id/archive`        | Irreversible                                |
| `DELETE /:id`              | Real delete                                 |

### 9.1 Plan model fields

`name` (unique), `status`, `planType`, `visibility`, `customTenantId`, `archivedAt/By`, `monthlyPrice` (paise), `quarterlyPrice?`, `annualPrice?`, `originalPrice?`, `offerValidUntil`, `hasTrial`, `trialDays`, per-cycle Razorpay plan ids, `entitlements` (JSON). `trialRequiresCard` is not in the API.

Create rules:

- REGULAR and PROMO need `monthlyPrice > 0`.
- CUSTOM needs a live target tenant, `ADMIN_ONLY` visibility and no trial.
- A null quarterly or annual price means that cycle is not offered (`CYCLE_NOT_OFFERED`).

`serializePlan` returns, among others:

- `statusLabel`: "Active" / "Deprecated" / "Archived".
- `locks`: `{ editLocked, liveSubscriptions, blockedInPeriod, activeMandates, pendingCheckouts, canArchive, canDelete }`.
- `totalSubscribers` and `activeSubscribers`.

### 9.2 Lifecycle rules (binding)

1. **Price and entitlements are frozen** while any subscription depends on the plan. This includes BLOCKED subscribers whose paid period has not ended, and live mandates and pending checkouts. Edits return 409 `PLAN_EDIT_LOCKED`. The workflow is to create a new plan.
2. **Deprecate** (INACTIVE) hides the plan from new buyers. It never blocks, cancels or migrates anyone. Existing ACTIVE or in-grace subscribers can **still renew**, both by AutoPay and by one-time payment. A plan item carries `renewalOnly` for the tenant's own deprecated plan. A trialing, lapsed or blocked tenant cannot renew a deprecated plan.
3. **Migrate** is an admin per-tenant action (§8.4). Nothing is automatic.
4. **Archive** requires INACTIVE first: 409 `PLAN_NOT_DEPRECATED`. It is refused while any subscription is TRIALING, ACTIVE-unblocked or in grace: 409 `PLAN_HAS_LIVE_SUBSCRIBERS`. A second archive gives 409 `PLAN_ALREADY_ARCHIVED`.
5. **Real delete** only if nothing ever referenced the plan: 409 `PLAN_HAS_HISTORY`.
6. The old plan keeps its Razorpay plan ids. New versions get their own. Ids are nulled only after the edit-lock check passes, as a safety net.
7. A CUSTOM plan is archived automatically when its target tenant is deleted.
8. Deprecation, migration and archival are separate operations. There is no bulk-block.
9. The "Deprecated" label is a display of `INACTIVE`. There is no separate enum value.

---

## 10. Admin: Add-ons (`/sradmin/addons`)

Routes: `PATCH /reorder`, `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `PATCH /:id/toggle-status`.

**Model (`PlanAddOn`):** `name`, `key` (unique), `description`, `type` (`RECURRING` or `ONE_TIME_TOPUP`), `billingCycle`, `price` (paise, minimum 100), `isActive` (**the deprecate switch**), `sortOrder`, `entitlementKey`, `entitlementValue` (JSON), `razorpayPlanId`.

**Locks:** `{ editLocked, liveHolders, activeMandates, pendingCheckouts, canDelete }`. Items also carry `activeSubscribers` and `totalPurchases`. Errors: 409 `ADDON_EDIT_LOCKED`, `ADDON_HAS_HISTORY`, `ADDON_KEY_EXISTS`, `ORDER_STALE`. Entitlement values are frozen like price once holders exist [D34].

---

## 11. Tenant-side billing

### 11.1 Plans (tenant, behind `requireTenantBilling` unless noted)

| Route                                                     | Notes                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `GET /public`, `GET /public/:id`                          | Public listing. `HIDDEN_LINK_ONLY` plans are listed to every tenant (accepted). |
| `GET /`                                                   | Plans the tenant may see. Items include `renewalOnly`.                          |
| `GET /current`                                            | Current subscription summary                                                    |
| `POST /start-trial`                                       | Cardless trial. Body `{ planId }`.                                              |
| `POST /create-order` / `POST /verify-order`               | One-time payment                                                                |
| `POST /create-subscription` / `POST /verify-subscription` | AutoPay mandate                                                                 |

**`formatCurrentSubscriptionSummary` fields:** `status`, `inGrace`, `plan`, `planName`, `billingCycle`, `planSource`, `moneyReceived`, `planActivatedAt`, `periodStart`, `periodEnd`, `graceEndsAt`, **`graceDaysOverdue`**, `autopayStatus`, `autopayMethod`, `hasMandate`, `cancelRequestedAt`. With no subscription it returns `status: "NONE"`, `inGrace: false`, nulls, `autopayStatus: "NOT_APPLICABLE"`, `hasMandate: false`, `graceDaysOverdue: 0`.

### 11.2 Billing (`/tenant/billing`)

`GET /overview` (includes the `subscription` summary above), `GET /details`, `GET /invoices`, `GET /payments`, invoice downloads. `POST /cancel-autopay` (`POST /cancel` is an alias), `POST /pause`, `POST /resume`.

- **Pause, resume and cancel are webhook-confirmed.** They return `pending: true`, and the real state changes when Razorpay's event arrives. The confirmation emails are sent from the webhook.
- Pausing AutoPay never extends or pauses the plan. Cancel sets the mandate to cancel at the cycle end. The plan runs to its end date.
- Removed: `/reactivate`, `/schedule-change`. Recreating a mandate is a new purchase.
- A mandate cancelled or never active cannot be resumed.
- List endpoints return shaped rows, not raw ones. Invoice GET no longer creates invoices.

### 11.3 Checkout and verify contract

1. **Create:** the server records a `SubscriptionIntent` (product, plan or add-on, cycle, quantity, `expectedAmount` in GST-inclusive paise) and then calls Razorpay. The client **no longer sends trusted** amounts or quantities.
2. **Verify** (plans and add-ons share the shape). Order:
   - HMAC signature check. Order signature is `HMAC_SHA256(order_id|payment_id)`. Subscription signature is `HMAC_SHA256(payment_id|subscription_id)`. A bad signature writes nothing.
   - Own-intent check.
   - Fetch the payment from Razorpay (failure → 502 `PAYMENT_PROVIDER_ERROR`).
   - Order id match (`PAYMENT_ORDER_MISMATCH`).
   - `assertPaymentCaptured`. If the payment is not yet captured, the response is `pending: true`.
   - `fulfillPayment`.
3. **Response:** `success`, `pending`, `kind` (FULFILLED / RECORDED / HANDLED / TRIAL), `activated`, `alreadyHandled`, `paymentId`, `invoiceNumber`, `flag`. The three outcomes are **pending**, **held for review** (`flag` in `CHARGE_AFTER_BLOCK`, `NO_INTENT`, `AMOUNT_MISMATCH`, which never activate), and **activated**. `PLAN_ARCHIVED` is an informational flag that still activates.
4. If the browser tab closes, the webhook and the 15-minute reconcile job still fulfill the payment.
5. Gateway errors return generic codes (`ORDER_CREATE_FAILED`, `SUBSCRIPTION_CREATE_FAILED`, `GATEWAY_ERROR`).

### 11.4 Tenant add-ons (`/tenant/billing/addons`)

| Route                                                                                        | Class           |
| -------------------------------------------------------------------------------------------- | --------------- |
| `GET /available`, `GET /mine`, `POST /verify`, `POST /:id/cancel-autopay`, `POST /:id/pause` | BILLING_ALLOWED |
| `POST /purchase`, `POST /:id/resume`                                                         | FULL_APP        |

- **Purchase gate (all add-ons including top-ups):** allowed only when the account is operational **and** the effective subscription state is exactly **ACTIVE**.
  - Subscription BLOCKED → 403 `SUBSCRIPTION_BLOCKED`.
  - TRIALING, GRACE, EXPIRED, NONE → 400 `BASE_PLAN_REQUIRED` (distinct messages).
  - Blocked or deleted account → the access code.
  - Allowing trialing is a one-line change, not done.
- `purchaseAddOnSchema`: `{ addOnId, quantity (1..100, default 1), autoPay (default false) }`.
- `/available` items include `unavailableReason` (code), `unavailableMessage` and `requiresBasePlan: true`. `/mine` items carry `effectiveStatus`, which is EXPIRED once `expiresAt` passes even if the stored status is still ACTIVE.
- Pause and resume are refused on a non-ACTIVE add-on (409 `ADDON_NOT_ACTIVE`) and while `cancelRequestedAt` is set (409 `AUTOPAY_CANCELLING`).
- Cancel sets AutoPay to CANCELLED, and the add-on stays ACTIVE until its end date.
- **Top-up credits** (`TenantCreditPool`) never expire and survive base expiry.
- **Add-ons depend on a base plan:** when the base goes EXPIRED, add-on mandates are cancelled at cycle end and nothing renews. When the account is blocked or deleted, they are cancelled immediately.
- A recurring add-on renewal sets `quantity` to the latest payment's quantity.

---

## 12. Money internals

### 12.1 Models

- **`Payment`:** one row per attempt. Required `tenantId`, `planName`, `baseAmount`, `gstAmount`, `totalAmount` (paise). Defaults: `purchaseType PLAN`, `quantity 1`, `source ONLINE`, `status CREATED`, `gstPercent 18`, `refundedAmount 0`, `currency INR`. Optional links: `planId`, `addOnId`, `intentId`, `razorpayOrderId`, `razorpayPaymentId` (unique), `razorpaySubscriptionId`, offline fields, `recordedBy`, failure fields, `flag`, `flagNote`, `paidAt`, `refundedAt`.
- **`SubscriptionIntent`:** the server's record of what was asked for. There is no `razorpayOrderId` column. The link is `Payment.intentId` plus `Payment.razorpayOrderId`.
- **`RazorpayCancelTask`:** queued mandate cancels with retry (max 8 attempts, backoff 1, 5, 15, 60, 180, 360, 720 minutes, `GAVE_UP` afterwards).
- **`TenantCreditPool`**, **`TrialEmailRegistry`** (canonical email: lowercase, `+tag` stripped, Gmail dots stripped, googlemail → gmail).

### 12.2 `fulfillPayment`

One idempotent transaction covers plan orders, add-ons, top-ups, AutoPay charges and offline assignment. It creates the Payment, an invoice and the activation together. Duplicate events produce **one payment and one invoice**. It returns `kind` of FULFILLED, RECORDED, HANDLED or TRIAL.

Record-only cases (no activation):

| Case                                            | Flag                              |
| ----------------------------------------------- | --------------------------------- |
| Tenant BLOCKED or DELETED                       | `CHARGE_AFTER_BLOCK` (no invoice) |
| Onboarding PENDING                              | `NO_INTENT`                       |
| No intent and no prior payment                  | `NO_INTENT`                       |
| Duplicate on an already-fulfilled intent        | `NO_INTENT`                       |
| Amount differs from the intent (except offline) | `AMOUNT_MISMATCH`                 |

Other behaviour:

- A plan archived after the intent was created still fulfills, with the `PLAN_ARCHIVED` flag.
- An intent in CANCELLED or EXPIRED whose money arrived is fulfilled normally.
- A one-time order with a live mandate stacks the cycle. A new mandate cancels the old one via `RazorpayCancelTask`.
- Buying a plan while BLOCKED-subscription returns the tenant to ACTIVE.

### 12.3 Webhook (`razorpay.webhook.controller.js`)

- Needs the raw body (`req.rawBody`, captured when the URL contains "webhook" or "auth-events"). Timing-safe HMAC with `RAZORPAY_WEBHOOK_SECRET`.
- Deduped through `WebhookEvent` (`provider = "RAZORPAY_PLATFORM"`, unique on provider and event id).
- Events handled: `subscription.authenticated / activated / charged / halted / paused / resumed / cancelled / completed`, `order.paid`, `payment.failed`, `refund.created / processed`.
- `subscription.charged` → `fulfillPayment(source: "AUTOPAY")`. `halted` → AutoPay FAILED plus an email. Mandate status is written only here.
- Refunds: `payments.fetch` returns the authoritative `amount_refunded`. Payment becomes REFUNDED or PARTIALLY_REFUNDED, a super-admin `payment_refunded` notification is raised, and **access is not auto-terminated**.

### 12.4 Reconcile job

Runs every 15 minutes (`reconcilePendingMoney`). It re-checks unfinished payments from the last 14 days, oldest first, fulfills the ones Razorpay shows as paid, marks FAILED the ones unpaid for more than a day, and expires stale PENDING intents. Payments older than the window are reported (`olderThanWindow`) for manual review. It **replaced** the old "mark stale PENDING as FAILED" sweep.

### 12.5 Invoices

- Numbering `INV-{FY}-{TIME}{RAND}`. Invoices carry a bill-to and tax snapshot taken at issue time.
- Autopay invoices currently **double-count GST**. This is a known defect pending the accountant's decision, along with GST type, inclusive vs exclusive, and invoice retention.
- Admin offline payments produce an invoice and an invoice email.

### 12.6 Period computation and grace debt

`computeActivationPeriod` decides when the new period starts.

| Payment lands                                                         | New period                                                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Before period end (on time)                                           | Starts at the old period end                                                                |
| Inside grace, price paid greater than old price (any plan, any cycle) | Starts **today** (overdue days forgiven)                                                    |
| Inside grace, same or smaller price                                   | Starts at the old period end (overdue days deducted). If that leaves no time, starts today. |
| After grace (EXPIRED), trial, blocked or none                         | Starts today, no debt                                                                       |

- "Price" is the **list price in paise before GST** for the new plan and cycle against the current plan and cycle, compared as raw numbers (`isPriceIncrease`). Monthly → annual of the same plan counts as an increase and is forgiven.
- No debt is stored. `graceDebtDays` and `graceDebtPlanPrice` are unused columns. Some admin readers still show them (0 and null).
- Fulfilled results and audit details carry `graceDaysDeducted` and `graceDaysForgiven`.
- **Admin assign:** `graceDebt: "FORGIVE"` (default) treats the typed end date as final. `"DEDUCT"` subtracts `ceil(now − oldPeriodEnd)` days from the typed end date. It only applies when the subscription is ACTIVE and in grace at that moment (otherwise it is ignored). It is refused when there is no end date or the result would be in the past.
- `graceDaysOverdue` is exposed on both the tenant billing summary and the admin subscription object so a client can compute "Ends 28 Jan, 4 overdue days deducted" itself. There is no preview endpoint.

---

## 13. Enterprise leads

**Tenant routes** (mounted at both `/sradmin/register/enterprise-lead` and `/tenant/register/enterprise-lead`, with `authenticate, requireOnboarding`):

- `GET /` returns the tenant's latest lead or null.
- `POST /` submits.
- `POST /reset` withdraws the open lead.

**Admin routes** (`/sradmin/admin/enterprise-leads`, `authenticate, requireSRAdmin`):

- `GET /` (filters: `status`, `company_size`, `timeline`, `search`; limit 1..100)
- `GET /:id`
- `PATCH /:id/status` with `{ status, note? }`
- `PATCH /:id/notes` with `{ internal_notes }` (max 5000)
- `POST /:id/activate`

There is **no delete**.

**State machine:** `pending → contacted → negotiating → converted`, plus `rejected` and `withdrawn`.

- Admin moves forward one step at a time, or to `rejected` from any open state.
- `converted` only via activation. `converted`, `rejected` and `withdrawn` are final.
- One open lead per tenant (409 `LEAD_ALREADY_OPEN`).
- The tenant's "choose a different plan" (`/reset`) sets the open lead to `withdrawn`.
- Every transition is recorded in the lead's own `history`. There is no audit enum.

**Submit:**

- Needs onboarding ONBOARDING with `onboardingStep >= 5`, and refuses COMPLETED. It no longer writes `onboardingStep 6`.
- `estimatedUsers` is an integer 1..1,000,000. The email is trimmed and lowercased. Validation errors come as `errors: [{ field, message }]`.
- Returns 201 `{ success, message, status: "pending", data }`.
- Emails are sent after commit (lead confirmation to the tenant, notification to `ADMIN_ALERT_EMAIL || SES_FROM_EMAIL`).

**Withdraw** returns `{ success, message, data: { withdrawn, lead, tenant } }` with `tenant = { id, onboardingStatus, onboardingStep }`. It is a no-op if nothing is open, and refused during a live activation claim.

**Activate:**

- The body is the admin assign-plan body.
- Allowed from `contacted` or `negotiating`.
- Goes through `assignPlanService`.
- Uses a claim with a 5-minute TTL, reusing `activatedAt` and `activatedByAdminId`. The claim is released if assign throws.
- On success the lead becomes `converted` and returns `{ lead, assignment }`. An activation email is sent.
- If the lead update itself fails: 409 `LEAD_RECORD_NOT_UPDATED` ("Do not activate again").

**Views:**

- The admin lead carries `allowed: { statuses, canActivate }` and a small tenant summary (`id, tenantName, firstName, lastName, email, createdAt, onboardingStatus, accountStatus, subscriptionStatus, currentPlan, planPeriodEnd`). `history` appears only in the detail view.
- The tenant's own view hides internal notes and history.
- List order is `status asc, createdAt desc, id asc`.

**Error codes:** `LEAD_NOT_FOUND` (404), `TENANT_NOT_FOUND`, `ONBOARDING_COMPLETE`, `ONBOARDING_STEP_REQUIRED`, `LEAD_ALREADY_OPEN`, `LEAD_BEING_ACTIVATED`, `ILLEGAL_LEAD_TRANSITION`, `LEAD_CHANGED`, `LEAD_ALREADY_CONVERTED`, `LEAD_NOT_ACTIVATABLE`, `LEAD_RECORD_NOT_UPDATED` (all 409 except not-found).

---

## 14. Background jobs and message gating

### 14.1 Schedule (UTC, each guarded against overlap)

| When         | Job                                                                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 00:05        | Expiry aging: persists EXPIRED (skips BLOCKED and DELETED), sets retention dates, kicks Razorpay cancel, sends the expired email, expires add-ons (add-ons with an ENABLED mandate get a 24 h buffer) |
| 01:40        | Stale-signup sweep (day-5 warning, purge after warning)                                                                                                                                               |
| 02:00        | Data deletion: 7-day and 2-day warnings, retention purge, erase retry, soft-deleted media purge                                                                                                       |
| 03:00        | Webhook event cleanup: 90 days for `RAZORPAY`, 7 days for other providers                                                                                                                             |
| 03:30        | Audit cleanup: non-billing rows older than `nonBillingAuditRetentionMonths` (12). Billing rows and `SYSTEM_CLEANUP` rows are kept forever.                                                            |
| 03:50        | Dead-session cleanup (30-day retention)                                                                                                                                                               |
| 08:00        | Expiry reminders (paid at 15, 7, 3, 1 days; trial at 3 and 1; grace at 2 and 1). Once per period, skipped for blocked and deleted tenants.                                                            |
| Hourly :10   | PENDING purge                                                                                                                                                                                         |
| Every 5 min  | Razorpay cancel retry                                                                                                                                                                                 |
| Every 15 min | Reconcile                                                                                                                                                                                             |

- The grace-started email goes once per period. With AutoPay ENABLED it waits 24 h after the period end.
- The 7-day deletion warning is skipped when `dataDeletionDate − planPeriodEnd <= 8 days`. The 2-day warning is always sent.
- Purges send `trialDeleted` (never paid) or `systemDeletionConfirmation` (paid).
- Expiry itself writes no audit row.
- No "account blocked" email is sent on expiry.

### 14.2 Inbound messages (by tenant mode)

`getTenantMode` returns `FULL`, `STORE_ONLY` or false (5 s cache).

| Tenant situation                                                                            | Inbound handling                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trialing, active, grace, subscription BLOCKED before paid-through                           | **FULL.** Everything runs.                                                                                                                                                                  |
| **EXPIRED** subscription                                                                    | **STORE_ONLY.** Contact, media, conversation and message are saved. **No** notifications, sockets, push, flows, Zoho, Woo handlers, orders or call-permission replies. Media is downloaded. |
| Account BLOCKED or DELETED; subscription BLOCKED past paid-through; NONE; unfinished signup | **Dropped** quietly. Meta and Woo webhooks still answer 200.                                                                                                                                |

- A retry never saves the same message twice. A message from a blocked contact is dropped. Template approval status is always saved. Call events are processed only for FULL tenants.
- **Woo signed endpoints** return a single 401 `"Invalid webhook request"` for any bad request. A signed request from a non-operational tenant returns 200 `{ accepted: false, reason: "not_available" }`.

### 14.3 Outbound

- `assertTenantCanSend` guards `sendMessageService`, `sendMediaMessageService` and `sendTemplateMessageService`. Only `canUseApp` tenants may send. The refusal is a plain Error with `code` (default `ACCOUNT_NOT_OPERATIONAL`) and `statusCode: 403`.
- Broadcasts: a non-FULL tenant's recipients are closed FAILED with `errorMessage: "Account not available"`, and the campaign is closed.
- Email worker has **no gate**, so block, expiry and deletion notices still reach blocked and deleted tenants.
- FULL-only background work: Zoho sync, watch renewal and stale tasks, Shopify reorder and win-back scans, Woo low-stock and daily-summary alerts, and queue routing when a job carries a `tenantId`.

---

## 15. Emails sent by the backend

Account blocked, subscription blocked and unblocked (with reason and paid-through date), status update (also used for plan migration with a note), invoice, subscription expired, expiry reminders, trial expiring, grace period started and ending, trial deleted, data-deletion warning, system deletion confirmation, stale-signup warning, verification OTP, password reset, temp password, add-on purchased, subscription extended, enterprise lead confirmation, notification and activation, template status. Templates use the blue theme `#2563EB` and no emojis.

---

## 16. Audit log

- `AuditLog`: `actorId`, `actorType` (`SUPER_ADMIN`, `TENANT`, `USER`, `CONTACT`, `SYSTEM`), `actorName`, `actorEmail` (required, non-null), `action`, `module`, `description`, optional target, IP, user agent, `metadata`, and `tenantId` (SetNull).
- `AuditModule`: AUTH, TENANT, USER, BILLING, TICKET, SYSTEM, CONVERSATIONS, SETTINGS, INTEGRATIONS, SECURITY.
- The `SYSTEM` actor is `{ id: "SYSTEM", type: "SYSTEM", name: "Automated System", email: "system@platform.internal" }`.
- **Fixed during the final drop:** rows from `fulfillPayment`, the webhook and reconcile were never saved because the actor email was null. They are now saved.
- A paid admin assign records `actorType SUPER_ADMIN` and the admin's id and email.
- Audit writes swallow errors. A failed audit write never fails the action.
- A PENDING purge audit uses `tenantId: null` with the id in `metadata`.

---

## 17. Platform settings (`PlatformSettings`)

| Setting                          | Default              |
| -------------------------------- | -------------------- |
| `defaultGraceDays`               | 7                    |
| `trialRetentionDays`             | 7                    |
| `paidRetentionDays`              | 90                   |
| `defaultTrialDays`               | 14                   |
| `pendingTimeLimitHours`          | 24                   |
| `staleOnboardingDays`            | 7                    |
| `staleOnboardingWarnDays`        | 5                    |
| `tempPasswordValidityDays`       | 7                    |
| `postUnblockRetentionDays`       | 7                    |
| `nonBillingAuditRetentionMonths` | 12 (no API edits it) |

Values are cached for 15 s. Both settings services invalidate the cache on save.

---

## 18. Decisions log (condensed)

**Design §16:** D1 admin-created tenants start unverified. D2 admin edit cannot change username or email. D3 assign replaces a subscription block. D4 admin can deactivate and reactivate agents (seat limit on reactivate). D5 extend works on BLOCKED without unblocking. D6 scheduled plan change dropped. D7 deleted login is generic. D8 block needs an end date.

**Implementation:** D9 PENDING timer restarts on login. D10 username changeable until COMPLETED. D11 signup 409 and resume rule. D12 username frozen for admin-created. D13 agent set-username and old Google route removed. D14 forced-change allows only `/me` and change-password. D15 legacy setup gate unchanged. D16 agents never get billing or setup routes. D17 tickets FULL_APP. D18 add-on routes per-route class. D19 leads keep `requireOnboarding`. D21 two-phase delete. D22 owner types agent temp password. D23 strict admin edit. D24 agent reactivate needs an operational plan. D25 delete wipes integrations and merchant secrets. D26 tenant-side agent update rules. D27 deleted excluded from lists. D28 strict admin queries. D29 "expiring" definition. D30 detail is lean. D31 delete confirmation. D32 merchant credentials wiped. **D33** `trialRequiresCard` removed from the API. **D34** entitlements frozen like price.

**Money (P):** P1 one product, one intent, one payment, one invoice. P2 upgrade/downgrade UI parked. P3 buying while trialing forfeits trial days. P4 every trial cardless and MONTHLY. P5 invoice number format. P6 charge after block is recorded, not activated. P7 refunds notify and do not terminate. P8 archived-after-intent flag. P9 add-ons go through fulfillment. P10 `/cancel` aliases `/cancel-autopay`. P11 stacking and replacing mandates. P12 failure records kept.

**Plans (M/Q):** M1 deprecated plan renewals allowed for ACTIVE and in-grace holders. M2 archive requires deprecate. M3 trialing not migrated. M4 INACTIVE labelled "Deprecated". M5 migrate reuses `statusUpdate`. Q1–Q6 as in §8.

---

## 19. Known quirks the client will encounter

1. **Purchase-gate errors put the code under `errors`**, not `code`. This affects plan purchase (`assertPlanPurchasable`), intent creation (for example `INVALID_BILLING_CYCLE`) and the add-on gate.
2. `PLAN_NOT_PURCHASABLE` is defined but never thrown.
3. **Parked webhook defects:**
   - A batched Meta webhook processes only its first message or status.
   - A failed image or audio download saves a "[Image - download failed]" message and loses the media.
   - The WooCommerce **order** webhook has no signature check and trusts `?tenantId=`.
4. `HIDDEN_LINK_ONLY` plans are listed to every tenant.
5. A BLOCKED-in-period subscriber does not stop a plan from being archived.
6. There is no row lock on plans or add-ons. A checkout during an edit hits `AMOUNT_MISMATCH` (recorded and flagged, never silently activated).
7. An old-mandate charge landing between a migrate or assign and the Razorpay cancel could extend the new plan at the old amount (rare, not tested).
8. `migratePlanService` has its own `meta` for `fulfillPayment`. Its audit row's actor may still show SYSTEM. This was **not checked**.
9. A tenant withdraw landing just before an admin's lead-activation claim can still be followed by the assign (rare).
10. Calls stored under an old phone id or `"unknown"` remain after a tenant is deleted.
11. `onboardingStepSchema` allows steps up to 7, while the service enforces 4..5.
12. The background gate ignores `mustChangePassword`. A blocked tenant's broadcast campaign closes FAILED and still creates a completion notification. A `shopify-order` queue job carries no `tenantId`, so the queue gate cannot cover it.
13. Dev-data only: some subscriptions sit on old 3× / 12× fallback prices, and some add-on rows were saved in rupees.
14. `graceDebtDays` and `graceDebtPlanPrice` are unused. Admin revenue and tenant services still read them for display (they show 0 and null).
15. **State of the existing frontends:**

- Admin-web calls `/admin/...` with PATCH, while the backend mounts `/sradmin/...` with POST and PUT.
- Tenant-web has about 14 files that read the old status vocabulary.
- Admin-web has no UI field for `nonBillingAuditRetentionMonths`.

---

## 20. Verification status (be honest about gaps)

**Built and verified drop by drop** with throwaway-row scripts:

- Schema and `lib/access`.
- Auth and guards, including both agent stacks.
- Admin Tenants API.
- Fulfillment and webhook logic.
- Admin subscriptions, plans and add-ons, including the lifecycle locks.
- Sessions.
- Deletion (partly via legacy exports).
- Every B8 job.
- Tenant add-ons (against an empty add-on table).
- Enterprise leads.
- The grace-debt rule, `graceDaysOverdue` and the audit actor fixes.

**Never exercised against real rows or the real HTTP and Razorpay paths (final B10 skipped):**

- Acceptance scenarios 3 to 7 and 19: trial end, UPI with the tab closed, forged plan id, grace to expired, paused AutoPay, duplicate webhooks.
- Scenario 16 under concurrent real logins.
- Block and force logout killing live sockets.
- Store-only inbound end to end with a real expired tenant.
- Real add-on purchase, verify and cancel.
- Add-on expiry with real rows and the 24 h buffer vs entitlement resolution.
- Real `assignPlanService` success from a lead activation (paid and no-expiry), including a possible duplicate email to the tenant.
- SYSTEM-actor `archiveCustomPlansForTenant` with a CUSTOM plan fixture.
- The broadcast and queue gates with real rows.
- Cancel retry with a real `RazorpayCancelTask`.
- The dev server boot of the new jobs.
- All Razorpay calls (no Razorpay was called in any verification).
- The migrate-plan old-mandate race.

Treat these as the backend half of the final frontend acceptance pass. No live testing or deployment has happened. The dev server has never been started on the finished backend.

---

## 21. Cutover notes (not for now)

- Write a production backfill migration. **Do not run the dev-generated migration on production.** Include the B6 drops (`pendingPlanId`, `pendingPlan`, `pendingBillingCycle`, one index, `pendingSubscriptions`, six audit enum values, preceded by an audit-row check) and the `withdrawn` enum value for `EnterpriseLeadStatus`.
- Back-fill NULL `username` on legacy tenants and agents.
- Handle live `rzp_live_` mandates. Rotate default passwords.
- Confirm production runs `NODE_ENV=production` (the OTP `0000` bypass depends on it).
- All pre-deploy tokens lack `sid` and are rejected, so every user logs in once. Old `-user` reset links stop working.
- Set `RAZORPAY_WEBHOOK_SECRET` and optionally `ADMIN_ALERT_EMAIL`.
- Reconcile has never run in production, so watch its first runs.
- Drop the orphaned `passwordReset` table. Docker, port and nginx hardening. Deploy order: build backend, then `migrate deploy`.
- Old seed files must not be run on the new schema.

---

**Items I could not reproduce from memory** and which the frontend AI should read from source if needed:

- The exact request bodies for tenant create and list.
- The exact bodies for tenant `create-order` and `create-subscription`.
- The tenant plans mount prefix.
- The exact auth URLs.
- The full verdict-to-route-class table inside `checkRoute`.

All of these live in the module files named above.
