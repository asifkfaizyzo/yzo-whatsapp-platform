Here is the complete implementation of **Batch 1: Username & Profile Safety**.

### Summary of Changes in Batch 1

1. **`backend/src/utils/username.js`**:
   - Updated `USERNAME_MAX_LENGTH` to `25`.
   - Updated `USERNAME_REGEX` to `/^[a-z0-9_]{4,25}$/`.
   - Updated suggestion generator and fallback loops to ensure suggestions are clamped to 25 characters.
2. **`backend/src/modules/tenant/auth/tenant.auth.schema.js`**:
   - Added `.trim().toLowerCase().min(4).max(25)` and length-bound regex `/^[a-z0-9_]{4,25}$/` to `profileSchema.username`.
   - Added `.trim()` to `firstName` and `lastName`.
3. **`backend/src/modules/superadmin/tenant/sradmin.tenant.write.schema.js`**:
   - Updated `createTenantBodySchema` username regex to `/^[a-z0-9_]{4,25}$/` and updated error message to "4 to 25 characters".
4. **`backend/src/modules/tenant/auth/tenant.auth.service.js`**:
   - In `updateProfileService`, safely trimmed `firstName` and `lastName` (`(firstName || "").trim()`, `(lastName || "").trim()`) to prevent `TypeError` crashes when null or undefined.

---

### File 1: `backend/src/utils/username.js`

```javascript
// backend/src/utils/username.js (do not remove this comment)

import prisma from "../config/prisma.js";

/**
 * Username rules:
 * - 4 to 25 characters
 * - Lowercase letters, numbers, and underscores only
 * - Unique across Tenant and User (SuperAdmin excluded unless includeSuperAdmin)
 * - Case-insensitive (stored lowercase)
 */

export const USERNAME_REGEX = /^[a-z0-9_]{4,25}$/;
export const USERNAME_MIN_LENGTH = 4;
export const USERNAME_MAX_LENGTH = 25;

/**
 * Validate username format (no DB check).
 * @param {string} username
 * @returns {string|null} Error message if invalid, null if valid
 */
export const validateUsernameFormat = (username) => {
  if (!username || typeof username !== "string") {
    return "Username is required";
  }

  const lower = username.toLowerCase().trim();

  if (lower.length < USERNAME_MIN_LENGTH) {
    return `Username must be at least ${USERNAME_MIN_LENGTH} characters`;
  }

  if (lower.length > USERNAME_MAX_LENGTH) {
    return `Username must be at most ${USERNAME_MAX_LENGTH} characters`;
  }

  if (!USERNAME_REGEX.test(lower)) {
    return "Username can only contain lowercase letters, numbers, and underscores";
  }

  return null;
};

/**
 * Check if a username is available across all actor tables.
 * @param {string} username
 * @returns {Promise<boolean>}
 */
export const isUsernameAvailable = async (username, options = {}) => {
  const lower = username.toLowerCase().trim();
  const db = options.db || prisma; // pass a tx client to check inside a transaction
  const tenantWhere = { username: lower };
  if (options.excludeTenantId) {
    tenantWhere.id = { not: options.excludeTenantId };
  }
  const userWhere = { username: lower };
  if (options.excludeUserId) {
    userWhere.id = { not: options.excludeUserId };
  }
  // Unique across Tenant and User. SuperAdmin logs in through its own
  // endpoint, so it is only checked when a caller opts in.
  const checks = [
    db.tenant.findFirst({ where: tenantWhere, select: { id: true } }),
    db.user.findFirst({ where: userWhere, select: { id: true } }),
  ];
  if (options.includeSuperAdmin) {
    const adminWhere = { username: lower };
    if (options.excludeAdminId) {
      adminWhere.id = { not: options.excludeAdminId };
    }
    checks.push(
      db.superAdmin.findFirst({ where: adminWhere, select: { id: true } }),
    );
  }
  const found = await Promise.all(checks);
  return found.every((row) => !row);
};

/**
 * Validate username format AND availability.
 * @param {string} username
 * @returns {Promise<{ valid: boolean, error?: string }>}
 */
export const validateUsername = async (username) => {
  const formatError = validateUsernameFormat(username);
  if (formatError) {
    return { valid: false, error: formatError };
  }

  const available = await isUsernameAvailable(username);
  if (!available) {
    return { valid: false, error: "This username is already taken" };
  }

  return { valid: true };
};

/**
 * Parse an email address into firstName / lastName.
 *   "john.doe123@gmail.com"  → { firstName: "John", lastName: "Doe" }
 *   "munnasif11@gmail.com"   → { firstName: "Munnasif", lastName: "" }
 *   "j.doe@gmail.com"        → { firstName: "J", lastName: "Doe" }
 *
 * @param {string} email
 * @returns {{ firstName: string, lastName: string }}
 */
export const parseEmailForName = (email) => {
  if (!email || typeof email !== "string") {
    return { firstName: "", lastName: "" };
  }

  const local = email.split("@")[0].toLowerCase();
  if (!local) return { firstName: "", lastName: "" };

  // Strip trailing digits so "munnasif11" → "munnasif"
  const stripped = local.replace(/\d+$/, "");
  if (!stripped) return { firstName: "", lastName: "" };

  // Split on common separators: dot, underscore, hyphen
  const parts = stripped.split(/[._-]+/).filter(Boolean);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  if (parts.length >= 2) {
    return {
      firstName: cap(parts[0]),
      lastName: cap(parts.slice(1).join(" ")),
    };
  }

  return { firstName: cap(parts[0] || ""), lastName: "" };
};

/**
 * Generate exactly 3 available username suggestions.
 *
 * Priority order:
 *   1. Email prefix (most recognisable to the user)
 *   2. Name-based combos (first_last, firstlast, etc.)
 *   3. Numeric fallbacks (first_42, first789, etc.)
 *
 * @param {string} firstName
 * @param {string} lastName
 * @param {string} [email]
 * @returns {Promise<string[]>} Up to 3 available usernames
 */
export const generateSuggestions = async (
  firstName = "",
  lastName = "",
  email = "",
) => {
  const first = firstName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, "");
  const last = lastName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, "");
  const emailPrefix = email
    ? email
        .split("@")[0]
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "")
    : "";

  const candidates = [];
  const seen = new Set();

  const add = (c) => {
    let clean = c.toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (clean.length > USERNAME_MAX_LENGTH) {
      clean = clean.slice(0, USERNAME_MAX_LENGTH);
    }
    if (clean.length >= USERNAME_MIN_LENGTH && !seen.has(clean)) {
      seen.add(clean);
      candidates.push(clean);
    }
  };

  // Priority 1: email prefix
  if (emailPrefix) add(emailPrefix);

  // Priority 2: name combos
  if (first && last) {
    add(`${first}_${last}`);
    add(`${first}${last}`);
    add(`${first}_${last.charAt(0)}`);
    add(`${first.charAt(0)}_${last}`);
  }
  if (first) add(first);
  if (last && !first) add(last);

  // Priority 3: numeric fallbacks
  const base = (first || emailPrefix || last || "user").slice(
    0,
    USERNAME_MAX_LENGTH - 4,
  );
  for (let i = 0; i < 6; i++) {
    add(`${base}_${Math.floor(Math.random() * 90 + 10)}`);
    add(`${base}${Math.floor(Math.random() * 900 + 100)}`);
  }

  // Pick first 3 available
  const available = [];
  for (const candidate of candidates) {
    if (available.length >= 3) break;
    if (await isUsernameAvailable(candidate)) {
      available.push(candidate);
    }
  }

  // Safety net: if still < 3, brute-force random suffixes
  let attempts = 0;
  const safeBase = (first || emailPrefix || last || "user").slice(
    0,
    USERNAME_MAX_LENGTH - 4,
  );
  while (available.length < 3 && attempts < 30) {
    attempts++;
    const suffix = Math.floor(Math.random() * 9000 + 1000);
    const candidate = `${safeBase}${suffix}`.slice(0, USERNAME_MAX_LENGTH);
    if (!seen.has(candidate) && candidate.length >= USERNAME_MIN_LENGTH) {
      seen.add(candidate);
      if (await isUsernameAvailable(candidate)) {
        available.push(candidate);
      }
    }
  }

  return available.slice(0, 3);
};
```

---

### File 2: `backend/src/modules/tenant/auth/tenant.auth.schema.js`

