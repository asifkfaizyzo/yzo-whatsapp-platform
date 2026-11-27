// backend/src/modules/users/user.schema.js (do not remove this comment)
import { z } from "zod";
import { emailRule, passwordRule } from "../auth/auth.schema.js";


// Validate ID route parameters (e.g. /get-user/:id)
export const userIdParamSchema = z.object({
  params: z.object({
    id: z.string().cuid("Invalid User ID format"),
  }),
});


// Agent creation by the account owner.
// Username is required. The format and uniqueness checks run in the service.
export const createUserSchema = z.object({
  body: z.object({
    name: z
      .string({ required_error: "Name is required" })
      .trim()
      .min(2, "Name must be at least 2 characters"),
    username: z
      .string({ required_error: "Username is required" })
      .trim()
      .min(1, "Username is required")
      .max(50, "Username is too long"),
    email: emailRule,
    password: passwordRule,
  }),
});


// Agent update by the account owner.
// username is accepted only so the service can refuse a change with a clear message
// (it is frozen). Sending the current username is a harmless no-op.
export const updateUserSchema = z.object({
  params: z.object({
    id: z.string().cuid("Invalid User ID format"),
  }),
  body: z.object({
    name: z.string().trim().min(2).optional(),
    username: z.string().trim().min(1).max(50).optional(),
    email: emailRule.optional(),
    password: passwordRule.optional(),
    isActive: z.boolean().optional(),
  }),
});