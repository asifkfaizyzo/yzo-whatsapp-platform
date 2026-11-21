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
 */
const validatePlan = (data) => {
  const errors = [];
  const sanitized = { ...data };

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

  // 2. Plan Type
  const validPlanTypes = ["REGULAR", "CUSTOM", "PROMO"];
  const planType = validPlanTypes.includes(data.planType) ? data.planType : "REGULAR";
  sanitized.planType = planType;

  // 3. Custom Tenant ID
  const customTenantId = typeof data.customTenantId === "string" ? data.customTenantId.trim() : "";
  if (planType === "CUSTOM") {
    if (!customTenantId) {
      errors.push({ path: "customTenantId", message: "Tenant ID is required for custom plans" });
    }
    sanitized.customTenantId = customTenantId || null;
  } else {
    sanitized.customTenantId = null;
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

  // 7. Monthly Price
  const monthlyPrice = Number(data.monthlyPrice);
  if (isNaN(monthlyPrice) || monthlyPrice < 0) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be 0 or greater" });
  } else if ((planType === "REGULAR" || planType === "PROMO") && monthlyPrice <= 0) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be greater than 0 for Regular/Promo plans" });
  } else if (monthlyPrice > 10000000) {
    errors.push({ path: "monthlyPrice", message: "Monthly price exceeds maximum allowed (10,000,000)" });
  }
  sanitized.monthlyPrice = isNaN(monthlyPrice) ? 0 : monthlyPrice;

  // 8. Quarterly Price
  if (data.quarterlyPrice !== null && data.quarterlyPrice !== undefined && data.quarterlyPrice !== "") {
    const qPrice = Number(data.quarterlyPrice);
    if (isNaN(qPrice) || qPrice <= 0) {
      errors.push({ path: "quarterlyPrice", message: "Quarterly price must be greater than 0 when set" });
    } else if (qPrice > 10000000) {
      errors.push({ path: "quarterlyPrice", message: "Quarterly price exceeds maximum allowed" });
    }
    sanitized.quarterlyPrice = isNaN(qPrice) ? null : qPrice;
  } else {
    sanitized.quarterlyPrice = null;
  }

  // 9. Annual Price
  if (data.annualPrice !== null && data.annualPrice !== undefined && data.annualPrice !== "") {
    const aPrice = Number(data.annualPrice);
    if (isNaN(aPrice) || aPrice <= 0) {
      errors.push({ path: "annualPrice", message: "Annual price must be greater than 0 when set" });
    } else if (aPrice > 10000000) {
      errors.push({ path: "annualPrice", message: "Annual price exceeds maximum allowed" });
    }
    sanitized.annualPrice = isNaN(aPrice) ? null : aPrice;
  } else {
    sanitized.annualPrice = null;
  }

  // 10. Original Price (strikethrough)
  if (data.originalPrice !== null && data.originalPrice !== undefined && data.originalPrice !== "") {
    const oPrice = Number(data.originalPrice);
    if (isNaN(oPrice) || oPrice <= 0) {
      errors.push({ path: "originalPrice", message: "Original price must be greater than 0 when set" });
    } else if (sanitized.monthlyPrice > 0 && oPrice <= sanitized.monthlyPrice) {
      errors.push({ path: "originalPrice", message: "Original price must be greater than monthly price" });
    }
    sanitized.originalPrice = isNaN(oPrice) ? null : oPrice;
  } else {
    sanitized.originalPrice = null;
  }

  // 11. Offer Valid Until
  if (data.offerValidUntil) {
    const d = new Date(data.offerValidUntil);
    if (isNaN(d.getTime())) {
      errors.push({ path: "offerValidUntil", message: "Invalid offer valid until date" });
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
  validate: async (data) => validatePlan(data),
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