```javascript
// backend/src/modules/tenant/auth/tenant.auth.schema.js (do not remove this comment)

import { z } from "zod";

// -----------------------------------------------------------
// SHARED RULES
// -----------------------------------------------------------
const passwordRule = z
  .string({ required_error: "Password is required" })
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Must contain at least one uppercase letter")
  .regex(/[0-9]/, "Must contain at least one number")
  .regex(/[!@#$%^&*]/, "Must contain at least one special character");

const recaptchaRule = z.string().optional(); // enforced in production by service

// -----------------------------------------------------------
// SIGNUP
// -----------------------------------------------------------
export const signupSchema = z.object({
  body: z.object({
    email: z
      .string({ required_error: "Email is required" })
      .email("Invalid email address"),
    password: passwordRule,
    recaptchaToken: recaptchaRule,
  }),
});

// -----------------------------------------------------------
// LOGIN (Email or Username)
// -----------------------------------------------------------
export const loginSchema = z.object({
  body: z
    .object({
      identifier: z.string().optional(),
      email: z.string().optional(),
      password: z
        .string({ required_error: "Password is required" })
        .min(1, "Password is required"),
      recaptchaToken: recaptchaRule,
    })
    .refine((d) => d.identifier || d.email, {
      message: "Email or username is required",
      path: ["identifier"],
    }),
});

// -----------------------------------------------------------
// LOGOUT
// -----------------------------------------------------------
export const logoutSchema = z.object({
  body: z.object({
    refreshToken: z.string().optional(),
  }),
});

// -----------------------------------------------------------
// REFRESH TOKEN
// -----------------------------------------------------------
export const refreshSchema = z.object({
  body: z.object({
    refreshToken: z.string().optional(),
  }),
});

// -----------------------------------------------------------
// OAUTH SIGNUP (Google / Facebook)
// -----------------------------------------------------------
export const googleSignupSchema = z.object({
  body: z.object({
    credential: z.string({ required_error: "Google ID token is required" }),
    recaptchaToken: recaptchaRule,
  }),
});

export const facebookSignupSchema = z.object({
  body: z.object({
    accessToken: z.string({
      required_error: "Facebook access token is required",
    }),
    recaptchaToken: recaptchaRule,
  }),
});

// -----------------------------------------------------------
// OAUTH LOGIN (Google / Facebook) - existing accounts only
// -----------------------------------------------------------
export const googleLoginSchema = z.object({
  body: z.object({
    credential: z.string({ required_error: "Google ID token is required" }),
  }),
});

export const facebookLoginSchema = z.object({
  body: z.object({
    accessToken: z.string({
      required_error: "Facebook access token is required",
    }),
  }),
});

// -----------------------------------------------------------
// FACEBOOK NO-EMAIL OTP FLOW
// -----------------------------------------------------------
export const facebookSendOtpSchema = z.object({
  body: z.object({
    accessToken: z.string({
      required_error: "Facebook access token is required",
    }),
    email: z
      .string({ required_error: "Email is required" })
      .email("Invalid email address"),
  }),
});

export const facebookVerifyOtpSchema = z.object({
  body: z.object({
    pendingToken: z.string({ required_error: "Pending token is required" }),
    otp: z
      .string({ required_error: "OTP is required" })
      .length(4, "OTP must be 4 digits")
      .regex(/^\d{4}$/, "OTP must be numeric"),
    accessToken: z.string({
      required_error: "Facebook access token is required",
    }),
    recaptchaToken: recaptchaRule,
  }),
});

// -----------------------------------------------------------
// FORGOT PASSWORD
// -----------------------------------------------------------
export const forgotPasswordSchema = z.object({
  body: z.object({
    email: z
      .string({ required_error: "Email is required" })
      .email("Invalid email address"),
  }),
});

// -----------------------------------------------------------
// RESET PASSWORD
// -----------------------------------------------------------
export const resetPasswordSchema = z.object({
  body: z
    .object({
      token: z.string({ required_error: "Reset token is required" }),
      newPassword: passwordRule,
      confirmPassword: z.string({
        required_error: "Confirm password is required",
      }),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    }),
});

// -----------------------------------------------------------
// USERNAME
// -----------------------------------------------------------
export const checkUsernameSchema = z.object({
  query: z
    .object({
      q: z.string().optional(),
      username: z.string().optional(),
      email: z.string().optional(),
    })
    .refine((d) => d.q || d.username, {
      message: "Username query is required",
      path: ["username"],
    }),
});

export const usernameSuggestionsSchema = z.object({
  query: z.object({
    firstName: z.string().optional().default(""),
    lastName: z.string().optional().default(""),
    email: z.string().optional(),
  }),
});

// -----------------------------------------------------------
// ONBOARDING
// -----------------------------------------------------------
export const profileSchema = z.object({
  body: z.object({
    firstName: z
      .string({ required_error: "First name is required" })
      .trim()
      .min(1, "First name is required")
      .max(50, "First name too long"),
    lastName: z
      .string({ required_error: "Last name is required" })
      .trim()
      .min(1, "Last name is required")
      .max(50, "Last name too long"),
    username: z
      .string({ required_error: "Username is required" })
      .trim()
      .toLowerCase()
      .min(4, "Username must be at least 4 characters")
      .max(25, "Username must be at most 25 characters")
      .regex(
        /^[a-z0-9_]{4,25}$/,
        "Username can only contain lowercase letters, numbers, and underscores",
      ),
  }),
});

export const verifyOtpSchema = z.object({
  body: z.object({
    otp: z
      .string({ required_error: "OTP is required" })
      .length(4, "OTP must be 4 digits")
      .regex(/^\d{4}$/, "OTP must be numeric"),
  }),
});

export const onboardingStepSchema = z.object({
  body: z
    .object({
      step: z
        .number({ required_error: "Step number is required" })
        .int("Step must be an integer")
        .min(1, "Invalid step")
        .max(7, "Invalid step"),
    })
    .passthrough(),
});

export const setPasswordSchema = z.object({
  body: z.object({
    newPassword: passwordRule,
  }),
});
```

---

### File 3: `backend/src/modules/superadmin/tenant/sradmin.tenant.write.schema.js`

```javascript
// backend/src/modules/superadmin/tenant/sradmin.tenant.write.schema.js (do not remove this comment)
import { z } from "zod";
import { emailRule, passwordRule } from "../../auth/auth.schema.js";

export const createTenantBodySchema = z
  .strictObject({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9_]{4,25}$/,
        "Username must be 4 to 25 characters and contain only lowercase letters, numbers, and underscores",
      ),

    email: emailRule.transform((e) => e.toLowerCase().trim()),
    tenantName: z
      .string()
      .trim()
      .min(2, "Company/tenant name must be at least 2 characters")
      .max(120, "Company/tenant name must be 120 characters or fewer"),
    firstName: z
      .string()
      .trim()
      .min(2, "First name must be at least 2 characters")
      .max(60, "First name must be 60 characters or fewer"),
    lastName: z
      .string()
      .trim()
      .min(2, "Last name must be at least 2 characters when provided")
      .max(60, "Last name must be 60 characters or fewer")
      .optional(),
    phone: z
      .string()
      .trim()
      .min(1, "Phone number is required")
      .max(30, "Phone number must be 30 characters or fewer"),
    country: z
      .string()
      .trim()
      .min(1, "Country is required")
      .max(60, "Country must be 60 characters or fewer"),
    timezone: z.string().trim().max(60).optional().nullable(),
    industry: z.string().trim().max(60).optional().nullable(),
    companySize: z.string().trim().max(30).optional().nullable(),
    websiteUrl: z.string().trim().max(255).optional().nullable(),
    address: z.string().trim().max(255).optional().nullable(),
    useCase: z.string().trim().max(120).optional().nullable(),
    passwordMode: z.enum(["TYPE", "GENERATE"]).default("GENERATE"),
    password: z
      .string()
      .optional()
      .transform((p) => (p === "" ? undefined : p)),
    sendWelcomeEmail: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.passwordMode === "TYPE") {
      if (!val.password) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["password"],
          message: "A password must be provided when passwordMode is TYPE",
        });
        return;
      }
      const parsed = passwordRule.safeParse(val.password);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({ ...issue, path: ["password"] });
        }
      }
    } else if (val.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: "Do not provide a password when passwordMode is GENERATE",
      });
    }
  });

export const regenerateTempPasswordBodySchema = z
  .strictObject({
    passwordMode: z.enum(["TYPE", "GENERATE"]).default("GENERATE"),
    password: z
      .string()
      .optional()
      .transform((p) => (p === "" ? undefined : p)),
    sendEmail: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.passwordMode === "TYPE") {
      if (!val.password) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["password"],
          message: "A password must be provided when passwordMode is TYPE",
        });
        return;
      }
      const parsed = passwordRule.safeParse(val.password);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({ ...issue, path: ["password"] });
        }
      }
    } else if (val.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: "Do not provide a password when passwordMode is GENERATE",
      });
    }
  });

/**
 * Strict SuperAdmin Edit schema ([D23]).
 * Status, isActive, onboardingStep, username, email, planId are forbidden.
 */
export const updateTenantBodySchema = z
  .strictObject({
    tenantName: z
      .string()
      .trim()
      .min(2, "Tenant name must be at least 2 characters")
      .max(120, "Tenant name must be 120 characters or fewer")
      .optional(),
    firstName: z.string().trim().max(60).optional().nullable(),
    lastName: z.string().trim().max(60).optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    address: z.string().trim().max(255).optional().nullable(),
    websiteUrl: z.string().trim().max(255).optional().nullable(),
    industry: z.string().trim().max(60).optional().nullable(),
    companySize: z.string().trim().max(30).optional().nullable(),
    country: z.string().trim().max(60).optional().nullable(),
    useCase: z.string().trim().max(120).optional().nullable(),
    timezone: z.string().trim().max(60).optional().nullable(),
    logo: z.string().trim().max(255).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one valid field must be provided for update",
  });

/**
 * SuperAdmin Delete schema requiring typed confirmation ([D31]).
 */
export const deleteTenantBodySchema = z.strictObject({
  confirmName: z
    .string()
    .trim()
    .min(1, "Please type the tenant name to confirm deletion"),
});
```

