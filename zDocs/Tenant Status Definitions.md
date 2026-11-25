# Tenant Status Definitions

## 1. Tenant Onboarding Status — Self Sign-Up

**PENDING**
- The user has completed the first step of registration but has not yet created a username and password.
- These accounts are temporary and subject to automatic deletion if the user does not proceed to the next onboarding step within a predefined time limit.

**ONBOARDING**
- The user has successfully created their username and password.
- The account remains in this state until a subscription plan is assigned to them, either through self-service plan selection or admin assignment.

**COMPLETED**
- The user has been assigned a subscription plan.
- This includes both free-trial plans and paid plans.
- Once the plan is assigned, the account is automatically marked as COMPLETED.

## 2. Tenant Onboarding Status — Admin Sign-Up

**PENDING**
- Admin-created accounts do not have a PENDING state.
- Since the admin creates these accounts with an assigned username and password, they directly enter the ONBOARDING state.

**ONBOARDING**
- All admin-created accounts start in the ONBOARDING state.
- They remain in this state until a subscription plan is assigned to them.
- The plan can be assigned manually by an admin or selected and purchased by the user themselves.

**COMPLETED**
- An admin-created account becomes COMPLETED when either:
  1. An admin manually assigns a subscription plan to the account.
  2. The user logs in, selects a subscription plan, and successfully completes the payment.
- Both complimentary/admin-assigned plans and paid plans qualify for COMPLETED status.

## 3. Important Tenant Onboarding Status Rule

**COMPLETED status is permanent.**

Once an account reaches COMPLETED, it will never revert to PENDING or ONBOARDING.

Even if the user misses subsequent subscription payments, their onboarding status remains COMPLETED. Subscription renewals, payment failures, grace periods, and expirations are handled independently through Tenant Subscription Status.

In other words:
- Tenant Onboarding Status determines the user's initial registration and onboarding progress.
- Tenant Account Status determines whether the account itself is active, blocked, or deleted.
- Tenant Subscription Status determines the current subscription cycle and its access eligibility.

---

# 4. Tenant Account Status

Account Status is independent of onboarding and subscription status. It controls the overall account-level access and administrative restrictions.

**ACTIVE**
- The account is enabled and the user is allowed to log in, subject to subscription eligibility.
- This does not necessarily mean the user has logged in before.

**BLOCKED**
- An administrator has manually blocked the tenant account.
- The user is prevented from logging in or accessing the system entirely.
- This restriction applies regardless of the current subscription status.
- The account can be unblocked by an administrator.

**DELETED**
- An administrator has soft-deleted the account.
- This action is irreversible through normal administrative operations.
- The deleted account's username is released and becomes available for registration or assignment to another user.

**Login History**
- Login history is tracked independently using the user's last login timestamp.
- If the last login timestamp is empty, the user has never logged in.
- No separate INACTIVE account status is required.

---

# 5. Tenant Subscription Status

Subscription Status tracks the tenant's subscription lifecycle, current billing cycle, and subscription-level access restrictions.

**NONE**
- The tenant has not been assigned any subscription plan.
- This is the default state for accounts that are still in the ONBOARDING stage.
- No subscription has been created or assigned yet.

**TRIALING**
- The tenant has been assigned a subscription plan that includes a free trial period.
- The user can access and use the system during the trial without making an initial payment.
- For example, if a plan includes a 14-day free trial, the user can use the system throughout those 14 days without paying.
- Once the trial ends, the user must complete the required payment to continue with the paid subscription.

**ACTIVE**
- A subscription plan has been successfully activated for the tenant.
- This generally means the subscription's current billing cycle has been paid for.
- The subscription remains active until the current billing cycle ends, subject to its configured validity and any administrative restrictions.
- Admin-assigned complimentary plans can also be marked ACTIVE without requiring a payment transaction.

**GRACE_PERIOD**
- A temporary extension granted when a subscription payment is overdue or unpaid.
- Grace periods can be configured globally for all tenants or individually for specific tenants by the administrator.
- Administrators can extend or modify the grace period whenever required.
- During the grace period, the tenant can continue accessing the system.
- Once the grace period ends without the required payment, the subscription moves to EXPIRED.

**BLOCKED**
- An administrator can manually block a subscription for its current billing cycle.
- This means the current cycle is locked and the tenant cannot use the subscription's remaining benefits or access the main application through it.
- The tenant can still log in to the system and view the subscription/billing page.
- The tenant can make a payment to activate or purchase the next eligible subscription cycle.
- This is a subscription-level restriction, not an account-level restriction.
- It must not be confused with BLOCKED under Tenant Account Status, which prevents the user from logging in entirely.

