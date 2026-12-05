Here is the proposed phased breakdown for **Phase 3 (Frontend `admin-web` Superadmin Plans & Add-Ons Catalog UI)**, designed within your target quotas (max 3 full files or 7–9 find/replace blocks per sub-phase).

---

### **Sub-Phase 3A: Data Layer, Constants & API Foundation**
*Focus: Establishing endpoints, validation schemas, constants, and the catalog state management hook.*

| File | Change Type | Weight / Size |
| :--- | :--- | :--- |
| `admin-web/src/pages/SubscriptionPlans/plans.constants.js` | **Find & Replace** (1 block) | Adds `ADDON_TYPES`, `ADDON_CYCLES`, `DEFAULT_ADDON_FORM_VALUES` |
| `admin-web/src/validations/superAdmin.validation.js` | **Find & Replace** (2 blocks) | Adds `allowedAddOnIds` to plan schema & creates `addOnSchema` |
| `admin-web/src/api/addon.js` | **Full File Replacement** | Complete API client for all `/sradmin/addons` routes |
| `admin-web/src/pages/SubscriptionPlans/hooks/useAddOns.js` | **Full File Replacement** | Custom hook for add-on CRUD, reordering, status toggling & filters |

**Total:** 2 full files + 3 find/replace blocks (~13 units).

---

### **Sub-Phase 3B: Add-On Catalog Modal & Visual Cards**
*Focus: Building the Add-On Catalog browser modal, metric chips, search/filtering, and card presentations.*

| File | Change Type | Weight / Size |
| :--- | :--- | :--- |
| `admin-web/src/pages/SubscriptionPlans/comps/AddOnActionsMenu.jsx` | **Full File Replacement** | Portal dropdown menu for edit, toggle active, delete actions |
| `admin-web/src/pages/SubscriptionPlans/comps/AddOnCard.jsx` | **Full File Replacement** | Add-on card with brand blue palette, price formatting, linked plan badges, lock indicators |
| `admin-web/src/pages/SubscriptionPlans/modals/AddOnsCatalogModal.jsx` | **Full File Replacement** | Dedicated browser modal with search, type/status pills, metric summary chips, and 2-column card grid |

**Total:** 3 full files (15 units).

---

### **Sub-Phase 3C: Add-On Wizard Form & Main Page Integration**
*Focus: Multi-step add-on creation/editing wizard and connecting catalog actions to the main Subscription Plans page.*

| File | Change Type | Weight / Size |
| :--- | :--- | :--- |
| `admin-web/src/pages/SubscriptionPlans/modals/AddOnFormModal.jsx` | **Full File Replacement** | 3-step wizard (Identity & Pricing with `StyledSelect`, Entitlement Delta, Plan Linking) with edit-lock detection |
| `admin-web/src/pages/SubscriptionPlans/SubscriptionPlansPage.jsx` | **Find & Replace** (2–3 blocks) | Adds "Add-On Catalog" button in page header, mounts `AddOnsCatalogModal` & `AddOnFormModal` |

**Total:** 1 full file + 2–3 find/replace blocks (~8 units).

---

### **Sub-Phase 3D: Plan Linking & Entitlement Integration**
*Focus: Integrating add-on selection into Plan creation/editing (`EntitlementEditor`), and displaying linked add-ons on Plan cards.*

| File | Change Type | Weight / Size |
| :--- | :--- | :--- |
| `admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx` | **Find & Replace** (3 blocks) | Adds `ADDONS` category to folder list; renders toggleable add-on checklist with edit-lock bypass |
| `admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx` | **Find & Replace** (2 blocks) | Supplies add-on catalog to `EntitlementEditor`, manages `allowedAddOnIds` form state |
| `admin-web/src/pages/SubscriptionPlans/comps/PlanCard.jsx` | **Find & Replace** (2 blocks) | Adds linked add-on chip strip preview to plan cards |

**Total:** 0 full files + 7 find/replace blocks (~7 units).

---

### **Next Step**
When you are ready to begin, reply with:
> **"Proceed with Sub-Phase 3A"** (or **"Proceed with implementation"** to start Sub-Phase 3A).