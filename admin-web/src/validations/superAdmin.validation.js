// admin-web/src/validations/superAdmin.validation.js (do not remove this comment)
import { istInputToIso } from "../pages/SubscriptionPlans/plans.constants";


class ValidationError extends Error {
  constructor(inner) {
    super("Validation Error");
    this.name = "ValidationError";
    this.inner = inner; // Array of { path, message }
  }
}
/**
 * Native V2 Subscription Plan Form Validator
 * Matches backend Zod schema constraints (sradmin.plans.schema.js + sradmin.plans.service.js rules)
 * Converts input prices (Rupees) to integer Paise for backend persistence.
 * Only sends keys the strict backend schemas accept.
 * @param {Object} data Raw form input data
 * @param {Object} [options]
 * @param {boolean} [options.isUpdate=false] When true, omits the immutable planType (strict update schema rejects it)
 */
const validatePlan = (data, options = {}) => {
  const errors = [];
  const sanitized = {};
  const isUpdate = Boolean(options.isUpdate || data._isUpdate);


  // 1. Plan Name
  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (!name) {
    errors.push({ path: "name", message: "Plan name is required" });
  } else if (name.length < 2) {
    errors.push({ path: "name", message: "Plan name must be at least 2 characters" });
  } else if (name.length > 60) {
    errors.push({ path: "name", message: "Plan name must not exceed 60 characters" });
  }
  sanitized.name = name;


  // 2. Plan Type (Creation only - immutable on backend)
  const validPlanTypes = ["REGULAR", "CUSTOM"];
  const planType = validPlanTypes.includes(data.planType) ? data.planType : "REGULAR";
  const isCustom = planType === "CUSTOM";
  if (!isUpdate) {
    sanitized.planType = planType;
  }


  // 3. Visibility Mode (CUSTOM plans are always HIDDEN)
  const validVisibilities = ["PUBLIC", "HIDDEN"];
  let visibility = validVisibilities.includes(data.visibility) ? data.visibility : "PUBLIC";
  if (isCustom) {
    visibility = "HIDDEN";
  }
  sanitized.visibility = visibility;


  // 4. Promotional flag (REGULAR only)
  sanitized.isPromo = isCustom ? false : Boolean(data.isPromo);


  // 5. Sort Order
  const sortOrder = Number.isInteger(Number(data.sortOrder)) ? Number(data.sortOrder) : 0;
  if (sortOrder < 0 || sortOrder > 100000) {
    errors.push({ path: "sortOrder", message: "Sort order must be between 0 and 100,000" });
  }
  sanitized.sortOrder = sortOrder;


  // 6. Badge Text
  const badgeText = typeof data.badgeText === "string" ? data.badgeText.trim() : "";
  if (badgeText.length > 40) {
    errors.push({ path: "badgeText", message: "Badge text cannot exceed 40 characters" });
  }
  sanitized.badgeText = badgeText || null;


  // 7. Monthly Price (Input is in Rupees, persist in integer Paise)
  //    REGULAR: at least ₹1. CUSTOM: ₹0 (free) or at least ₹1. Backend rejects non-zero prices under 100 paise.
  const monthlyPriceRupees = Number(data.monthlyPrice);
  if (isNaN(monthlyPriceRupees) || monthlyPriceRupees < 0) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be 0 or greater" });
  } else if (!isCustom && monthlyPriceRupees < 1) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be at least ₹1 for Regular plans" });
  } else if (isCustom && monthlyPriceRupees > 0 && monthlyPriceRupees < 1) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be ₹0 (free) or at least ₹1" });
  } else if (monthlyPriceRupees > 10000000) {
    errors.push({ path: "monthlyPrice", message: "Monthly price exceeds maximum allowed (₹10,000,000)" });
  }
  sanitized.monthlyPrice = isNaN(monthlyPriceRupees) ? 0 : Math.round(monthlyPriceRupees * 100);


  // 8. Quarterly Price (Input in Rupees, stored in Paise)
  if (data.quarterlyPrice !== null && data.quarterlyPrice !== undefined && data.quarterlyPrice !== "") {
    const qPriceRupees = Number(data.quarterlyPrice);
    if (isNaN(qPriceRupees) || qPriceRupees < 1) {
      errors.push({ path: "quarterlyPrice", message: "Quarterly price must be at least ₹1 when set" });
    } else if (qPriceRupees > 10000000) {
      errors.push({ path: "quarterlyPrice", message: "Quarterly price exceeds maximum allowed (₹10,000,000)" });
    }
    sanitized.quarterlyPrice = isNaN(qPriceRupees) ? null : Math.round(qPriceRupees * 100);
  } else {
    sanitized.quarterlyPrice = null;
  }


  // 9. Annual Price (Input in Rupees, stored in Paise)
  if (data.annualPrice !== null && data.annualPrice !== undefined && data.annualPrice !== "") {
    const aPriceRupees = Number(data.annualPrice);
    if (isNaN(aPriceRupees) || aPriceRupees < 1) {
      errors.push({ path: "annualPrice", message: "Annual price must be at least ₹1 when set" });
    } else if (aPriceRupees > 10000000) {
      errors.push({ path: "annualPrice", message: "Annual price exceeds maximum allowed (₹10,000,000)" });
    }
    sanitized.annualPrice = isNaN(aPriceRupees) ? null : Math.round(aPriceRupees * 100);
  } else {
    sanitized.annualPrice = null;
  }


  // 10. Original Price (Input in Rupees, stored in Paise)
  if (data.originalPrice !== null && data.originalPrice !== undefined && data.originalPrice !== "") {
    const oPriceRupees = Number(data.originalPrice);
    if (isNaN(oPriceRupees) || oPriceRupees < 1) {
      errors.push({ path: "originalPrice", message: "Original price must be at least ₹1 when set" });
    } else if (oPriceRupees <= monthlyPriceRupees) {
      errors.push({ path: "originalPrice", message: "Original price must be greater than monthly price" });
    } else if (oPriceRupees > 10000000) {
      errors.push({ path: "originalPrice", message: "Original price exceeds maximum allowed (₹10,000,000)" });
    }
    sanitized.originalPrice = isNaN(oPriceRupees) ? null : Math.round(oPriceRupees * 100);
  } else {
    sanitized.originalPrice = null;
  }


  // 11. Offer Valid Until
  //     The form value is an Indian-time (IST) "datetime-local" string, converted to a UTC ISO string.
  //     Must be in the future (backend rejects past dates).
  if (data.offerValidUntil) {
    const iso = istInputToIso(data.offerValidUntil);
    const ts = iso ? new Date(iso).getTime() : NaN;
    if (Number.isNaN(ts)) {
      errors.push({ path: "offerValidUntil", message: "Invalid offer validity date" });
      sanitized.offerValidUntil = null;
    } else if (ts <= Date.now()) {
      errors.push({ path: "offerValidUntil", message: "Offer validity date must be in the future (Indian time)" });
      sanitized.offerValidUntil = null;
    } else {
      sanitized.offerValidUntil = iso;
    }
  } else {
    sanitized.offerValidUntil = null;
  }


  // 12. Free Trial & Trial Days (CUSTOM plans can never have a trial)
  const hasTrial = isCustom ? false : Boolean(data.hasTrial);
  sanitized.hasTrial = hasTrial;


  let trialDays = Number.isInteger(Number(data.trialDays)) ? Number(data.trialDays) : 14;
  if (trialDays < 1 || trialDays > 365) {
    if (hasTrial) {
      errors.push({ path: "trialDays", message: "Trial days must be between 1 and 365" });
    } else {
      trialDays = 14;
    }
  }
  sanitized.trialDays = trialDays;


  // 13. Description
  const description = typeof data.description === "string" ? data.description.trim() : "";
  if (description.length > 2000) {
    errors.push({ path: "description", message: "Description cannot exceed 2000 characters" });
  }
  sanitized.description = description || null;


    // 14. Entitlements Payload
  sanitized.entitlements = data.entitlements && typeof data.entitlements === "object" ? data.entitlements : {};



  // 15. Allowed Add-Ons
  if (Array.isArray(data.allowedAddOnIds)) {
    sanitized.allowedAddOnIds = Array.from(
      new Set(data.allowedAddOnIds.filter((id) => typeof id === "string" && id.trim().length > 0))
    );
  } else {
    sanitized.allowedAddOnIds = [];
  }



  if (errors.length > 0) {
    throw new ValidationError(errors);
  }



  return sanitized;
};




