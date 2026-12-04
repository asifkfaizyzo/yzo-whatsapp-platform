Awesome. Since the full solution spans both the backend and `admin-web`, here is the proposed breakdown into **structured phases**:

---

### Implementation Phases

#### **Phase 1: Backend — Schema & Superadmin Catalog Linking**

1. **`backend/prisma/schema/billing.prisma`**
   - Add the `@relation("PlanAllowedAddOns")` many-to-many relation between `SubscriptionPlan` (`allowedAddOns`) and `PlanAddOn` (`plans`).
2. **`backend/src/modules/superadmin/plans/sradmin.plans.schema.js` & `sradmin.plans.service.js` & `sradmin.plans.controller.js`**
   - Accept `allowedAddOnIds` in `createPlanSchema` and `updatePlanSchema`.
   - Validate that all provided `allowedAddOnIds` exist in `PlanAddOn`.
   - Connect/set `allowedAddOns` during plan creation and update (outside the price/entitlement edit-lock so add-ons can be linked/unlinked freely).
   - Include `allowedAddOns` in `listPlansService` and `getPlanByIdService` responses, and record changes in the admin audit trail.
3. **`backend/src/modules/superadmin/addons/sradmin.addons.schema.js` & `sradmin.addons.service.js` & `sradmin.addons.controller.js`**
   - Accept `planIds` in `createAddOnSchema` and `updateAddOnSchema`.
   - Connect/set `plans` during add-on creation and update (outside the price/entitlement edit-lock).
   - Return `linkedPlans` (`id`, `name`, `planType`, `status`) on `listAddOnsService` and `getAddOnByIdService`.

#### **Phase 2: Backend — Tenant Storefront Enforcement & Superadmin Grant Context**

1. **`backend/src/modules/tenant/addons/tenant.addons.service.js`**
   - Update `listAvailableAddOnsService`:
     - If the tenant has a `planId` on their subscription, filter `planAddOn` to only those linked to `subscription.planId` (`plans: { some: { id: planId } }`).
     - If the tenant has no `planId`, return `[]`.
   - Update `purchaseAddOnService`:
     - Enforce that the requested `addOnId` is linked to the tenant's active `subscription.planId` (throw `403 ADDON_NOT_AVAILABLE_FOR_PLAN` if not linked).
2. **`backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.service.js`**
   - Update `getSubscriptionDetailService`:
     - Include `planAllowedAddOnIds` (or `availableAddOnsForPlan`) so the Superadmin UI knows which add-ons belong to the tenant's current plan when opening the Grant Add-On modal.
   - Update `grantAddOnService`:
     - Include `isLinkedToCurrentPlan: boolean` in the audit log metadata.

#### **Phase 3: Frontend (`admin-web`) — Plans & Add-Ons Catalog UI**

1. Build/update the **Add-Ons Catalog** management tab/section in Superadmin Plans page (create, edit, toggle active/deprecate, reorder, delete, link to plans).
2. Update the **Create / Edit Plan Modal** to allow selecting/linking Add-Ons & Top-Up packs to the plan.

#### **Phase 4: Frontend (`admin-web`) — Tenant Subscription Modal (Add-On Grants & Revocations)**

1. Update the **Tenant Subscription Detail / Management Modal** to display active/historical `TenantAddOn` grants and `TenantCreditPool` balances.
2. Add the **Grant Add-On / Top-Up** and **Revoke Add-On** flows.

---

### Ready for Phase 1?

Before I generate the code for **Phase 1 & Phase 2**, please re-share these 4 files from earlier (so I have the exact line-by-line contents and don't miss anything):

1. `backend/prisma/schema/billing.prisma`
2. `backend/src/modules/superadmin/addons/sradmin.addons.schema.js`
3. `backend/src/modules/superadmin/addons/sradmin.addons.service.js`
4. `backend/src/modules/superadmin/addons/sradmin.addons.controller.js`

And include **"Proceed with implementation"** when you're ready for me to write the code!