**EXPIRED**
- The subscription has reached the end of its applicable validity period without the required payment or renewal.
- If a grace period was applicable, the subscription moves to EXPIRED after the grace period ends.
- The tenant can still log in and access the subscription/billing page.
- The tenant cannot access the main application until an eligible subscription is activated again.

---

# 6. Subscription Status and Grace Period Rules

- Grace Period is an independently tracked period associated with the subscription, rather than a separate billing payment or AutoPay status.
- It can be configured globally or individually by the administrator.
- Administrators can extend the grace period at any time.
- A subscription can have an underlying ACTIVE billing cycle while a grace-period extension is granted.
- Subscription access must be determined using the subscription state, applicable dates, and administrative restrictions.

Subscription BLOCKED is reserved for explicit administrative action. Normal payment failures should follow the applicable grace-period and expiration rules.

---

# 7. AutoPay Status

AutoPay Status is independent of Tenant Account Status and Tenant Subscription Status.

AutoPay statuses are derived from the Razorpay subscription/mandate and payment configuration. They are not manually controlled by administrators.

**PENDING**
- AutoPay mandate setup or authorization is pending.
- The user has not yet completed the required mandate setup.

**ENABLED**
- The AutoPay mandate is successfully authorized and enabled.
- Automatic payment collection is available according to the configured billing schedule.

**PAUSED**
- AutoPay has been paused.
- Automatic payment collection will not proceed while the mandate or AutoPay arrangement remains paused.
- This does not automatically pause or block the tenant's current subscription.

**FAILED**
- AutoPay mandate setup or authorization has failed.
- Automatic payment collection cannot proceed until the issue is resolved.

**CANCELLED**
- The AutoPay mandate has been cancelled.
- Automatic payment collection is no longer authorized under that mandate.

**NOT_APPLICABLE**
- AutoPay is not applicable to the particular plan or subscription arrangement.

AutoPay status must reflect the actual Razorpay mandate state and must be synchronized using Razorpay's events and API responses.

---

# 8. Payment Transaction Status — Razorpay

Payment Transaction Status tracks individual payment attempts and their outcomes.

These statuses are derived from Razorpay payment records, API responses, and webhook events. They are not subscription statuses.

**CREATED**
- A payment transaction has been initiated in the system.
- The corresponding Razorpay payment order or transaction reference is being created.

**PENDING**
- The payment transaction has been created and is awaiting completion or confirmation.

**AUTHORIZED**
- Razorpay has successfully authorized the payment, but the amount has not yet been captured.

**CAPTURED**
- The payment has been successfully captured.
- This is the confirmed successful-payment state used by the system.

**FAILED**
- The payment attempt has failed.
- The failure details should be recorded from Razorpay.

**REFUNDED**
- The captured payment has been fully refunded.

**PARTIALLY_REFUNDED**
- A portion of the captured payment has been refunded.

**CANCELLED**
- The payment transaction has been cancelled without successful completion.

### Important Payment Transaction Rules

- Payment transactions are maintained separately from subscription records.
- Each actual payment attempt must have its own transaction record.
- A failed payment attempt does not automatically mean that the subscription is expired.
- A successfully captured payment can trigger subscription activation or renewal, depending on the billing context.
- Razorpay webhooks and API verification must be used to maintain accurate payment states.

**Admin-Assigned Plans**
- When an administrator manually assigns a complimentary or free subscription plan, no Razorpay payment transaction is required.
- Such assignments must not create fake payment records or payment history.
- The subscription can become ACTIVE directly through the administrative assignment process.
- The system should record the administrative assignment separately for auditing purposes.

---

# 9. Status Separation and Independence

The following status categories serve different purposes and must remain independent:

| Status Type | Purpose | Control Source |
|---|---|---|
| Tenant Onboarding Status | Tracks initial registration and onboarding progress. | System |
| Tenant Account Status | Controls overall account access and administrative restrictions. | Admin / System |
| Tenant Subscription Status | Tracks subscription lifecycle, billing cycle and subscription-level restrictions. | Admin / System |
| AutoPay Status | Tracks the state of the AutoPay mandate. | Razorpay |
| Payment Transaction Status | Tracks individual payment transactions and their outcomes. | Razorpay |

Changes in one status category must not automatically modify another unless explicitly defined by the business rules.

For example:
- A tenant can have COMPLETED onboarding while their subscription is EXPIRED.
- A tenant can have ACTIVE account status while their subscription is BLOCKED.
- A tenant can have an ACTIVE subscription while AutoPay is PAUSED.
- A tenant can have a BLOCKED account while their subscription remains ACTIVE.
- An admin-assigned complimentary subscription can be ACTIVE without any payment transaction.
- A failed Razorpay payment does not automatically change the tenant's account or onboarding status.