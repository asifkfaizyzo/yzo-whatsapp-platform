<!-- zDocs/TENANT_STATUS_DESIGN.md (do not remove this comment) -->

# Tenant Status System: Design Document

Status: **proposed, awaiting approval to plan implementation.**
Source of truth: the boss's Tenant Status spec plus the decisions recorded in this conversation. The old system was not used to decide behaviour.

## 0. Scope

**In scope**
- The five status axes (onboarding, account, subscription, AutoPay, payment) and the add-on and agent-activity statuses.
- Tenant login and access rules, for the tenant owner and agents.
- Admin Tenants page (list, filters, stats, actions, detail drawer, create form).
- Admin subscription actions and the Plans module.
- Background jobs that age, purge and gate tenants.
- The matching tenant-web changes (planned after backend approval).

**Out of scope or parked**
- Mobile app code and routes (another developer). Existing agent and owner auth URLs, methods, request bodies and response shapes stay unchanged. Changes behind them are additive only.
- Accountant decisions: invoice numbering, CGST/SGST vs IGST, GST inclusive vs exclusive, and invoice and billing-audit retention period.
- A central "send to Meta" function, merchant-webhook dedupe, Cloudflare, Docker and port hardening, prod cutover and housecleaning (live mandates, prod DB wipe, password rotation).
- Moving the merchant gateway fields out of `TenantSubscription` (optional last phase).
- Upgrade/downgrade UI and the over-limit-agents guard (a later module).

## 1. Design principles

1. **Independence.** Each axis has its own writer. A change in one axis changes another only through the explicit allow-list in §6.
2. **One access decision.** `evaluateAccess(tenant)` is the only place that decides what a tenant can do. HTTP middleware, workers, crons, sockets and webhooks all call it.
3. **Dates decide, crons tidy.** Access is computed from dates, so a late or missed cron never leaves wrong access. Crons only persist what the dates already imply and do cleanup.
4. **Razorpay owns money facts.** Only Razorpay webhooks write AutoPay and Payment status. Clients never write them, and neither does a cron guessing.
5. **Server state only.** The UI renders what the server returns. After any money or onboarding action it refetches and shows "processing" until the server confirms.
6. **DB first, then Razorpay.** We record intent, call Razorpay, then the webhook confirms. A cancel that fails is surfaced and retried, never silently ignored.
7. **No hidden coupling.** Failed payments, paused or cancelled AutoPay, and expiry never change account or onboarding status.

## 2. The status model

| Axis | Stored as | Values | Written by | Meaning |
|---|---|---|---|---|
| Onboarding | `onboardingStatus` | PENDING, ONBOARDING, COMPLETED | System only | How far the tenant got in first-time setup |
| Account | `accountStatus` | ACTIVE, BLOCKED, DELETED | Admin / System | Whether anyone can log in at all |
| Subscription | `subscriptionStatus` + dates | NONE, TRIALING, ACTIVE, BLOCKED, EXPIRED, GRACE_PERIOD (derived) | Admin / System | Whether they can use the app |
| AutoPay | `autopayStatus` | PENDING, ENABLED, PAUSED, FAILED, CANCELLED, NOT_APPLICABLE | Razorpay webhooks only | State of the recurring mandate |
| Payment | `Payment.status` | CREATED, PENDING, AUTHORIZED, CAPTURED, FAILED, REFUNDED, PARTIALLY_REFUNDED, CANCELLED | Razorpay webhooks only | One row per payment attempt |
| Add-on | `TenantAddOn.status` | ACTIVE, EXPIRED, REVOKED | System / Admin | A purchased or granted extra feature |
| Agent activity | `User.isActive` | active / inactive | Tenant (admin may also troubleshoot) | Whether an agent counts as a seat |

There is no INACTIVE account status, no APPROVED status, and no "pending approval". Valid combinations include COMPLETED + EXPIRED, account ACTIVE + subscription BLOCKED, subscription ACTIVE + AutoPay PAUSED, and account BLOCKED + subscription ACTIVE.

### 2.1 Onboarding

| Value | Meaning | Entered when | Leaves when |
|---|---|---|---|
| PENDING | Self-signup step 1 done; username or password still missing. Temporary. | Self-signup (email verified, step 1) | Username and password both exist → ONBOARDING. Auto-deleted after the PENDING time limit. |
| ONBOARDING | Credentials exist, no plan activated yet | Credentials completed (self-signup), or the admin creates the tenant | The first subscription activates → COMPLETED |
| COMPLETED | A first subscription was successfully activated. Permanent. | See §2.1.1 | Never reverts |

