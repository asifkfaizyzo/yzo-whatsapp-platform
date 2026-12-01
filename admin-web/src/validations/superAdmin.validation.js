// admin-web/src/validations/superAdmin.validation.js (do not remove this comment)

class ValidationError extends Error {
  constructor(inner) {
    super("Validation Error");
    this.name = "ValidationError";
    this.inner = inner; // Array of { path, message }
  }
}
/**
 * Native V2 Subscription Plan Form Validator
 * Matches backend Zod schema constraints (sradmin.plans.schema.js)
 * Converts input prices (Rupees) to integer Paise for backend persistence.
 * @param {Object} data Raw form input data
 * @param {Object} [options]
 * @param {boolean} [options.isUpdate=false] When true, strips immutable planType and customTenantId for strict PUT schema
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
  const validPlanTypes = ["REGULAR", "CUSTOM", "PROMO"];
  const planType = validPlanTypes.includes(data.planType) ? data.planType : "REGULAR";
  if (!isUpdate) {
    sanitized.planType = planType;
  }

  // 3. Custom Tenant ID (Creation only - immutable on backend)
  const customTenantId = typeof data.customTenantId === "string" ? data.customTenantId.trim() : "";
  if (!isUpdate) {
    if (planType === "CUSTOM") {
      if (!customTenantId) {
        errors.push({ path: "customTenantId", message: "Tenant selection is required for custom plans" });
      }
      sanitized.customTenantId = customTenantId || null;
    } else {
      sanitized.customTenantId = null;
    }
  }

  // 4. Visibility Mode
  const validVisibilities = ["PUBLIC", "HIDDEN_LINK_ONLY", "ADMIN_ONLY"];
  let visibility = validVisibilities.includes(data.visibility) ? data.visibility : "PUBLIC";
  if (planType === "CUSTOM") {
    visibility = "ADMIN_ONLY";
  }
  sanitized.visibility = visibility;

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

  // 7. Monthly Price (Input is in Rupees, persist in integer Paise: min ₹1 or free, max ₹1,00,00,000)
  const monthlyPriceRupees = Number(data.monthlyPrice);
  if (isNaN(monthlyPriceRupees) || monthlyPriceRupees < 0) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be 0 or greater" });
  } else if ((planType === "REGULAR" || planType === "PROMO") && monthlyPriceRupees < 1) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be at least ₹1 for Regular/Promo plans" });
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
    } else if (monthlyPriceRupees > 0 && oPriceRupees <= monthlyPriceRupees) {
      errors.push({ path: "originalPrice", message: "Original price must be greater than monthly price" });
    } else if (oPriceRupees > 10000000) {
      errors.push({ path: "originalPrice", message: "Original price exceeds maximum allowed (₹10,000,000)" });
    }
    sanitized.originalPrice = isNaN(oPriceRupees) ? null : Math.round(oPriceRupees * 100);
  } else {
    sanitized.originalPrice = null;
  }

  // 11. Offer Valid Until (Must be future ISO date)
  if (data.offerValidUntil) {
    const d = new Date(data.offerValidUntil);
    if (isNaN(d.getTime())) {
      errors.push({ path: "offerValidUntil", message: "Invalid offer validity date" });
      sanitized.offerValidUntil = null;
    } else if (d.getTime() <= Date.now()) {
      errors.push({ path: "offerValidUntil", message: "Offer validity date must be in the future" });
      sanitized.offerValidUntil = null;
    } else {
      sanitized.offerValidUntil = d.toISOString();
    }
  } else {
    sanitized.offerValidUntil = null;
  }

  // 12. Free Trial & Trial Days
  let hasTrial = Boolean(data.hasTrial);
  if (planType === "CUSTOM") {
    hasTrial = false;
  }
  sanitized.hasTrial = hasTrial;

  const trialDays = Number.isInteger(Number(data.trialDays)) ? Number(data.trialDays) : 14;
  if (hasTrial && (trialDays < 1 || trialDays > 365)) {
    errors.push({ path: "trialDays", message: "Trial days must be between 1 and 365" });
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

  if (errors.length > 0) {
    throw new ValidationError(errors);
  }

  return sanitized;
};


export const planSchema = {
  validate: async (data, options = {}) => validatePlan(data, options),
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