---

### File 4: `backend/src/modules/tenant/auth/tenant.auth.service.js`

```javascript
// backend/src/modules/tenant/auth/tenant.auth.service.js (do not remove this comment)

import prisma from "../../../config/prisma.js";
import { hashPassword, comparePassword } from "../../../utils/hash.js";
import {
  generateOTP,
  hashOTP,
  verifyOTP,
  getOTPExpiry,
} from "../../../utils/otp.js";
import {
  generateResetToken,
  hashResetToken,
} from "../../../utils/resetToken.js";
import { verifyRecaptcha } from "../../../utils/recaptcha.js";
import {
  validateUsernameFormat,
  isUsernameAvailable,
  generateSuggestions,
  parseEmailForName,
} from "../../../utils/username.js";
import {
  issueSession,
  resolveRefresh,
  rotateRefreshToken,
  mintRefreshToken,
  mintAccessToken,
  logoutSession,
  revokeSessions,
  endSessions,
  SCOPE,
  REVOKE_REASON,
  platformFrom,
} from "../../../services/session.service.js";
import {
  sendPasswordResetEmail,
  sendVerificationOtpEmail,
} from "../../email/index.js";
import { createAuditLog } from "../../audit/audit.service.js";
import { createSuperAdminNotification } from "../../superadmin-notifications/superadminNotification.service.js";
import { emitToSuperAdmin } from "../../../lib/socket.js";
import { getSetupStatus } from "./tenant.setup.service.js";
import { AuthError } from "../../../lib/access/access.errors.js";
import {
  ONBOARDING,
  ACCOUNT,
  CREATED_VIA,
  SUBSCRIPTION_GRACE,
  ACCESS_CODES,
} from "../../../lib/access/access.constants.js";
import {
  evaluateAccess,
  effectiveSubscription,
} from "../../../lib/access/evaluateAccess.js";
import { getAccessSettings } from "../../../lib/access/settings.js";
import {
  completeCredentials,
  pendingExpiryFrom,
} from "../../../lib/access/writers/onboarding.writer.js";
import {
  runInTx,
  lockTenant,
} from "../../../lib/access/writers/writer.shared.js";

// -----------------------------------------------------------
// ENV GUARD
// -----------------------------------------------------------
const isDev = process.env.NODE_ENV !== "production";

// -----------------------------------------------------------
// CONSTANTS & HELPERS
// -----------------------------------------------------------

// The fields that may be returned to a client. sanitizeTenant copies ONLY
// these keys out of a row.
const SAFE_TENANT_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  username: true,
  tenantName: true,
  onboardingStatus: true,
  accountStatus: true,
  onboardingStep: true,
  onboardingCompletedAt: true,
  createdVia: true,
  mustChangePassword: true,
  isEmailVerified: true,
  authProvider: true,
  phone: true,
  companySize: true,
  createdAt: true,
};

// What queries select. The password hash is loaded only so getSetupStatus can
// see whether a password exists; it is never copied into a response.
const TENANT_SELECT = {
  ...SAFE_TENANT_SELECT,
  password: true,
  tempPasswordExpiresAt: true,
};

// Include V2 subscription fields alongside tenant queries
const SUBSCRIPTION_INCLUDE = {
  subscription: {
    select: {
      planId: true,
      currentPlan: true,
      subscriptionStatus: true,
      billingCycle: true,
      planActivatedAt: true,
      planPeriodStart: true,
      planPeriodEnd: true,
      planSource: true,
      moneyReceived: true,
      graceEndsAt: true,
      autopayStatus: true,
      cancelRequestedAt: true,
      dataDeletionDate: true,
      plan: {
        select: {
          id: true,
          name: true,
          planType: true,
          visibility: true,
          status: true,
          badgeText: true,
        },
      },
    },
  },
};

// A tenant with no subscription row yet is treated as subscription NONE.
const NO_SUBSCRIPTION = Object.freeze({
  subscriptionStatus: "NONE",
  planPeriodEnd: null,
  graceEndsAt: null,
});

// The one place this service turns a tenant row into an access decision.
// Callers must have proven identity (password or provider token) first.
const accessFor = (tenant, now = new Date()) =>
  evaluateAccess(tenant, tenant.subscription || NO_SUBSCRIPTION, now);

const sanitizeTenant = (tenant) => {
  if (!tenant) return null;
  const now = new Date();

  const safe = {};
  for (const key of Object.keys(SAFE_TENANT_SELECT)) {
    if (key in tenant) safe[key] = tenant[key];
  }

  const sub = tenant.subscription || null;
  const eff = effectiveSubscription(sub || NO_SUBSCRIPTION, now);
  const access = accessFor(tenant, now);

  const summary = {
    planId: sub?.planId || null,
    planName: sub?.plan?.name || sub?.currentPlan || null,
    planType: sub?.plan?.planType || null,
    // Stored value, except EXPIRED / GRACE_PERIOD which follow the dates.
    subscriptionStatus: eff.inGrace ? SUBSCRIPTION_GRACE : eff.state,
    inGrace: eff.inGrace,
    billingCycle: sub?.billingCycle || null,
    planSource: sub?.planSource || null,
    moneyReceived: Boolean(sub?.moneyReceived),
    planActivatedAt: sub?.planActivatedAt || null,
    planPeriodStart: sub?.planPeriodStart || null,
    planPeriodEnd: sub?.planPeriodEnd || null,
    graceEndsAt: sub?.graceEndsAt || null,
    autopayStatus: sub?.autopayStatus || "NOT_APPLICABLE",
    cancelRequestedAt: sub?.cancelRequestedAt || null,
    dataDeletionDate: sub?.dataDeletionDate || null,
  };

  Object.assign(safe, summary);
  safe.subscription = sub ? { ...summary, plan: sub.plan || null } : null;

  // What the client may do right now. The client never derives this.
  safe.access = {
    state: access.state,
    code: access.code,
    message: access.message,
    notice: access.notice,
    canUseApp: access.canUseApp,
    canUseBilling: access.canUseBilling,
    canUseSetup: access.canUseSetup,
    passwordChangeOnly: access.passwordChangeOnly,
    billingOnly: access.billingOnly,
  };

  // `tenant` here is the full row (TENANT_SELECT), so password presence is known.
  safe.setup = getSetupStatus(tenant);
  return safe;
};

const buildTokenPayload = (tenant) => ({
  id: tenant.id,
  email: tenant.email,
  type: "TENANT",
});

// Opens a session for the owner. Signing in again replaces the owner's
// previous session (and only theirs). ctx = { platform, userAgent, ip }.
const issueTokens = async (tenant, ctx = {}) => {
  const session = await issueSession({
    accessClaims: buildTokenPayload(tenant),
    platform: platformFrom(ctx.platform),
    userAgent: ctx.userAgent || null,
    ipAddress: ctx.ip || null,
  });
  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  };
};

// Refresh failures the client should be able to tell apart.
const REFRESH_FAILURE = {
  REPLACED: {
    code: ACCESS_CODES.SESSION_REPLACED,
    message:
      "You were signed out because this account was signed in on another device.",
  },
  ACCOUNT_BLOCKED: {
    code: ACCESS_CODES.ACCOUNT_BLOCKED,
    message: "This account has been blocked.",
  },
};

// Throws the coded error when the tenant may not log in at all.
const assertCanLogin = (access) => {
  if (!access.canLogin) {
    throw AuthError.fromCode(access.code, access.message);
  }
};

// A temporary password (admin-created tenant) is valid for a limited time.
// Checked only after the password is proven. The way out is "Forgot password"
// (which clears the flag) or an admin regenerating it.
const isTempPasswordExpired = (tenant, now = new Date()) =>
  Boolean(tenant.mustChangePassword) &&
  tenant.tempPasswordExpiresAt != null &&
  new Date(tenant.tempPasswordExpiresAt).getTime() <= now.getTime();

const tempPasswordExpiredError = () =>
  new AuthError(
    'Your temporary password has expired. Use "Forgot password" to set a new one, or ask your administrator to issue a new one.',
    401,
    "TEMP_PASSWORD_EXPIRED",
  );

const assertTempPasswordUsable = (tenant) => {
  if (isTempPasswordExpired(tenant)) throw tempPasswordExpiredError();
};

// Written on every successful login. A PENDING signup also gets its
// time limit restarted, so someone actively in the wizard is not purged.
const touchLogin = async (tenant, now = new Date()) => {
  const data = { lastLoginAt: now };
  if (tenant.onboardingStatus === ONBOARDING.PENDING) {
    const settings = await getAccessSettings({});
    data.pendingExpiresAt = pendingExpiryFrom(now, settings);
  }
  await prisma.tenant.update({ where: { id: tenant.id }, data });
};

// PENDING -> ONBOARDING the moment username AND password both exist.
// Call inside a transaction after the tenant row is locked.
const completeCredentialsIfReady = async (tx, tenantId) => {
  const row = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { onboardingStatus: true, username: true, password: true },
  });
  if (
    row &&
    row.onboardingStatus === ONBOARDING.PENDING &&
    row.username &&
    row.password
  ) {
    await completeCredentials(tx, tenantId);
    return true;
  }
  return false;
};

// -- Onboarding wizard order (V2) --
// onboardingStep is the next step the user should be shown:
// 1 account, 2 verify email, 3 credentials/profile, 4 company, 5 workspace.
// A submit for step N is accepted only once the pointer has reached N, and
// the pointer never moves backwards. COMPLETED tenants re-running the setup
// wizard (SETUP_GATE) are not bound by it.
const MAX_WIZARD_STEP = 5;

const assertStepReached = (tenant, step) => {
  if (tenant.onboardingStatus === ONBOARDING.COMPLETED) return;
  if ((tenant.onboardingStep || 1) < step) {
    throw AuthError.fromCode(
      "ILLEGAL_TRANSITION",
      `Please finish the previous onboarding step first (current step ${tenant.onboardingStep || 1}, requested ${step}).`,
    );
  }
};

const nextPointer = (current, submitted) =>
  Math.min(Math.max(current || 1, submitted + 1), MAX_WIZARD_STEP);

// What to write on an existing tenant when a provider login/signup matches it.
// An unverified LOCAL signup is taken over by the provider: the provider proves
// who owns the email, so whoever typed a password at signup loses it.
const providerLinkData = (tenant, provider, providerId) => {
  const providerIdField = provider === "GOOGLE" ? "googleId" : "facebookId";
  const data = {};

  if (!tenant[providerIdField] && providerId) {
    data[providerIdField] = providerId;
  }

  if (tenant.authProvider === "LOCAL" && !tenant.isEmailVerified) {
    data.password = null;
    data.isEmailVerified = true;
    data.authProvider = provider;
    data.mustChangePassword = false;
    data.tempPasswordEnc = null;
    data.tempPasswordExpiresAt = null;
    data.otpHash = null;
    data.otpExpiresAt = null;
    data.otpAttempts = 0;
  }
  return data;
};

const checkEmailAcrossActors = async (email) => {
  const [tenant, user, superAdmin] = await Promise.all([
    prisma.tenant.findFirst({
      where: { email, deletedAt: null },
      select: { id: true },
    }),
    prisma.user.findFirst({
      where: { email, deletedAt: null },
      select: { id: true },
    }),
    prisma.superAdmin.findFirst({
      where: { email },
      select: { id: true },
    }),
  ]);
  return { tenant, user, superAdmin };
};

const logAuth = (fields) =>
  createAuditLog({
    module: "AUTH",
    actorName: fields.actorName || fields.actorEmail || "unknown",
    ...fields,
  }).catch(() => {});

const notifySRAdmin = async (type, title, message, metadata) => {
  try {
    await createSuperAdminNotification({ type, title, message, metadata });
    emitToSuperAdmin("new_notification", { type, title, message });
  } catch {
    // Non-blocking
  }
};

// -----------------------------------------------------------
// 1. SIGNUP (Email + Password)
// -----------------------------------------------------------
export const signupService = async ({
  email,
  password,
  recaptchaToken,
  ip,
  userAgent,
  platform,
}) => {
  // -- reCAPTCHA --
  const captchaOk = await verifyRecaptcha(recaptchaToken, "signup");
  if (!captchaOk) throw new AuthError("reCAPTCHA verification failed", 403);

  // -- Normalize --
  const normalizedEmail = email.toLowerCase().trim();

  // -- Check existence across all actor tables --
  const { tenant, user, superAdmin } =
    await checkEmailAcrossActors(normalizedEmail);

  if (tenant) {
    const fullTenant = await prisma.tenant.findFirst({
      where: { id: tenant.id, deletedAt: null },
      select: {
        ...TENANT_SELECT,
        ...SUBSCRIPTION_INCLUDE,
      },
    });

    // -- Refuse email signup on OAuth-only (no-password) accounts --
    if (fullTenant && !fullTenant.password) {
      throw new AuthError(
        "This email is registered with a social login. Please sign in with your social provider.",
        409,
        "OAUTH_ACCOUNT_EXISTS",
      );
    }

    // -- Auto-resume an unfinished SELF signup --
    // Only when the password proves it is the same person. A wrong password,
    // a finished account, a blocked account and an admin-created account all
    // fall through to the same "already exists" answer below, so this
    // endpoint reveals no state. Admin-created tenants must use the login
    // path (temp-password expiry and forced change are enforced there).
    if (
      fullTenant &&
      fullTenant.createdVia === CREATED_VIA.SELF &&
      fullTenant.onboardingStatus !== ONBOARDING.COMPLETED &&
      fullTenant.accountStatus === ACCOUNT.ACTIVE &&
      (await comparePassword(password, fullTenant.password))
    ) {
      assertCanLogin(accessFor(fullTenant));
      await touchLogin(fullTenant);

      const tokens = await issueTokens(fullTenant, { platform, userAgent, ip });

      logAuth({
        actorId: fullTenant.id,
        actorType: "TENANT",
        actorEmail: normalizedEmail,
        action: "LOGIN_SUCCESS",
        description: "Tenant resumed onboarding via signup",
        ipAddress: ip,
        userAgent,
        tenantId: fullTenant.id,
      });

      return {
        tenant: sanitizeTenant(fullTenant),
        ...tokens,
        requiresOnboarding: true,
        isResuming: true,
        onboardingStep: fullTenant.onboardingStep,
      };
    }

    throw new AuthError(
      "An account with this email already exists. Please log in.",
      409,
    );
  }
  if (user) {
    throw new AuthError(
      "This email is registered as an agent account. Please use a different email or contact your admin.",
      409,
    );
  }
  if (superAdmin) {
    throw new AuthError(
      "An account with this email already exists. Please log in.",
      409,
    );
  }

  // -- Hash password --
  const hashedPassword = await hashPassword(password);

  // -- Generate the first verification OTP --
  const plainOtp = generateOTP();
  const hashedOtp = hashOTP(plainOtp);
  const otpExpiry = getOTPExpiry();

  // -- Create tenant: PENDING until username + password both exist --
  const now = new Date();
  const settings = await getAccessSettings({});

  let newTenant;
  try {
    newTenant = await prisma.tenant.create({
      data: {
        email: normalizedEmail,
        password: hashedPassword,
        onboardingStatus: ONBOARDING.PENDING,
        accountStatus: ACCOUNT.ACTIVE,
        createdVia: CREATED_VIA.SELF,
        onboardingStep: 2, // next step to show: verify email
        isEmailVerified: false,
        pendingExpiresAt: pendingExpiryFrom(now, settings),
        lastLoginAt: now,
        otpHash: hashedOtp,
        otpExpiresAt: otpExpiry,
        otpAttempts: 0,
      },
      select: {
        ...TENANT_SELECT,
        ...SUBSCRIPTION_INCLUDE,
      },
    });
  } catch (err) {
    // Two simultaneous signups with the same email: the unique index decides.
    if (err?.code === "P2002") {
      throw new AuthError(
        "An account with this email already exists. Please log in.",
        409,
      );
    }
    throw err;
  }

  try {
    await sendVerificationOtpEmail(normalizedEmail, plainOtp);
  } catch (err) {
    if (isDev) {
      console.error("[signup] OTP email send failed:", err.message);
      console.log(`[DEV] Signup OTP for ${normalizedEmail}: ${plainOtp}`);
    } else {
      console.error("[signup] OTP email send failed:", err.message);
    }
    // Don't throw: account is created, user can request a resend
  }

  // -- Issue tokens --
  const tokens = await issueTokens(newTenant, { platform, userAgent, ip });

  // -- Audit + Notify (non-blocking) --
  logAuth({
    actorId: newTenant.id,
    actorType: "TENANT",
    actorName: normalizedEmail,
    actorEmail: normalizedEmail,
    action: "SIGNUP",
    description: "New tenant account created via email signup",
    ipAddress: ip,
    userAgent,
    tenantId: newTenant.id,
  });

  notifySRAdmin(
    "tenant_registered",
    "New Tenant Signup",
    `${normalizedEmail} created a new account`,
    { tenantId: newTenant.id, email: normalizedEmail },
  );

  return {
    tenant: sanitizeTenant(newTenant),
    ...tokens,
    requiresOnboarding: true,
  };
};

// -----------------------------------------------------------
// 2. LOGIN (Email or Username + Password)
// -----------------------------------------------------------
export const loginService = async ({
  identifier,
  email,
  password,
  recaptchaToken,
  ip,
  userAgent,
  platform,
}) => {
  // -- reCAPTCHA --
  const captchaOk = await verifyRecaptcha(recaptchaToken, "login");
  if (!captchaOk) throw new AuthError("reCAPTCHA verification failed", 403);

  const loginId = identifier || email;
  if (!loginId) throw new AuthError("Email or username is required", 400);

  // -- Detect identifier type --
  const trimmed = loginId.trim();
  const isEmail = trimmed.includes("@");

  const where = isEmail
    ? { email: trimmed.toLowerCase(), deletedAt: null }
    : { username: { equals: trimmed, mode: "insensitive" }, deletedAt: null };

  const tenant = await prisma.tenant.findFirst({
    where,
    select: {
      ...TENANT_SELECT,
      ...SUBSCRIPTION_INCLUDE,
    },
  });

  // -- Not found --
  if (!tenant) {
    throw new AuthError("Invalid credentials", 401);
  }

  // -- OAuth-only account (no password set) --
  if (!tenant.password) {
    const provider = tenant.authProvider || "social";
    throw new AuthError(
      `This account uses ${provider.toLowerCase()} login. Please sign in with ${provider}.`,
      400,
    );
  }

  // -- Verify password --
  const passwordMatch = await comparePassword(password, tenant.password);
  if (!passwordMatch) {
    logAuth({
      actorId: tenant.id,
      actorType: "TENANT",
      actorName: tenant.email,
      actorEmail: tenant.email,
      action: "LOGIN_FAILED",
      description: "Invalid password attempt",
      ipAddress: ip,
      userAgent,
      tenantId: tenant.id,
    });
    throw new AuthError("Invalid credentials", 401);
  }

  // -- Account state (only now that the password is proven) --
  const access = accessFor(tenant);
  assertCanLogin(access);
  assertTempPasswordUsable(tenant);

  await touchLogin(tenant);

  // -- Issue tokens (replaces this owner's previous session) --
  const tokens = await issueTokens(tenant, { platform, userAgent, ip });

  // -- Onboarding gate (PENDING and ONBOARDING both resume the wizard) --
  const requiresOnboarding = tenant.onboardingStatus !== ONBOARDING.COMPLETED;

  // -- Audit --
  logAuth({
    actorId: tenant.id,
    actorType: "TENANT",
    actorName:
      `${tenant.firstName || ""} ${tenant.lastName || ""}`.trim() ||
      tenant.email,
    actorEmail: tenant.email,
    action: "LOGIN_SUCCESS",
    description: `Tenant logged in via ${isEmail ? "email" : "username"}`,
    ipAddress: ip,
    userAgent,
    tenantId: tenant.id,
  });

  return {
    tenant: sanitizeTenant(tenant),
    ...tokens,
    requiresUsername: false, // legacy field kept for shape; usernames are mandatory now
    requiresOnboarding,
    passwordChangeRequired: access.passwordChangeOnly,
  };
};

// -----------------------------------------------------------
// 3. LOGOUT
//    Idempotent. Works from the refresh token (cookie / body) or, when
//    there is no cookie, from the session id carried by the access token.
// -----------------------------------------------------------
export const logoutService = async ({
  refreshToken = null,
  sessionId = null,
  tenantId = null,
}) => {
  const { ended, session } = await logoutSession({ refreshToken, sessionId });

  if (ended) {
    const id = session?.tenantId || tenantId;
    logAuth({
      actorId: id,
      actorType: "TENANT",
      actorEmail: "unknown",
      action: "LOGOUT",
      description: "Tenant logged out",
      tenantId: id,
    });
  }

  return { message: "Logged out successfully" };
};

// -----------------------------------------------------------
// 4. REFRESH TOKEN
//    Same session, new tokens. A refresh token that was already used,
//    or whose session was ended, is refused.
// -----------------------------------------------------------
export const refreshTokenService = async ({ refreshToken }) => {
  // -- Token, session row, and "is this still the current token" --
  const resolved = await resolveRefresh(refreshToken, "TENANT");
  if (!resolved.ok) {
    const failure = REFRESH_FAILURE[resolved.reason];
    if (failure) throw new AuthError(failure.message, 401, failure.code);
    throw new AuthError("Invalid or expired refresh token", 401);
  }

  const sessionId = resolved.session.id;
  const tenantId = resolved.claims.id;

  // -- Verify tenant still exists and may still log in --
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, deletedAt: null },
    select: { ...TENANT_SELECT, ...SUBSCRIPTION_INCLUDE },
  });

  if (!tenant) {
    await endSessions(SCOPE.owner(tenantId), REVOKE_REASON.ACCOUNT_DELETED);
    throw new AuthError("Tenant account not found", 401);
  }

  const access = accessFor(tenant);
  if (!access.canLogin) {
    await endSessions(
      SCOPE.owner(tenantId),
      tenant.accountStatus !== ACCOUNT.ACTIVE
        ? REVOKE_REASON.ACCOUNT_BLOCKED
        : REVOKE_REASON.EXPIRED,
    );
    throw AuthError.fromCode(access.code, access.message);
  }

  if (isTempPasswordExpired(tenant)) {
    await endSessions(SCOPE.owner(tenantId), REVOKE_REASON.EXPIRED);
    throw tempPasswordExpiredError();
  }

  // -- Rotate: compare-and-swap, so two simultaneous refreshes cannot both win --
  const claims = buildTokenPayload(tenant);
  const newRefreshToken = await mintRefreshToken(sessionId, claims);
  const rotated = await rotateRefreshToken({
    sessionId,
    oldToken: refreshToken,
    newToken: newRefreshToken,
  });
  if (!rotated) {
    throw new AuthError("Invalid or expired refresh token", 401);
  }

  const accessToken = await mintAccessToken(sessionId, claims);

  return {
    accessToken,
    refreshToken: newRefreshToken,
    tenant: sanitizeTenant(tenant),
  };
};

// -----------------------------------------------------------
// 5. OAUTH SIGNUP (Google / Facebook)
//    Creates account if new, auto-logins if existing
// -----------------------------------------------------------
export const oauthSignupService = async ({
  email,
  firstName,
  lastName,
  provider, // "GOOGLE" | "FACEBOOK"
  providerId,
  recaptchaToken,
  ip,
  userAgent,
  platform,
}) => {
  // -- reCAPTCHA --
  const captchaOk = await verifyRecaptcha(recaptchaToken, "signup");
  if (!captchaOk) throw new AuthError("reCAPTCHA verification failed", 403);

  const normalizedEmail = email ? email.toLowerCase().trim() : null;
  const providerIdField = provider === "GOOGLE" ? "googleId" : "facebookId";

  const tenantSelect = {
    ...TENANT_SELECT,
    googleId: true,
    facebookId: true,
    ...SUBSCRIPTION_INCLUDE,
  };

  // -- 1. Lookup by provider ID first (source of truth) --
  let existingTenant = null;

  if (providerId) {
    existingTenant = await prisma.tenant.findFirst({
      where: { [providerIdField]: providerId, deletedAt: null },
      select: tenantSelect,
    });
  }

  // -- 2. Fallback: lookup by email --
  if (!existingTenant && normalizedEmail) {
    existingTenant = await prisma.tenant.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
      select: tenantSelect,
    });
  }

  // -- 3. No email and no provider-ID match: need email from user --
  if (!existingTenant && !normalizedEmail) {
    throw new AuthError(
      "We couldn't get your email from Facebook. Please provide it manually.",
      422,
      "EMAIL_REQUIRED",
    );
  }

  if (existingTenant) {
    // Account state. The provider proved who this is (Google's
    // email_verified is checked in the controller), so the real reason is
    // shown. A deleted account gets the generic invalid-credentials answer.
    assertCanLogin(accessFor(existingTenant));

    // Same provider, different ID: reject
    const existingProviderId =
      provider === "GOOGLE"
        ? existingTenant.googleId
        : existingTenant.facebookId;

    if (existingProviderId && existingProviderId !== providerId) {
      throw new AuthError(
        `This email is already linked to a different ${provider.toLowerCase()} account.`,
        409,
        "PROVIDER_MISMATCH",
      );
    }

    // Provider ID linking and the unverified-LOCAL takeover rule live in
    // providerLinkData.
    const linkData = providerLinkData(existingTenant, provider, providerId);

    if (Object.keys(linkData).length > 0) {
      await prisma.tenant.update({
        where: { id: existingTenant.id },
        data: linkData,
      });
      // The squatter's password is gone; so are their sessions.
      if (linkData.password === null) {
        await endSessions(
          SCOPE.owner(existingTenant.id),
          REVOKE_REASON.PASSWORD_CHANGED,
        );
      }
    }

    // Re-fetch with updated fields
    const linkedTenant = await prisma.tenant.findFirst({
      where: { id: existingTenant.id, deletedAt: null },
      select: { ...TENANT_SELECT, ...SUBSCRIPTION_INCLUDE },
    });

    const linkedAccess = accessFor(linkedTenant);
    assertCanLogin(linkedAccess);
    await touchLogin(linkedTenant);

    const tokens = await issueTokens(linkedTenant, {
      platform,
      userAgent,
      ip,
    });
    const requiresOnboarding =
      linkedTenant.onboardingStatus !== ONBOARDING.COMPLETED;

    return {
      tenant: sanitizeTenant(linkedTenant),
      ...tokens,
      isNew: false,
      requiresOnboarding,
      passwordChangeRequired: linkedAccess.passwordChangeOnly,
    };
  }

  // -- Check other actor tables --
  const { user, superAdmin } = await checkEmailAcrossActors(normalizedEmail);

  if (user) {
    throw new AuthError(
      "This email is registered as an agent account. Please use a different email.",
      409,
    );
  }
  if (superAdmin) {
    throw new AuthError("An account with this email already exists.", 409);
  }

  // -- Create new tenant: PENDING until username + password both exist --
  const now = new Date();
  const settings = await getAccessSettings({});
  const newTenant = await prisma.tenant
    .create({
      data: {
        email: normalizedEmail,
        firstName: firstName || null,
        lastName: lastName || null,
        password: null, // OAuth-only, no password
        authProvider: provider,
        ...(provider === "GOOGLE" ? { googleId: providerId || null } : {}),
        ...(provider === "FACEBOOK" ? { facebookId: providerId || null } : {}),
        onboardingStatus: ONBOARDING.PENDING,
        accountStatus: ACCOUNT.ACTIVE,
        createdVia: CREATED_VIA.SELF,
        // The provider already proved the email, so there is no OTP step:
        // the wizard starts at the credentials step.
        onboardingStep: 3,
        isEmailVerified: true, // OAuth email is pre-verified by provider
        pendingExpiresAt: pendingExpiryFrom(now, settings),
        lastLoginAt: now,
      },
      select: { ...TENANT_SELECT, ...SUBSCRIPTION_INCLUDE },
    })
    .catch((err) => {
      // Two simultaneous signups: the unique indexes decide.
      if (err?.code === "P2002") {
        throw new AuthError(
          "An account with this email already exists. Please log in.",
          409,
        );
      }
      throw err;
    });

  const tokens = await issueTokens(newTenant, { platform, userAgent, ip });

  // -- Audit + Notify --
  logAuth({
    actorId: newTenant.id,
    actorType: "TENANT",
    actorName: `${firstName || ""} ${lastName || ""}`.trim() || normalizedEmail,
    actorEmail: normalizedEmail,
    action: "SIGNUP",
    description: `New tenant account created via ${provider} OAuth`,
    ipAddress: ip,
    userAgent,
    tenantId: newTenant.id,
  });

  notifySRAdmin(
    "tenant_registered",
    "New Tenant Signup (OAuth)",
    `${normalizedEmail} signed up via ${provider}`,
    { tenantId: newTenant.id, email: normalizedEmail, provider },
  );

  return {
    tenant: sanitizeTenant(newTenant),
    ...tokens,
    isNew: true,
    requiresOnboarding: true,
  };
};

// -----------------------------------------------------------
// 6. OAUTH LOGIN (Google / Facebook)
//    Provider-ID-first lookup, then email fallback.
//    Returns ACCOUNT_NOT_FOUND if no match.
// -----------------------------------------------------------
export const oauthLoginService = async ({
  email,
  provider, // "GOOGLE" | "FACEBOOK"
  providerId,
  ip,
  userAgent,
  platform,
}) => {
  const normalizedEmail = email ? email.toLowerCase().trim() : null;
  const providerIdField = provider === "GOOGLE" ? "googleId" : "facebookId";

  const tenantSelect = {
    ...TENANT_SELECT,
    googleId: true,
    facebookId: true,
    ...SUBSCRIPTION_INCLUDE,
  };

  let tenant = null;

  // -- 1. Lookup by provider ID (source of truth) --
  if (providerId) {
    tenant = await prisma.tenant.findFirst({
      where: { [providerIdField]: providerId, deletedAt: null },
      select: tenantSelect,
    });
  }

  // -- 2. Fallback: lookup by email (linking happens after the state check) --
  if (!tenant && normalizedEmail) {
    tenant = await prisma.tenant.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
      select: tenantSelect,
    });
  }

  // -- 3. No match --
  if (!tenant) {
    throw new AuthError(
      "No account found. Please sign up first.",
      404,
      "ACCOUNT_NOT_FOUND",
    );
  }

  // -- A different provider account on the same email is not this person --
  if (
    tenant[providerIdField] &&
    providerId &&
    tenant[providerIdField] !== providerId
  ) {
    throw new AuthError(
      `This email is already linked to a different ${provider.toLowerCase()} account.`,
      409,
      "PROVIDER_MISMATCH",
    );
  }

  // -- Account state (the provider token already proved identity) --
  assertCanLogin(accessFor(tenant));

  // -- Link the provider, then re-read so the response reflects it --
  const linkData = providerLinkData(tenant, provider, providerId);
  if (Object.keys(linkData).length > 0) {
    await prisma.tenant.update({ where: { id: tenant.id }, data: linkData });
    if (linkData.password === null) {
      await endSessions(SCOPE.owner(tenant.id), REVOKE_REASON.PASSWORD_CHANGED);
    }
    tenant = await prisma.tenant.findFirst({
      where: { id: tenant.id, deletedAt: null },
      select: tenantSelect,
    });
  }

  // -- Issue tokens --
  const access = accessFor(tenant);
  assertCanLogin(access);
  await touchLogin(tenant);

  const tokens = await issueTokens(tenant, { platform, userAgent, ip });
  const requiresOnboarding = tenant.onboardingStatus !== ONBOARDING.COMPLETED;

  logAuth({
    actorId: tenant.id,
    actorType: "TENANT",
    actorName:
      `${tenant.firstName || ""} ${tenant.lastName || ""}`.trim() ||
      tenant.email,
    actorEmail: tenant.email,
    action: "LOGIN_SUCCESS",
    description: `Tenant logged in via ${provider} OAuth`,
    ipAddress: ip,
    userAgent,
    tenantId: tenant.id,
  });

  return {
    tenant: sanitizeTenant(tenant),
    ...tokens,
    requiresOnboarding,
    passwordChangeRequired: access.passwordChangeOnly,
  };
};

// -----------------------------------------------------------
// 7. FORGOT PASSWORD
// -----------------------------------------------------------
export const forgotPasswordService = async ({ email, ip, userAgent }) => {
  const normalizedEmail = email.toLowerCase().trim();

  const tenant = await prisma.tenant.findFirst({
    where: { email: normalizedEmail, deletedAt: null },
    select: { id: true, email: true, accountStatus: true },
  });

  // -- Always return success (don't reveal if email exists) --
  if (!tenant) {
    return {
      message:
        "If an account with this email exists, a password reset link has been sent.",
    };
  }

  // -- A blocked account gets the same answer as an unknown email --
  if (tenant.accountStatus !== ACCOUNT.ACTIVE) {
    return {
      message:
        "If an account with this email exists, a password reset link has been sent.",
    };
  }

  // -- Generate token (plain for email, hash for DB) --
  const { token: plainToken, hash, expiresAt } = generateResetToken();

  // -- Store hash in DB --
  await prisma.tenant.update({
    where: { id: tenant.id },
    data: {
      resetToken: hash,
      resetTokenExpiry: expiresAt,
    },
  });

  // -- Send email with plain token --
  try {
    await sendPasswordResetEmail(normalizedEmail, plainToken, "TENANT");
  } catch (err) {
    console.error("[forgotPassword] Email send failed:", err.message);
    // Don't throw: don't reveal email delivery failures
  }

  logAuth({
    actorId: tenant.id,
    actorType: "TENANT",
    actorEmail: normalizedEmail,
    action: "PASSWORD_RESET_REQUESTED",
    description: "Password reset link requested",
    ipAddress: ip,
    userAgent,
    tenantId: tenant.id,
  });

  return {
    message:
      "If an account with this email exists, a password reset link has been sent.",
  };
};

// -----------------------------------------------------------
// 8. RESET PASSWORD
// -----------------------------------------------------------
export const resetPasswordService = async ({
  token,
  newPassword,
  ip,
  userAgent,
}) => {
  // -- Hash the incoming plain token --
  const hashedToken = hashResetToken(token);

  // -- Find tenant by hashed token + valid expiry --
  const tenant = await prisma.tenant.findFirst({
    where: {
      resetToken: hashedToken,
      resetTokenExpiry: { gt: new Date() },
      deletedAt: null,
    },
    select: { id: true, email: true },
  });

  if (!tenant) {
    throw new AuthError("Invalid or expired reset token", 400);
  }

  // -- Hash new password --
  const hashedPassword = await hashPassword(newPassword);

  // -- Update password, clear reset fields, and end every session in one
  //    transaction: the password never changes without the sessions going --
  const now = new Date();
  let revoked = null;
  await prisma.$transaction(async (tx) => {
    await tx.tenant.update({
      where: { id: tenant.id },
      data: {
        password: hashedPassword,
        passwordChangedAt: now,
        mustChangePassword: false,
        tempPasswordEnc: null,
        tempPasswordExpiresAt: null,
        resetToken: null,
        resetTokenExpiry: null,
      },
    });
    revoked = await revokeSessions(
      tx,
      SCOPE.owner(tenant.id),
      REVOKE_REASON.PASSWORD_CHANGED,
      { now },
    );
  });
  await revoked.purge();

  logAuth({
    actorId: tenant.id,
    actorType: "TENANT",
    actorEmail: tenant.email,
    action: "PASSWORD_RESET_COMPLETED",
    description: "Password successfully reset",
    ipAddress: ip,
    userAgent,
    tenantId: tenant.id,
  });

  return { message: "Password has been reset successfully. Please log in." };
};

// -----------------------------------------------------------
// 9. CHECK USERNAME AVAILABILITY
// -----------------------------------------------------------
export const checkUsernameService = async ({ username, email, tenantId }) => {
  const formatError = validateUsernameFormat(username);
  if (formatError) {
    return { available: false, reason: formatError };
  }

  const available = await isUsernameAvailable(username, {
    excludeTenantId: tenantId,
  });
  if (available) {
    return { available: true };
  }

  // Username taken: generate 3 alternatives for the frontend
  const suggestions = await generateSuggestions("", "", email || "");
  return { available: false, suggestions };
};

// -----------------------------------------------------------
// 10. USERNAME SUGGESTIONS
// -----------------------------------------------------------
export const usernameSuggestionsService = async ({
  firstName,
  lastName,
  email,
}) => {
  let fn = firstName;
  let ln = lastName;

  // If names are empty but email is provided, derive from email
  if ((!fn || !fn.trim()) && (!ln || !ln.trim()) && email) {
    const parsed = parseEmailForName(email);
    fn = parsed.firstName;
    ln = parsed.lastName;
  }

  const suggestions = await generateSuggestions(fn, ln, email);
  return { suggestions };
};

// -----------------------------------------------------------
// 11. UPDATE PROFILE (wizard step 3)
//     firstName + lastName + username
// -----------------------------------------------------------
export const updateProfileService = async ({
  tenantId,
  firstName,
  lastName,
  username,
}) => {
  // -- Validate username --
  const formatError = validateUsernameFormat(username);
  if (formatError) {
    throw new AuthError(formatError, 422);
  }
  const wanted = (username || "").toLowerCase().trim();

  const available = await isUsernameAvailable(username, {
    excludeTenantId: tenantId,
  });
  if (!available) {
    throw new AuthError("This username is already taken", 409);
  }

  // -- Update tenant: step guard, username freeze and PENDING -> ONBOARDING
  // all decided under the tenant row lock --
  const safeFirstName = (firstName || "").trim();
  const safeLastName = (lastName || "").trim();

  const updated = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);

    const current = await tx.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
      select: {
        id: true,
        username: true,
        password: true,
        onboardingStatus: true,
        onboardingStep: true,
        createdVia: true,
      },
    });
    if (!current) throw new AuthError("Tenant not found", 404);

    assertStepReached(current, 3);

    // Username: changeable until COMPLETED [D10]; admin-created tenants
    // never change it [D12]. Re-sending the same value is a no-op.
    const changing = (current.username || "").toLowerCase() !== wanted;
    if (current.username && changing) {
      const frozen =
        current.onboardingStatus === ONBOARDING.COMPLETED ||
        current.createdVia === CREATED_VIA.ADMIN;
      if (frozen) {
        throw AuthError.fromCode(
          "INVALID_ARGUMENT",
          "Your username can no longer be changed.",
        );
      }
    }

    // Credentials are done once a username (set just now) and a password exist.
    const credentialsDone =
      current.onboardingStatus !== ONBOARDING.PENDING ||
      Boolean(current.password);

    const data = {
      firstName: safeFirstName,
      lastName: safeLastName,
    };
    if (!current.username || changing) data.username = wanted;
    if (credentialsDone && (current.onboardingStep || 1) < 4) {
      data.onboardingStep = 4;
    }

    try {
      await tx.tenant.update({ where: { id: tenantId }, data });
    } catch (err) {
      if (err?.code === "P2002") {
        throw new AuthError("This username is already taken", 409);
      }
      throw err;
    }

    await completeCredentialsIfReady(tx, tenantId);

    return tx.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
      select: { ...TENANT_SELECT, ...SUBSCRIPTION_INCLUDE },
    });
  });

  logAuth({
    actorId: tenantId,
    actorType: "TENANT",
    actorName: `${safeFirstName} ${safeLastName}`.trim() || updated.email,
    actorEmail: updated.email,
    action: "PROFILE_UPDATED",
    description: "Onboarding profile: name and username set",
    tenantId,
  });

  return { tenant: sanitizeTenant(updated) };
};

// -----------------------------------------------------------
// 12. VERIFY EMAIL OTP (wizard step 2)
// -----------------------------------------------------------
export const verifyEmailOtpService = async ({ tenantId, otp }) => {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, deletedAt: null },
    select: {
      id: true,
      email: true,
      otpHash: true,
      otpExpiresAt: true,
      otpAttempts: true,
      isEmailVerified: true,
      onboardingStep: true,
    },
  });

  if (!tenant) {
    throw new AuthError("Tenant not found", 404);
  }

  if (tenant.isEmailVerified) {
    // A provider login can verify the email while the wizard pointer is still
    // on "verify email". Catch the pointer up so step 3 is not refused forever.
    const caughtUp = nextPointer(tenant.onboardingStep, 2);
    const row = await prisma.tenant.update({
      where: { id: tenantId },
      data:
        caughtUp !== tenant.onboardingStep ? { onboardingStep: caughtUp } : {},
      select: { ...TENANT_SELECT, ...SUBSCRIPTION_INCLUDE },
    });
    return {
      message: "Email already verified",
      alreadyVerified: true,
      tenant: sanitizeTenant(row),
    };
  }

  // -- Dev fallback: accept "0000" when SES sandbox blocks emails --
  // Must be checked BEFORE expiry/attempt/hash validation
  const isDevBypass = isDev && otp === "0000";

  if (!isDevBypass) {
    if (!tenant.otpHash || !tenant.otpExpiresAt) {
      throw new AuthError("No OTP found. Please request a new one.", 400);
    }

    if (new Date() > tenant.otpExpiresAt) {
      throw new AuthError("OTP has expired. Please request a new one.", 400);
    }

    // -- Attempt limiting --
    const MAX_OTP_ATTEMPTS = 3;
    if (tenant.otpAttempts >= MAX_OTP_ATTEMPTS) {
      throw new AuthError(
        "Too many failed attempts. Please request a new OTP.",
        429,
      );
    }

    const isValid = verifyOTP(otp, tenant.otpHash);
    if (!isValid) {
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { otpAttempts: { increment: 1 } },
      });
      const remaining = MAX_OTP_ATTEMPTS - tenant.otpAttempts - 1;
      throw new AuthError(
        remaining > 0
          ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
          : "Too many failed attempts. Please request a new OTP.",
        400,
      );
    }
  }

  // -- Mark verified + advance step --
  const updated = await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      isEmailVerified: true,
      otpHash: null,
      otpExpiresAt: null,
      otpAttempts: 0,
      onboardingStep: nextPointer(tenant.onboardingStep, 2),
    },
    select: { ...TENANT_SELECT, ...SUBSCRIPTION_INCLUDE },
  });

  logAuth({
    actorId: tenantId,
    actorType: "TENANT",
    actorEmail: tenant.email,
    action: "EMAIL_VERIFIED",
    description: "Email verified via OTP",
    tenantId,
  });

  return { tenant: sanitizeTenant(updated) };
};

// -----------------------------------------------------------
// 13. RESEND OTP
// -----------------------------------------------------------
export const resendOtpService = async ({ tenantId }) => {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, deletedAt: null },
    select: {
      id: true,
      email: true,
      isEmailVerified: true,
      otpExpiresAt: true,
    },
  });

  if (!tenant) throw new AuthError("Tenant not found", 404);
  if (tenant.isEmailVerified) {
    throw new AuthError("Email is already verified", 400);
  }

  // -- Rate limit: don't resend if last OTP is still fresh (< 60s old) --
  if (tenant.otpExpiresAt) {
    const otpAge = tenant.otpExpiresAt.getTime() - getOTPExpiry().getTime();
    // getOTPExpiry() returns now + 10min. If stored expiry is close to that,
    // the OTP was recently generated.
    if (otpAge > -60 * 1000) {
      throw new AuthError("Please wait before requesting a new OTP", 429);
    }
  }

  // -- Generate + store + send --
  const plainOtp = generateOTP();
  const hashedOtp = hashOTP(plainOtp);
  const expiry = getOTPExpiry();

  await prisma.tenant.update({
    where: { id: tenantId },
    data: { otpHash: hashedOtp, otpExpiresAt: expiry, otpAttempts: 0 },
  });

  try {
    await sendVerificationOtpEmail(tenant.email, plainOtp);
  } catch (err) {
    if (isDev) {
      console.error("[resendOtp] Email send failed (sandbox?):", err.message);
      console.log(`[DEV] Real OTP: ${plainOtp} | Fallback: 0000`);
      // Don't throw: user can enter 0000 or the real OTP from console
    } else {
      console.error("[resendOtp] Email send failed:", err.message);
      throw new AuthError(
        "Failed to send verification email. Please try again.",
        500,
      );
    }
  }

  return { message: "Verification OTP sent to your email" };
};

// -----------------------------------------------------------
// 14. UPDATE ONBOARDING STEP (company = 4, workspace = 5)
// -----------------------------------------------------------
export const updateOnboardingStepService = async ({
  tenantId,
  step,
  data = {},
}) => {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, deletedAt: null },
    select: {
      id: true,
      email: true,
      onboardingStep: true,
      onboardingStatus: true,
    },
  });

  if (!tenant) throw new AuthError("Tenant not found", 404);

  // -- Validate step progression --
  const targetStep = Number(step);
  if (
    !Number.isInteger(targetStep) ||
    targetStep < 4 ||
    targetStep > MAX_WIZARD_STEP
  ) {
    throw new AuthError("Invalid onboarding step", 422);
  }

  // Credentials must exist before the company/workspace steps.
  if (tenant.onboardingStatus === ONBOARDING.PENDING) {
    throw AuthError.fromCode(
      "ILLEGAL_TRANSITION",
      "Please set your username and password first.",
    );
  }
  assertStepReached(tenant, targetStep);

  // -- Whitelist of allowed Tenant fields per step --
  const ALLOWED_FIELDS = {
    4: ["tenantName", "websiteUrl"],
    5: ["phone", "companySize", "useCase", "industry", "country", "address"],
  };

  // Finishing step 5 does NOT complete onboarding. COMPLETED happens only on
  // the first plan activation (trial, purchase or admin assignment).
  const updateData = {
    onboardingStep: nextPointer(tenant.onboardingStep, targetStep),
  };

  // Save step-specific data fields
  const allowed = ALLOWED_FIELDS[targetStep] || [];
  for (const key of allowed) {
    if (data[key] !== undefined) {
      updateData[key] = data[key];
    }
  }

  const updated = await prisma.tenant.update({
    where: { id: tenantId },
    data: updateData,
    select: { ...TENANT_SELECT, ...SUBSCRIPTION_INCLUDE },
  });

  logAuth({
    actorId: tenantId,
    actorType: "TENANT",
    actorEmail: tenant.email,
    action: "ONBOARDING_STEP_UPDATED",
    description: `Onboarding step ${targetStep} saved`,
    tenantId,
  });

  return { tenant: sanitizeTenant(updated) };
};

// -----------------------------------------------------------
// 15. SET PASSWORD (OAuth users setting password for first time)
// -----------------------------------------------------------
export const setPasswordService = async ({ tenantId, newPassword }) => {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, deletedAt: null },
    select: {
      id: true,
      email: true,
      password: true,
      onboardingStatus: true,
    },
  });

  if (!tenant) throw new AuthError("Tenant not found", 404);

  // While PENDING, retries are expected (e.g. after a failed profile step).
  // Once the credentials exist and the tenant has moved on, the normal
  // forgot/change-password flows apply.
  if (tenant.password && tenant.onboardingStatus !== ONBOARDING.PENDING) {
    throw new AuthError(
      "Password is already set. Use forgot password to change it.",
      400,
    );
  }

  const hashedPassword = await hashPassword(newPassword);

  await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);

    const current = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { onboardingStatus: true, onboardingStep: true },
    });

    await tx.tenant.update({
      where: { id: tenantId },
      data: { password: hashedPassword },
    });

    // PENDING -> ONBOARDING the moment username and password both exist.
    const justCompleted = await completeCredentialsIfReady(tx, tenantId);

    if (
      (justCompleted || current.onboardingStatus !== ONBOARDING.PENDING) &&
      (current.onboardingStep || 1) < 4
    ) {
      await tx.tenant.update({
        where: { id: tenantId },
        data: { onboardingStep: 4 },
      });
    }
  });

  logAuth({
    actorId: tenantId,
    actorType: "TENANT",
    actorEmail: tenant.email,
    action: "PASSWORD_SET",
    description: "Password set for OAuth account",
    tenantId,
  });

  return { message: "Password set successfully" };
};
```

---

### Verification Command

Run this Windows PowerShell command to ensure no remaining references to `30` character limits exist in backend username logic:

```powershell
Get-ChildItem -Path backend\src -Recurse -File | Select-String -Pattern "4,30|USERNAME_MAX_LENGTH = 30"
```

Once you apply these files and verify, please paste the files for **Batch 2: Onboarding Stepper & Access Evaluator** (`evaluateAccess.js`, `tenant.auth.service.js` stepper/sanitize logic, and superadmin tenant creation services).