- Admin-created tenants skip PENDING.
- The profile wizard (company details, phone and so on) is **not** an onboarding status. Its completeness is tracked separately and gates only profile-dependent features.
- `onboardingStep` survives only as a UI "resume here" pointer. It never decides status, and the server rejects step jumps.

#### 2.1.1 What counts as "first subscription successfully activated"

| Path | Trigger |
|---|---|
| Free trial, no card | Trial started |
| Paid plan | Payment CAPTURED and subscription activated |
| Free trial with card | Mandate authorized and trial activated |
| Admin-assigned plan (including one with no payment) | Assignment succeeded |
| Enterprise | Admin approves the request and assigns a custom plan |

### 2.2 Account

| Value | Login (owner) | Login (agents) | Effects |
|---|---|---|---|
| ACTIVE | Allowed, subject to §4 | Allowed, subject to §4 | None |
| BLOCKED | No | No | All sessions revoked immediately. Sockets disconnected. Razorpay plan and add-on mandates cancelled. Outbound sends and automations stop. Inbound is acknowledged and dropped. Never auto-purged. |
| DELETED | No | No | Final, with no restore endpoint. See §7.8. |

- A block records `blockedAt`, `blockedBy` and a required `blockedReason` on the tenant row, plus an audit entry.
- Unblock returns the account to ACTIVE. It does **not** restore a cancelled mandate (§2.4).
- Last login: `lastLoginAt` (null means never logged in), written on every successful login for tenant and agent.

### 2.3 Subscription

| Value | Meaning | Access |
|---|---|---|
| NONE | No plan. Default during ONBOARDING. | Onboarding screens only |
| TRIALING | On a plan's free trial | Full |
| ACTIVE | Current paid period | Full |
| GRACE_PERIOD (derived) | Period ended unpaid, grace window open | Full |
| BLOCKED | Admin stopped renewals on this plan | Full until the paid-through date, then billing only |
| EXPIRED | Validity ended, grace over | Login and billing (owner only). No app. |

**Stored fields:** status, `planPeriodStart`, `planPeriodEnd` (paid-through date), `graceEndsAt`, a per-tenant grace-days override, plan source (self-serve vs admin-assigned), a "money received" fact, `cancelRequestedAt`, and the grace-debt fields (§3.4).

**Grace is derived, not a status the admin sets.**
- It runs from the period end to `graceEndsAt`.
- `graceEndsAt` is written when the period end is written: period end plus effective grace days. Effective grace days = per-tenant override, else the global setting (default 7).
- Trials get no grace.
- The admin can only lengthen `graceEndsAt`, never shorten it.
- A cron flips the stored status to EXPIRED after `graceEndsAt`, but access already follows the dates.

**BLOCKED, precisely.**
- It is the only status that means "the admin stopped this". Payment failures never produce it.
- It stops AutoPay (the mandate is cancelled) and refuses further payments on that plan.
- The tenant keeps full use until the paid-through date, then falls to billing-only.
- The tenant may pay for a *different eligible plan*, which makes the subscription ACTIVE on that plan.
- Unblock returns the status to ACTIVE if now is inside the paid period, otherwise EXPIRED. The cancelled mandate is not restored.
- To stop a tenant at a particular moment, the admin blocks the *account*, not the subscription.

### 2.4 AutoPay

| Value | Meaning |
|---|---|
| NOT_APPLICABLE | No mandate involved (trial without card, offline, admin-assigned) |
| PENDING | Mandate created, not yet authorized |
| ENABLED | Authorized and running |
| PAUSED | Paused by the tenant. **Does not extend the plan and does not affect access.** |
| FAILED | Razorpay gave up (halted) |
| CANCELLED | Cancelled by the tenant, or by us on block or delete |

- It changes only when the Razorpay webhook arrives, never when we merely request an action.
- The tenant's "Cancel AutoPay" requests a cycle-end cancel. The plan stays ACTIVE until period end, then grace, then EXPIRED.
- Cancel is irreversible in Razorpay, so the tenant creates a fresh AutoPay at the next payment (the UI says so).
- `halted` sets AutoPay FAILED and sends an email. It does not touch the subscription. Aging happens through the dates.

### 2.5 Payment