export const planSchema = {
  validate: async (data, options = {}) => validatePlan(data, options),
};



/**
 * Native V2 Add-On / Top-Up Pack Form Validator
 * Matches backend Zod schema constraints (sradmin.addons.schema.js + sradmin.addons.service.js rules)
 * Converts input price (Rupees) to integer Paise for backend persistence.
 * @param {Object} data Raw form input data
 * @param {Object} [options]
 * @param {boolean} [options.isUpdate=false] When true, validates in update mode
 * @param {boolean} [options.isLocked=false] When true, strips price/type/cycle/entitlement if edit-locked
 */
const validateAddOn = (data, options = {}) => {
  const errors = [];
  const sanitized = {};
  const isUpdate = Boolean(options.isUpdate || data._isUpdate);
  const isLocked = Boolean(options.isLocked || data._isLocked);

  // 1. Name
  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (!name) {
    errors.push({ path: "name", message: "Add-On name is required" });
  } else if (name.length < 2) {
    errors.push({ path: "name", message: "Add-On name must be at least 2 characters" });
  } else if (name.length > 60) {
    errors.push({ path: "name", message: "Add-On name must not exceed 60 characters" });
  }
  sanitized.name = name;

  // 2. Key (Creation only - backend rejects key in update schema)
  if (!isUpdate) {
    const rawKey = typeof data.key === "string" ? data.key.trim().toLowerCase() : "";
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    if (!rawKey) {
      errors.push({ path: "key", message: "Add-On unique key is required" });
    } else if (rawKey.length < 3 || rawKey.length > 50) {
      errors.push({ path: "key", message: "Key must be between 3 and 50 characters" });
    } else if (!slugRegex.test(rawKey)) {
      errors.push({ path: "key", message: "Key must be a lowercase slug (letters, digits, single hyphens)" });
    }
    sanitized.key = rawKey;
  }

  // 3. Description
  const description = typeof data.description === "string" ? data.description.trim() : "";
  if (description.length > 2000) {
    errors.push({ path: "description", message: "Description cannot exceed 2000 characters" });
  }
  sanitized.description = description || "";

  // 4. Type (Creation only - backend rejects type in update schema)
  const validTypes = ["RECURRING", "ONE_TIME_TOPUP"];
  const type = validTypes.includes(data.type) ? data.type : "RECURRING";
  if (!isUpdate) {
    sanitized.type = type;
  }

  // 5. Billing Cycle
  // Backend allows RECURRING_CYCLES ("MONTHLY", "QUARTERLY", "ANNUAL") on update.
  // For ONE_TIME_TOPUP, cycle must be "ONE_TIME".
  let billingCycle = data.billingCycle;
  if (type === "ONE_TIME_TOPUP") {
    billingCycle = "ONE_TIME";
  } else if (!billingCycle || billingCycle === "ONE_TIME") {
    billingCycle = "MONTHLY";
  }
  const validCycles = ["MONTHLY", "QUARTERLY", "ANNUAL", "ONE_TIME"];
  if (!validCycles.includes(billingCycle)) {
    errors.push({ path: "billingCycle", message: "Invalid billing cycle selected" });
  }
  if (!isUpdate) {
    sanitized.billingCycle = billingCycle;
  } else if (!isLocked && type === "RECURRING") {
    sanitized.billingCycle = billingCycle;
  }

  // 6. Price (stored in integer paise, min 100 paise = ₹1)
  const priceRupees = Number(data.price);
  if (isNaN(priceRupees) || priceRupees < 1) {
    errors.push({ path: "price", message: "Price must be at least ₹1" });
  } else if (priceRupees > 10000000) {
    errors.push({ path: "price", message: "Price exceeds maximum allowed (₹10,000,000)" });
  }
  if (!isUpdate || !isLocked) {
    sanitized.price = isNaN(priceRupees) ? 100 : Math.round(priceRupees * 100);
  }

  // 7. Sort Order (Creation only - reordering uses /reorder)
  if (!isUpdate) {
    const sortOrder = Number.isInteger(Number(data.sortOrder)) ? Number(data.sortOrder) : 0;
    if (sortOrder < 0 || sortOrder > 100000) {
      errors.push({ path: "sortOrder", message: "Sort order must be between 0 and 100,000" });
    }
    sanitized.sortOrder = sortOrder;
  }

  // 8. Entitlement Key & Value (targets registry)
  const entitlementKey = typeof data.entitlementKey === "string" ? data.entitlementKey.trim() : "";
  if (!entitlementKey) {
    errors.push({ path: "entitlementKey", message: "Target entitlement is required" });
  }

  let entitlementValue = data.entitlementValue;
  if (typeof entitlementValue === "string" && !isNaN(Number(entitlementValue)) && entitlementValue !== "") {
    entitlementValue = Number(entitlementValue);
  }

  if (typeof entitlementValue === "number") {
    if (!Number.isInteger(entitlementValue) || entitlementValue < 1) {
      errors.push({ path: "entitlementValue", message: "Entitlement increment must be a positive whole number" });
    }
  } else if (typeof entitlementValue !== "boolean" && !Array.isArray(entitlementValue)) {
    errors.push({ path: "entitlementValue", message: "Invalid entitlement value" });
  }

  if (!isUpdate || !isLocked) {
    sanitized.entitlementKey = entitlementKey;
    sanitized.entitlementValue = entitlementValue;
  }

  // 9. Allowed Plan Links (planIds) - Always mutable even when price is edit-locked
  const rawPlanIds = data.planIds || data.allowedPlanIds || [];
  if (Array.isArray(rawPlanIds)) {
    sanitized.planIds = Array.from(
      new Set(rawPlanIds.filter((id) => typeof id === "string" && id.trim().length > 0))
    );
  } else {
    sanitized.planIds = [];
  }

  if (errors.length > 0) {
    throw new ValidationError(errors);
  }

  return sanitized;
};




export const addOnSchema = {
  validate: async (data, options = {}) => validateAddOn(data, options),
};


export const loginSchema = {
  validate: async (data) => {
    const errors = [];
    const email = typeof data.email === "string" ? data.email.trim() : "";
    const password = typeof data.password === "string" ? data.password : "";
    if (!email) errors.push({ path: "email", message: "Email is required" });
    if (!password) errors.push({ path: "password", message: "Password is required" });
    if (errors.length > 0) throw new ValidationError(errors);
    return { email, password };
  },
};


export const tenantSchema = {
  validate: async (data) => {
    const errors = [];
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const email = typeof data.email === "string" ? data.email.trim() : "";
    if (!name) errors.push({ path: "name", message: "Company name is required" });
    if (!email) errors.push({ path: "email", message: "Email is required" });
    if (errors.length > 0) throw new ValidationError(errors);
    return { name, email, phone: data.phone || null };
  },
};
