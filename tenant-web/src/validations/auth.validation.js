// tenant-web/src/validations/auth.validation.js (do not remove this comment)
import { z } from "zod";
import { emailRule, passwordRule } from "../utils/validationHelpers";

// Reusable Username Rule (4-25 chars, lowercase alphanumeric + underscore)
export const usernameRule = z
  .string()
  .min(4, "Username must be at least 4 characters")
  .max(25, "Username must be under 25 characters")
  .regex(/^[a-z0-9_]{4,25}$/, "Username must contain only lowercase letters, numbers, and underscores");

// Login Validation Schema
export const loginSchema = z.object({
  email: emailRule,
  password: z.string().min(1, "Password is required"),
});

// Forgot Password Schema
export const forgotPasswordSchema = z.object({
  email: emailRule,
});

// Reset Password Schema
export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Token is required"),
    newPassword: passwordRule,
    confirmPassword: z.string().min(1, "Confirm password is required"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

// Forced / First-time Password Change Schema
export const firstPasswordChangeSchema = z
  .object({
    newPassword: passwordRule,
    confirmPassword: z.string().min(1, "Confirm password is required"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

// Profile Setup Schema
export const profileSchema = z.object({
  firstName: z.string().min(1, "First name is required").max(20, "First name must be under 20 characters"),
  lastName: z.string().min(1, "Last name is required").max(20, "Last name must be under 20 characters"),
  username: usernameRule,
});

// Business Details Schema
export const businessDetailsSchema = z.object({
  phone: z
    .string()
    .min(10, "Phone number must be at least 10 digits")
    .max(15, "Phone number must be under 15 characters"),
  companySize: z.string().min(1, "Team size selection is required"),
  useCase: z
    .string()
    .max(500, "Use case must be under 500 characters")
    .optional()
    .or(z.literal("")),
});