- One row per attempt, with real columns (Razorpay order, payment and subscription IDs, amount in integer paise, purchase type PLAN/ADDON/TOPUP, source ONLINE/AUTOPAY/OFFLINE, status).
- A failed attempt does not expire anything.
- **Admin-assigned plans with no money create no Payment row.** The assignment is audit-logged. If the admin records "payment received", a Payment row with source OFFLINE is created (method, reference, amount) along with an invoice.
- Only Razorpay events set status. Our own cron never marks a payment FAILED. A reconcile job fetches real status from Razorpay instead.
- Partial refunds map to PARTIALLY_REFUNDED.

### 2.6 Add-ons (our own platform billing)

| Rule | Detail |
|---|---|
| Purchase gate | Only when account ACTIVE and subscription ACTIVE (not trialing, grace, blocked or expired) |
| Dependency | Unusable without an operational base plan, including during EXPIRED |
| Days | Never pause while the base is expired |
| Cancel | AutoPay CANCELLED, add-on stays ACTIVE until its end date |
| Base goes EXPIRED | Add-on mandates are cancelled at cycle end. Current days run out and nothing is renewed. |
| Account BLOCKED or DELETED | Add-on mandates cancelled immediately |
| Top-up credits | `TenantCreditPool` never expires and survives base expiry |
| Admin grant | Source = admin grant, no payment. Refused when subscription is NONE, allowed during TRIALING. |
| Display | Add-on statuses appear only in the detail drawer. The table shows the main plan status. |

### 2.7 Agents (users)

- Username is **mandatory** at creation (after the DB reset the column is required).
- Agents exist only after the tenant is COMPLETED.
- Creation is unlimited, but only ACTIVE agents count against the plan's seat limit. The owner is free.
- Agent creation uses the temp-password flow. No tokens are returned at creation.
- A tenant's block, delete or expiry affects agents as in §4.

## 3. Plans module

### 3.1 Plan status

| Status | Meaning | Assignable / purchasable | Existing subscribers |
|---|---|---|---|
| ACTIVE | Live | Yes | Unaffected |
| INACTIVE | Reversible hide | No | Unaffected |
| ARCHIVED | "Removed". Irreversible. | No | BLOCKED subscribers keep resolving entitlements from it until their paid-through date |

- "Remove plan" means ARCHIVE. A real delete is allowed only if nothing ever referenced the plan.
- **Archive guard.** Refused while any subscription on the plan is TRIALING, ACTIVE-unblocked or in grace. The admin first bulk-blocks those subscriptions (reason required), then archives.
- A tenant's CUSTOM plan is archived automatically when that tenant is DELETED.
- Razorpay plan IDs are left alone on archive.

### 3.2 Rules

- **Types:** REGULAR, CUSTOM, PROMO. CUSTOM needs a target tenant, `ADMIN_ONLY` visibility and no trial. REGULAR and PROMO need `monthlyPrice > 0`.
- **`trialRequiresCard`** becomes settable (today the API cannot set it).
- **Price lock.** A price can be edited only while no live subscription or mandate references the plan. Otherwise create a new plan. The same rule applies to add-ons.
- **Price-change procedure:** block the affected subscriptions, create the new plan, and the tenant makes a new AutoPay. There is no mandate migration.
- **Assignable plans:** only ACTIVE ones.
- **Entitlement edits** still apply to current subscribers. The over-limit-agents risk is parked.

### 3.3 Admin assigns a plan (one form)

- Fields: plan, billing cycle, end date or explicit "no expiry", **Payment received? yes/no**, and if yes: method, reference, amount, paid date.
- No label "complimentary" anywhere.
- Both outcomes set the subscription to ACTIVE, onboarding to COMPLETED (first time only), and plan source to admin-assigned.
- Normal grace applies. Admin can set 0 per tenant. A priced custom plan can also be paid online.
- Assignment cancels a live mandate. It is refused for BLOCKED and DELETED accounts.

### 3.4 Grace-debt (kept)

