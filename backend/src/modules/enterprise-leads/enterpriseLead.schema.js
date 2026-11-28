// backend/src/modules/enterprise-leads/enterpriseLead.schema.js (do not remove this comment)
import { z } from "zod";

export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "200+"];
export const TIMELINES = ["urgent", "1-3months", "exploring"];
export const CONTACT_METHODS = ["email", "phone", "video_call"];
export const LEAD_STATUSES = [
  "pending",
  "contacted",
  "negotiating",
  "converted",
  "rejected",
  "withdrawn",
];

// Forms send "" or null for an untouched optional field.
const blankToUndefined = (v) =>
  v === null || (typeof v === "string" && v.trim() === "") ? undefined : v;

const requiredText = (label, max) =>
  z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} is required`,
    })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalText = (max) =>
  z.preprocess(
    blankToUndefined,
    z.string().trim().max(max, `Must be at most ${max} characters`).optional(),
  );

const optionalFilter = (schema) =>
  z.preprocess(blankToUndefined, schema.optional());

const pick = (values, message) =>
  z.enum(values, { errorMap: () => ({ message }) });

// ---------------------------------------------------------------
// Tenant side
// ---------------------------------------------------------------
export const submitLeadSchema = z.object({
  companyName: requiredText("Company name", 200),
  contactName: requiredText("Contact name", 200),
  email: z
    .string({
      required_error: "A valid email is required",
      invalid_type_error: "A valid email is required",
    })
    .trim()
    .toLowerCase()
    .email("A valid email is required")
    .max(254, "Email is too long"),
  phone: optionalText(30),
  role: optionalText(100),
  companySize: pick(COMPANY_SIZES, "A valid company size is required"),
  estimatedUsers: z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ invalid_type_error: "Estimated users must be a whole number" })
      .int("Estimated users must be a whole number")
      .min(1, "Estimated users must be at least 1")
      .max(1000000, "Estimated users is too large")
      .optional(),
  ),
  requirements: optionalText(5000),
  timeline: pick(TIMELINES, "A valid timeline is required"),
  preferredContact: pick(
    CONTACT_METHODS,
    "A preferred contact method is required",
  ),
});

// ---------------------------------------------------------------
// Admin side
// ---------------------------------------------------------------
export const leadIdParamSchema = z.strictObject({
  id: z.string().uuid("Invalid lead id"),
});

export const listLeadsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: optionalFilter(z.enum(LEAD_STATUSES)),
  company_size: optionalFilter(z.enum(COMPANY_SIZES)),
  timeline: optionalFilter(z.enum(TIMELINES)),
  search: optionalFilter(z.string().trim().max(100)),
});

// Every status is accepted here so the service can say WHY a move is refused
// (for example "converted only through activation").
export const updateStatusSchema = z.strictObject({
  status: z.enum(LEAD_STATUSES),
  note: optionalText(500),
});

export const updateNotesSchema = z.strictObject({
  internal_notes: z.string().trim().max(5000, "Notes are too long"),
});