- Days spent in grace are deducted from the next period.
- It is forgiven on an upgrade (new plan's monthly-equivalent price > the snapshot `graceDebtPlanPrice`), and deducted on same-price or downgrade.
- `graceDebtPlanPrice` is a snapshot at grace time.

## 4. The access decision

`evaluateAccess(tenant)` returns `canLogin`, `canUseApp`, `billingOnly`, `reason` and `code`. First matching row wins.

| # | Condition | Login | App | Billing | Agents |
|---|---|---|---|---|---|
| 1 | Account DELETED | No (generic "invalid credentials") | No | No | No |
| 2 | Account BLOCKED | No | No | No | No login, sessions killed |
| 3 | `mustChangePassword` | Restricted token | Change-password only | No | Same |
| 4 | Onboarding PENDING | Setup-only token | No | No | None exist |
| 5 | ONBOARDING (sub NONE) | Yes | Profile and plan selection | Select and pay | None exist |
| 6 | TRIALING, ACTIVE or in grace | Yes | Full | Yes | Full |
| 7 | Sub BLOCKED, before paid-through | Yes | Full | Yes | Full |
| 8 | Sub BLOCKED after paid-through, or EXPIRED | Yes | No | Owner only | Locked screen: "ask your account owner to renew" |

**Login-order rule.** The password is verified *before* any account state is revealed, so nobody can learn "this tenant is blocked" without the password. This applies to owner and agent login.

**Route classes** (declared per route, not per mount):

| Class | Meaning | Available in |
|---|---|---|
| PUBLIC | No auth | Always |
| AUTH_ONLY | Profile, logout, refresh, change-password | Rows 3–8 |
| BILLING_ALLOWED | Billing views, plan selection, payment | Rows 5–8 (agents excluded) |
| FULL_APP | Everything else | Rows 6–7 |

**Background actors** (workers, crons, socket handlers, push) call the same check. They never rely on Express middleware.

| State | Outbound sends and automations | Inbound messages |
|---|---|---|
| Account BLOCKED or DELETED | Stop | Acknowledged and dropped |
| EXPIRED (or sub BLOCKED past paid-through) | Stop | Stored only. No flows, auto-replies, Zoho sync or push. Media downloaded on arrival. |
| TRIALING, ACTIVE, GRACE | Run | Stored |
| Sub BLOCKED before paid-through | Run | Stored |

- Meta's WhatsApp webhook and the WooCommerce plugin webhooks always answer 200, even when dropping.
- An unknown tenant ID looks identical to a bad signature.
- Scheduled jobs (reminders, follow-ups) re-check state when they run, not only when queued.
- Our own system emails (billing, notices) still go to blocked and expired tenants.

## 5. State transition rules

### 5.1 Onboarding
| From | To | Trigger | Actor |
|---|---|---|---|
| (new, self) | PENDING | Signup step 1 | System |
| PENDING | ONBOARDING | Username and password set | System |
| (new, admin) | ONBOARDING | Admin creates the tenant | System |
| ONBOARDING | COMPLETED | First activation (§2.1.1) | System |
| PENDING | (deleted) | Time limit passed | Cron |

### 5.2 Account
| From | To | Trigger |
|---|---|---|
| ACTIVE | BLOCKED | Admin block (reason required) |
| BLOCKED | ACTIVE | Admin unblock |
| ACTIVE or BLOCKED | DELETED | Admin delete, or retention and stale-signup purge (never for BLOCKED) |

### 5.3 Subscription
| From | To | Trigger |
|---|---|---|
| NONE | TRIALING / ACTIVE | Trial start, payment captured, admin assign |
| TRIALING | ACTIVE | Card trial converts and charge captured |
| TRIALING | EXPIRED | Trial end (no grace) |
| ACTIVE | (grace, derived) | Period end passed with no renewal |
| ACTIVE / grace | ACTIVE | Renewal captured (new period anchored to the old period end if inside grace) |
| grace | EXPIRED | `graceEndsAt` passed |
| ACTIVE / TRIALING / grace | BLOCKED | Admin block |
| BLOCKED | ACTIVE or EXPIRED | Admin unblock (by date), or tenant pays for a different eligible plan |
| EXPIRED | ACTIVE / TRIALING | Admin assigns a plan, or tenant buys a plan |
| any | ACTIVE | Admin assigns a plan |

There is no admin pause, expire-now or reactivate. Reactivating an expired tenant means assigning a plan.

### 5.4 Add-on, AutoPay, Payment
These follow §2.4–2.6 and are driven by Razorpay events, expiry dates, or explicit admin grant and revoke.

## 6. Cross-axis allow-list (everything else is forbidden)

1. Plan activated → onboarding COMPLETED (first time only), subscription ACTIVE or TRIALING.
2. Payment CAPTURED (plan) → subscription ACTIVE and the period is set.
3. Razorpay subscription events → AutoPay status only.
4. Account block, account delete, subscription block → cancel Razorpay plan and add-on mandates. AutoPay changes later, by webhook.
5. Admin plan assignment → cancels a live mandate.
6. Base subscription EXPIRED → add-on mandates cancelled at cycle end.
7. Account DELETED → tenant's custom plan archived, trial registry written if COMPLETED.
8. A charge arriving for a blocked or deleted tenant → flag admins (`CHARGE_AFTER_BLOCK`) and offer a refund. It never reactivates anything.

## 7. Lifecycle flows

### 7.1 Self-signup
Email OTP verified → PENDING (time limit applies) → username and password → ONBOARDING → plan selection → COMPLETED on activation. No admin approval at any point.
- The plan page is reachable only after email verification, and `trial/start` also checks `emailVerified` on the server.
- Social login (Google/Facebook) stays. Google tokens must have `email_verified`.
- **Stale-signup purge:** ONBOARDING self-signups with no plan are purged after 7 days since last login (fallback: creation date). A warning email goes out on day 5. Admin-created tenants are exempt. BLOCKED are skipped.

### 7.2 Admin-created tenant
- Admin sets username (unique across Tenant and User), email, name, and either types a temp password or has the system generate one.
- Starts ONBOARDING, `isEmailVerified=false` **[D]**, source = admin, `mustChangePassword=true`.
- Email goes out after creation. The admin can reveal the temp password (SuperAdmin only, every reveal audit-logged).
- Temp password lasts 7 days, with an admin "Regenerate" button. A stored encrypted copy exists only while `mustChangePassword` is true and is wiped on change or expiry.
- First login gives a restricted token. Only change-password works (`PASSWORD_CHANGE_REQUIRED`). Changing the password clears the flag and ends other sessions. Forgot-password also clears it.
- Plan assignment is a separate step in a separate module, never part of the create form.

### 7.3 Free trial
- No card: trial starts, subscription TRIALING, AutoPay NOT_APPLICABLE, onboarding COMPLETED. No grace at trial end.
- With card: mandate authorized, first charge only after the trial, AutoPay PENDING then ENABLED.
- One trial per canonical email: lowercase, strip `+tag`, strip Gmail dots, map googlemail to gmail. Login still uses the real email. Custom domains and throwaway inboxes are accepted as unsolved.
- The registry is also written when a COMPLETED tenant is deleted.

### 7.4 Paid purchase
1. Server records intent (tenant, plan, cycle, quantity).
2. Razorpay order or subscription is created.
3. The webhook confirms. One fulfillment service compares Razorpay's plan, amount and quantity with the stored intent, creates the Payment row and invoice, and activates in a single transaction.

Closing the browser after paying no longer loses the tenant. A payment for a plan archived in the meantime is honored and flagged to admins.

### 7.5 Enterprise
- A lead is just a request record. Its status transitions are controlled, and withdrawing replaces deleting.
- Activation is the admin assigning a CUSTOM plan (§3.3), under the same guards.
- An existing paid tenant asking for Enterprise is a plan upgrade through the plans page (later).

### 7.6 Block and unblock account
Block (reason required): revoke all sessions, disconnect sockets, cancel plan and add-on mandates, gate background work, audit. The subscription status is untouched and ages normally by date. Unblock: account ACTIVE only. The mandate stays cancelled. If the tenant was blocked past an expiry, the purge date is the later of (expiry + retention days) and (unblock date + 7 days).

### 7.7 Block and unblock subscription
Block (reason required): mandates cancelled, further payments on that plan refused, access continues until paid-through. Unblock: §2.3.

### 7.8 Delete (admin, instant)
- Cancel Razorpay plan and add-on subscriptions (retry job if the cancel fails).
- Erase tenant content and the business details entered in onboarding.
- Soft-delete agents. Revoke sessions. Delete the WhatsApp, social and Zoho integration rows so Meta IDs are released.
- Release username, email and OAuth IDs. They are nulled on the live row, and originals are kept in a non-unique snapshot for audit.
- Keep payments, invoices and audit logs. Invoices carry a bill-to and tax snapshot, so they render without the live tenant.
- Keep only the canonical email hash for the trial rule.
- Hard-delete of billing rows is never done, except for PENDING tenants that have none.

### 7.9 Retention purge
EXPIRED tenants are purged after **7 days (trial-only)** or **90 days (anyone who paid or was admin-assigned)**. Both values are `PlatformSettings`. The purge goes through the same pipeline as §7.8 and ends in DELETED. The clock never applies to BLOCKED accounts.

### 7.10 Sessions
- One live session per user (owner and agents; SuperAdmin excluded). A new sign-in ends the previous one.
- The session record lives in Postgres, with Redis as a cache. The session ID travels in the access token, so a kick, block or password reset takes effect on the next request.
- Admin "Force logout" revokes the session, disconnects sockets and is audit-logged.
- Concurrent logins use a locked swap with a deterministic winner.
- The "signed in elsewhere" response uses the code `SESSION_REPLACED`.

## 8. Admin Tenants page

### 8.1 Table
Columns: Tenant (name, username, email) · Onboarding badge · Account badge · Plan + subscription badge (grace shown as "Grace until <date>") · AutoPay badge · Last login ("Never" if null) · Created.
Data comes from a server-paginated list. No client-side filtering or stats.

### 8.2 Filters (server-side, combinable)
Search (name, email, username) · Onboarding · Account · Subscription (NONE, TRIALING, ACTIVE, GRACE, BLOCKED, EXPIRED) · AutoPay · Plan (by ID, not substring) · Plan source · Created range · "Never logged in" · "Expiring within N days".

### 8.3 Stat cards (server-computed)
Total · Onboarding (per value) · Account BLOCKED · Subscription (per value, including Grace) · Expiring in 7 days · Never logged in. The old "Pending Approvals" card is removed, and the invented growth badges are removed.

### 8.4 Actions by state
All are audit-logged. Reasons are required where noted.

| Action | Allowed when | Notes |
|---|---|---|
| Edit profile | Account not DELETED | Cannot write status fields. Username and email are not editable here **[D]** |
| Block account | Account ACTIVE | Reason required |
| Unblock account | Account BLOCKED | |
| Delete | Not DELETED | Typed-name confirmation |
| Assign plan | Account ACTIVE | §3.3. On a BLOCKED subscription it replaces the block **[D]** |
| Extend paid period | Sub ACTIVE, TRIALING, grace, BLOCKED (stays blocked) | EXPIRED uses Assign plan |
| Set grace days / extend grace | Not DELETED. Trials excluded. | Lengthen only |
| Block subscription | TRIALING, ACTIVE or in grace | Reason required |
| Unblock subscription | Sub BLOCKED | |
| Override limits | Subscription exists | |
| Grant / revoke add-on | Grant: sub ACTIVE or TRIALING. Revoke: any active add-on. | Grant creates no payment |
| Force logout | Account not DELETED | Per user: owner or an agent |
| Reveal / regenerate temp password | `mustChangePassword` true | SuperAdmin only. Reveal is audited. |
| Deactivate / reactivate agent | Tenant not DELETED | Reactivate respects the seat limit |

Removed actions: Approve, Deactivate / Reactivate tenant, Pause, Reactivate subscription, Expire now, Free-until, Change plan at period end.

### 8.5 Detail drawer
Tabs: Overview (all five badges with their dates) · Subscription (plan, period, grace, debt, limits, add-ons with statuses) · Payments and invoices · Team (agents, activity, last login, seats used) · Sessions (live sessions, Force logout) · Credentials (temp password panel when applicable) · Audit (filtered log).

### 8.6 Create-tenant form
Username (required) · Email · Tenant name · Password mode (type / generate) · Optional: send welcome email (default on). No plan fields.

## 9. Backend surface

New endpoints are **proposed names**, and existing conventions (`sradmin.*`, `parseOrThrow`, `ok(res, message, data)`, `loadLocked`) are kept.

**`/sradmin/tenants`:** `GET /` (filters, pagination) · `GET /stats` · `GET /:id` · `POST /` · `PUT /:id` · `PATCH /:id/block` · `PATCH /:id/unblock` · `DELETE /:id` · `POST /:id/force-logout` · `POST /:id/temp-password/reveal` · `POST /:id/temp-password/regenerate` · agent activate/deactivate.
**`/sradmin/subscriptions`:** `GET /` · `GET /:tenantId` · `POST /:tenantId/assign-plan` · `POST /:tenantId/extend` · `PUT /:tenantId/grace` · `POST /:tenantId/block` · `POST /:tenantId/unblock` · `PUT /:tenantId/limits` · add-on grant and revoke.
**`/sradmin/plans`:** existing routes plus `POST /:id/archive` and a bulk-block helper for the archive guard.

**Error codes** (sent as `code` on the standard error body):
`ACCOUNT_BLOCKED` · `ACCOUNT_NOT_OPERATIONAL` · `PASSWORD_CHANGE_REQUIRED` · `SESSION_REPLACED` · `SETUP_REQUIRED` · `PLAN_REQUIRED` · `PLAN_NOT_PURCHASABLE` · `SUBSCRIPTION_BLOCKED` (payment on the blocked plan refused). Deleted accounts get a generic invalid-credentials response.

## 10. Data model (conceptual)

- **Tenant:** `onboardingStatus`, `accountStatus`, `lastLoginAt`, `blockedAt/By/Reason`, `deletedAt/By`, `onboardingCompletedAt`, `createdVia` (self/admin), `mustChangePassword`, `passwordChangedAt`, `pendingExpiresAt`, encrypted temp-password copy and expiry. Email, username, googleId and facebookId are nullable-unique. A non-unique original snapshot is kept on delete.
- **User (agent):** required username, `lastLoginAt`.
- **TenantSubscription:** `subscriptionStatus` (default NONE), `planPeriodStart/End`, `graceEndsAt`, grace-days override, `planSource`, `moneyReceived`, `autopayStatus` (replacing the Boolean), grace-debt fields, `cancelRequestedAt`.
- **Payment:** one row per attempt, with the real columns of §2.5.
- **SubscriptionIntent:** Razorpay subscription ID, tenant, plan, cycle, quantity.
- **Session** (the evolved `RefreshToken`): session ID, platform, user agent, IP, last-used.
- **SubscriptionPlan:** adds ARCHIVED and `trialRequiresCard`.
- **TenantAddOn:** status enum, source (purchase / admin grant), AutoPay status.
- **Money:** integer paise, not Float.
- **Dedupe:** `WebhookEvent` with provider `RAZORPAY_PLATFORM`. A row is created `processed=false`, the work is done in a transaction, and `processed=true` is set in that same transaction. Retention is 90 days for this provider and 7 for the rest.
- **Removed:** the old `TenantStatus` enum, `isActive`, `onboardingCompleted`, `TenantAuth`, `TenantDataDeletion`, `freeUntilDate`, and the free-text subscription and add-on strings.

**PlatformSettings** (existing values plus additions): `defaultGraceDays` 7 · `trialRetentionDays` 7 · `paidRetentionDays` 90 · `defaultTrialDays` 14 · `pendingTimeLimitHours` 24 · `staleOnboardingDays` 7 · `tempPasswordValidityDays` 7 · `nonBillingAuditRetentionMonths` 12.

**Audit additions:** `SESSION_REVOKED`, `FORCE_LOGOUT`, `TEMP_PASSWORD_REVEALED`, `TEMP_PASSWORD_REGENERATED`, `PLAN_ASSIGNED`, `PLAN_ARCHIVED`, `SUBSCRIPTION_UNBLOCKED`, `AUTOPAY_STATUS_CHANGED`, `PAYMENT_REFUNDED`, `PENDING_PURGED`, `CHARGE_AFTER_BLOCK`, plus a `SECURITY` module. System actions use actor type `SYSTEM`, not SuperAdmin. Billing, subscription and admin-action audits are never auto-deleted (pending the accountant), and other audits are kept for 12 months.

## 11. Background jobs

| Job | Does | Never does |
|---|---|---|
| Aging | Persists EXPIRED once `graceEndsAt` or trial end has passed. Triggers add-on cycle-end cancels. | Marks payments failed |
| PENDING purge | Hard-deletes PENDING rows past `pendingExpiresAt` | Touches anything else |
| Stale-signup purge | ONBOARDING self-signups, 7 days since last login. Warning email on day 5. | Admin-created or BLOCKED tenants |
| Retention purge | EXPIRED + 7 or 90 days → delete pipeline | BLOCKED accounts (ever) |
| Reminders | Expiry and grace notices | Send to blocked or deleted tenants. One failed email must not abort the loop. |
| Payment reconcile | Fetches real status from Razorpay for stale PENDING payments | Guess |
| Cancel retry | Retries failed Razorpay cancels | |
| Webhook cleanup | Per-provider retention | |

## 12. Decision log (summary)

PENDING ends when username and password both exist · grace = stored end date, status derived · no subscription pause or cancel status · no "complimentary" label · DELETED is final, releases identifiers, keeps billing and audit · BLOCKED stops login, sessions and mandates · COMPLETED is one-way and set at first activation · username unique across Tenant and User only · one baseline migration after a DB reset · account block never edits the subscription · subscription BLOCKED = access until paid-through · one live session per user, with admin force logout · BLOCKED is never auto-purged · 24-hour PENDING limit · temp password 7 days · unblock returns ACTIVE or EXPIRED by date.

## 13. Known risks and unverified items

**Razorpay behaviours from memory (must be verified in docs or test mode before P2):**

| Claim | If wrong |
|---|---|
| A cancelled subscription cannot be resumed | If it can, unblock could restore AutoPay |
| Pause works for all payment methods (UPI may not) | Hide "Pause AutoPay" for UPI |
| A charge in progress cannot be recalled | Cancel the charge instead of refunding |
| Razorpay plans cannot be edited | Price edits get easier |
| Subscription creation accepts `start_at` | Another way to delay a card-trial's first charge |
| Immediate cancel works for authorized-not-yet-charged | Cancel at cycle end only |

**Deferred to the accountant:** invoice numbering, tax type, inclusive vs exclusive GST, invoice and billing-audit retention. These all go through one settings-driven function, so the answer is a one-file change. Until decided, autopay invoices double-count GST. This is a known defect.

**Accepted limitations:** custom-domain and throwaway emails can get repeat trials · BLOCKED tenants' data is stored indefinitely · cancelled mandates need re-authorization after unblock · entitlement edits affect current subscribers.

## 14. Implementation phases

| Phase | Scope | Done when |
|---|---|---|
| P0 Schema | New enums, fields, tables, baseline migration, settings, audit actions | Fresh DB builds and seeds |
| P1 State engine and auth | `evaluateAccess`, one writer per axis, login rules for owner and agent, old vocabulary removed | Block, delete and the login-order rule verified |
| P2 Razorpay and fulfillment | Webhook writes AutoPay and Payment only, intent compare, one fulfillment service, paise, dedupe | Pay-then-close-tab activates. Wrong-amount verify is refused. |
| P3 Admin modules | Tenants, subscriptions and plans APIs and the Tenants/Plans pages | Every action in §8.4 works and guards correctly |
| P4 Crons and gate | Aging, purges, reminders, worker gate | Blocked tenants' automations stop |
| P5 Sessions and temp password | `issueSession`, force logout, temp-password flow | One-session rule holds under concurrent logins |
| P6 Add-ons and enterprise | Add-on status model, leads via plan assignment | Add-on rules of §2.6 hold |
| Frontend | Admin web (Tenants, Plans), tenant-web vocabulary replacement | UI shows server state only |

The Tenants page is usable after P0–P3. The backend is approved before any frontend planning.

## 15. Acceptance scenarios

1. Self-signup stops at step 1 → PENDING row deleted at the time limit.
2. Credentials set → ONBOARDING. No plan → stays ONBOARDING for 7 days idle, then is purged with a warning.
3. Trial start → COMPLETED + TRIALING. Trial end → EXPIRED, no grace.
4. Paid via UPI, tab closed → webhook activates the plan.
5. Cheap payment with a forged expensive plan ID → refused.
6. Renewal missed → grace (full access) → EXPIRED. AutoPay FAILED, onboarding still COMPLETED.
7. AutoPay paused → access unchanged, plan not extended.
8. Admin assigns a plan with no payment → ACTIVE, COMPLETED, no Payment row, audit entry.
9. Admin assigns a plan with payment → Payment (OFFLINE) and invoice exist.
10. Account blocked → owner and agents cannot log in, live sessions die, mandates cancelled, inbound dropped, tenant still not purged.
11. Wrong password on a blocked account → generic error. Correct password → `ACCOUNT_BLOCKED`.
12. Subscription blocked mid-period → full access to period end, then billing-only, mandate cancelled, payment on the same plan refused.
13. Unblock subscription → ACTIVE inside the period, EXPIRED after.
14. Delete → mandates cancelled, username and email reusable, invoices still render, trial email still blocked.
15. Admin-created tenant → first login forces a password change, other routes return `PASSWORD_CHANGE_REQUIRED`.
16. Second login on the same user → the first session gets `SESSION_REPLACED`.
17. Archive a plan with active subscribers → refused until they are blocked.
18. Edit a plan price with live subscribers → refused.
19. Duplicate or retried Razorpay webhook → one payment, one invoice.
20. EXPIRED tenant: agent sees the locked screen, the owner sees billing, inbound is stored with no automations.

## 16. Defaults I introduced in this document [D]. Object if wrong.

1. Admin-created tenants start with `isEmailVerified=false`, and admin-assigned plans don't need verification (agreed).
2. The generic admin "Edit" cannot change username or email. A dedicated action can be added later.
3. An admin plan assignment on a subscription-BLOCKED tenant replaces the block and sets ACTIVE.
4. Admins may still deactivate or reactivate agents for troubleshooting, and the seat limit applies on reactivate.
5. "Extend paid period" works on BLOCKED subscriptions without unblocking them.
6. The scheduled "change plan at period end" admin action is dropped. Plan changes belong to the future upgrade/downgrade module.
7. A deleted account's login returns the same generic error as a wrong password.

