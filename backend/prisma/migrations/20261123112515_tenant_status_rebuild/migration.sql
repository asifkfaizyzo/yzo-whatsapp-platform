/*
  Warnings:

  - The values [TENANT_APPROVED,TENANT_DEACTIVATED,TENANT_REACTIVATED] on the enum `AuditAction` will be removed. If these variants are still used in the database, this will fail.
  - The values [SUCCESS] on the enum `PaymentStatus` will be removed. If these variants are still used in the database, this will fail.
  - The values [trialing,active,cancel_at_period_end,expired,paused,payment_failed] on the enum `SubscriptionStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to alter the column `amount` on the `invoices` table. The data in that column could be lost. The data in that column will be cast from `Decimal(10,2)` to `Integer`.
  - You are about to alter the column `baseAmount` on the `invoices` table. The data in that column could be lost. The data in that column will be cast from `Decimal(10,2)` to `Integer`.
  - You are about to alter the column `gstAmount` on the `invoices` table. The data in that column could be lost. The data in that column will be cast from `Decimal(10,2)` to `Integer`.
  - The `purchaseType` column on the `invoices` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `billingType` on the `payments` table. All the data in the column will be lost.
  - You are about to drop the column `invoiceUrl` on the `payments` table. All the data in the column will be lost.
  - You are about to drop the column `paymentType` on the `payments` table. All the data in the column will be lost.
  - You are about to drop the column `razorpaySignature` on the `payments` table. All the data in the column will be lost.
  - You are about to alter the column `baseAmount` on the `payments` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - You are about to alter the column `gstAmount` on the `payments` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - You are about to alter the column `totalAmount` on the `payments` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - The `purchaseType` column on the `payments` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to alter the column `price` on the `plan_add_ons` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - You are about to alter the column `monthlyPrice` on the `subscription_plans` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - You are about to alter the column `annualPrice` on the `subscription_plans` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - You are about to alter the column `originalPrice` on the `subscription_plans` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - You are about to alter the column `quarterlyPrice` on the `subscription_plans` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - The `status` column on the `tenant_add_ons` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - The `source` column on the `tenant_add_ons` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `autopayEnabled` on the `tenant_subscription` table. All the data in the column will be lost.
  - You are about to drop the column `freeUntilDate` on the `tenant_subscription` table. All the data in the column will be lost.
  - You are about to drop the column `gracePeriodEnd` on the `tenant_subscription` table. All the data in the column will be lost.
  - You are about to drop the column `reactivatedAt` on the `tenant_subscription` table. All the data in the column will be lost.
  - You are about to alter the column `graceDebtPlanPrice` on the `tenant_subscription` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Integer`.
  - You are about to drop the column `isActive` on the `tenants` table. All the data in the column will be lost.
  - You are about to drop the column `onboardingCompleted` on the `tenants` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `tenants` table. All the data in the column will be lost.
  - You are about to drop the `tenant_auth` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `tenant_data_deletions` table. If the table is not empty, all the data it contains will be lost.
  - Made the column `username` on table `users` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('PENDING', 'ONBOARDING', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'BLOCKED', 'DELETED');

-- CreateEnum
CREATE TYPE "TenantCreatedVia" AS ENUM ('SELF', 'ADMIN');

-- CreateEnum
CREATE TYPE "SessionPlatform" AS ENUM ('WEB', 'MOBILE');

-- CreateEnum
CREATE TYPE "SessionRevokeReason" AS ENUM ('LOGOUT', 'REPLACED', 'FORCE_LOGOUT', 'ACCOUNT_BLOCKED', 'ACCOUNT_DELETED', 'USER_DEACTIVATED', 'PASSWORD_CHANGED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AutopayStatus" AS ENUM ('PENDING', 'ENABLED', 'PAUSED', 'FAILED', 'CANCELLED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "PlanSource" AS ENUM ('TRIAL', 'PURCHASE', 'ADMIN_ASSIGNED');

-- CreateEnum
CREATE TYPE "PaymentSource" AS ENUM ('ONLINE', 'AUTOPAY', 'OFFLINE');

-- CreateEnum
CREATE TYPE "PurchaseType" AS ENUM ('PLAN', 'ADDON', 'TOPUP');

-- CreateEnum
CREATE TYPE "PaymentFlag" AS ENUM ('CHARGE_AFTER_BLOCK', 'NO_INTENT', 'PLAN_ARCHIVED', 'AMOUNT_MISMATCH');

-- CreateEnum
CREATE TYPE "IntentStatus" AS ENUM ('PENDING', 'FULFILLED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AddOnStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "AddOnSource" AS ENUM ('PURCHASE', 'ADMIN_GRANT');

-- CreateEnum
CREATE TYPE "CancelTaskStatus" AS ENUM ('PENDING', 'DONE', 'GAVE_UP');

-- AlterEnum
BEGIN;
CREATE TYPE "AuditAction_new" AS ENUM ('SIGNUP', 'LOGIN', 'LOGIN_SUCCESS', 'LOGOUT', 'LOGIN_FAILED', 'PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET_COMPLETED', 'PASSWORD_CHANGED', 'PROFILE_UPDATED', 'EMAIL_VERIFIED', 'ONBOARDING_STEP_UPDATED', 'PASSWORD_SET', 'USERNAME_SET', 'TENANT_CREATED', 'TENANT_UPDATED', 'TENANT_DELETED', 'TENANT_BLOCKED', 'TENANT_UNBLOCKED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'PAYMENT_SUCCESS', 'PAYMENT_FAILED', 'PLAN_ACTIVATED', 'PLAN_CHANGED', 'PLAN_CANCELLED', 'TICKET_CREATED', 'TICKET_ESCALATED', 'TICKET_RESOLVED', 'SYSTEM_CLEANUP', 'BULK_REASSIGN', 'CONVERSATION_ASSIGNED', 'GST_SETTINGS_UPDATED', 'ZOHO_CONNECTED', 'ZOHO_DISCONNECTED', 'ZOHO_TOKEN_REFRESH_FAILED', 'ZOHO_SYNC_STARTED', 'ZOHO_SYNC_COMPLETED', 'ZOHO_SYNC_FAILED', 'PLAN_CREATED', 'PLAN_UPDATED', 'PLAN_STATUS_CHANGED', 'PLANS_REORDERED', 'PLAN_DELETED', 'ADDON_CREATED', 'ADDON_UPDATED', 'ADDON_STATUS_CHANGED', 'ADDON_REORDERED', 'ADDON_DELETED', 'SUBSCRIPTION_POLICY_UPDATED', 'SUBSCRIPTION_EXTENDED', 'SUBSCRIPTION_TRIAL_EXTENDED', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_REACTIVATED', 'SUBSCRIPTION_EXPIRED', 'SUBSCRIPTION_LIMITS_UPDATED', 'SUBSCRIPTION_GRACE_UPDATED', 'SUBSCRIPTION_FREE_UNTIL_UPDATED', 'SUBSCRIPTION_ADDON_GRANTED', 'SUBSCRIPTION_ADDON_REVOKED', 'TRIAL_STARTED', 'PLAN_CHANGE_SCHEDULED', 'PLAN_CHANGE_APPLIED', 'PLAN_CHANGE_CANCELLED', 'ADDON_PURCHASED', 'ADDON_CANCELLED', 'TOPUP_PURCHASED', 'GRACE_PERIOD_STARTED', 'SUBSCRIPTION_BLOCKED', 'TENANT_DATA_PURGED', 'SESSION_REVOKED', 'FORCE_LOGOUT', 'TEMP_PASSWORD_REVEALED', 'TEMP_PASSWORD_REGENERATED', 'PLAN_ASSIGNED', 'PLAN_ARCHIVED', 'SUBSCRIPTION_UNBLOCKED', 'AUTOPAY_STATUS_CHANGED', 'PAYMENT_REFUNDED', 'PENDING_PURGED', 'CHARGE_AFTER_BLOCK');
ALTER TABLE "audit_logs" ALTER COLUMN "action" TYPE "AuditAction_new" USING ("action"::text::"AuditAction_new");
ALTER TYPE "AuditAction" RENAME TO "AuditAction_old";
ALTER TYPE "AuditAction_new" RENAME TO "AuditAction";
DROP TYPE "public"."AuditAction_old";
COMMIT;

-- AlterEnum
ALTER TYPE "AuditModule" ADD VALUE 'SECURITY';

-- AlterEnum
BEGIN;
CREATE TYPE "PaymentStatus_new" AS ENUM ('CREATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'CANCELLED');
ALTER TABLE "public"."payments" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "payments" ALTER COLUMN "status" TYPE "PaymentStatus_new" USING ("status"::text::"PaymentStatus_new");
ALTER TYPE "PaymentStatus" RENAME TO "PaymentStatus_old";
ALTER TYPE "PaymentStatus_new" RENAME TO "PaymentStatus";
DROP TYPE "public"."PaymentStatus_old";
ALTER TABLE "payments" ALTER COLUMN "status" SET DEFAULT 'CREATED';
COMMIT;

-- AlterEnum
ALTER TYPE "PlanStatus" ADD VALUE 'ARCHIVED';

-- AlterEnum
BEGIN;
CREATE TYPE "SubscriptionStatus_new" AS ENUM ('NONE', 'TRIALING', 'ACTIVE', 'BLOCKED', 'EXPIRED');
ALTER TABLE "public"."tenant_subscription" ALTER COLUMN "subscriptionStatus" DROP DEFAULT;
ALTER TABLE "tenant_subscription" ALTER COLUMN "subscriptionStatus" TYPE "SubscriptionStatus_new" USING ("subscriptionStatus"::text::"SubscriptionStatus_new");
ALTER TYPE "SubscriptionStatus" RENAME TO "SubscriptionStatus_old";
ALTER TYPE "SubscriptionStatus_new" RENAME TO "SubscriptionStatus";
DROP TYPE "public"."SubscriptionStatus_old";
ALTER TABLE "tenant_subscription" ALTER COLUMN "subscriptionStatus" SET DEFAULT 'NONE';
COMMIT;

-- DropForeignKey
ALTER TABLE "tenant_auth" DROP CONSTRAINT "tenant_auth_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "tenant_data_deletions" DROP CONSTRAINT "tenant_data_deletions_tenantId_fkey";

-- DropIndex
DROP INDEX "tenants_status_idx";

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "billToAddress" TEXT,
ADD COLUMN     "billToCountry" TEXT,
ADD COLUMN     "billToEmail" TEXT,
ADD COLUMN     "billToName" TEXT,
ADD COLUMN     "billToPhone" TEXT,
ADD COLUMN     "pricingType" TEXT,
ADD COLUMN     "sacCode" TEXT,
ADD COLUMN     "sellerAddress" TEXT,
ADD COLUMN     "sellerGstNumber" TEXT,
ADD COLUMN     "sellerName" TEXT,
ALTER COLUMN "amount" SET DATA TYPE INTEGER,
ALTER COLUMN "baseAmount" SET DATA TYPE INTEGER,
ALTER COLUMN "gstAmount" SET DATA TYPE INTEGER,
DROP COLUMN "purchaseType",
ADD COLUMN     "purchaseType" "PurchaseType" NOT NULL DEFAULT 'PLAN';

-- AlterTable
ALTER TABLE "payments" DROP COLUMN "billingType",
DROP COLUMN "invoiceUrl",
DROP COLUMN "paymentType",
DROP COLUMN "razorpaySignature",
ADD COLUMN     "billingCycle" "BillingCycle",
ADD COLUMN     "failureCode" TEXT,
ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "flag" "PaymentFlag",
ADD COLUMN     "flagNote" TEXT,
ADD COLUMN     "flagResolvedAt" TIMESTAMP(3),
ADD COLUMN     "intentId" TEXT,
ADD COLUMN     "offlineMethod" TEXT,
ADD COLUMN     "quantity" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "razorpaySubscriptionId" TEXT,
ADD COLUMN     "recordedBy" TEXT,
ADD COLUMN     "refundedAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "refundedAt" TIMESTAMP(3),
ADD COLUMN     "source" "PaymentSource" NOT NULL DEFAULT 'ONLINE',
ALTER COLUMN "baseAmount" SET DATA TYPE INTEGER,
ALTER COLUMN "gstAmount" SET DATA TYPE INTEGER,
ALTER COLUMN "totalAmount" SET DATA TYPE INTEGER,
ALTER COLUMN "status" SET DEFAULT 'CREATED',
DROP COLUMN "purchaseType",
ADD COLUMN     "purchaseType" "PurchaseType" NOT NULL DEFAULT 'PLAN';

-- AlterTable
ALTER TABLE "plan_add_ons" ALTER COLUMN "price" SET DATA TYPE INTEGER;

-- AlterTable
ALTER TABLE "platform_settings" ADD COLUMN     "nonBillingAuditRetentionMonths" INTEGER NOT NULL DEFAULT 12,
ADD COLUMN     "pendingTimeLimitHours" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "postUnblockRetentionDays" INTEGER NOT NULL DEFAULT 7,
ADD COLUMN     "staleOnboardingDays" INTEGER NOT NULL DEFAULT 7,
ADD COLUMN     "staleOnboardingWarnDays" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "tempPasswordValidityDays" INTEGER NOT NULL DEFAULT 7;

-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN     "ipAddress" TEXT,
ADD COLUMN     "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "platform" "SessionPlatform" NOT NULL DEFAULT 'WEB',
ADD COLUMN     "revokedAt" TIMESTAMP(3),
ADD COLUMN     "revokedReason" "SessionRevokeReason",
ADD COLUMN     "userAgent" TEXT;

-- AlterTable
ALTER TABLE "subscription_plans" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedBy" TEXT,
ALTER COLUMN "monthlyPrice" SET DEFAULT 0,
ALTER COLUMN "monthlyPrice" SET DATA TYPE INTEGER,
ALTER COLUMN "annualPrice" SET DATA TYPE INTEGER,
ALTER COLUMN "originalPrice" SET DATA TYPE INTEGER,
ALTER COLUMN "quarterlyPrice" SET DATA TYPE INTEGER;

-- AlterTable
ALTER TABLE "tenant_add_ons" ADD COLUMN     "autopayStatus" "AutopayStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
ADD COLUMN     "cancelRequestedAt" TIMESTAMP(3),
ADD COLUMN     "grantedBy" TEXT,
ADD COLUMN     "revokedAt" TIMESTAMP(3),
ADD COLUMN     "revokedBy" TEXT,
DROP COLUMN "status",
ADD COLUMN     "status" "AddOnStatus" NOT NULL DEFAULT 'ACTIVE',
DROP COLUMN "source",
ADD COLUMN     "source" "AddOnSource" NOT NULL DEFAULT 'PURCHASE';

-- AlterTable
ALTER TABLE "tenant_subscription" DROP COLUMN "autopayEnabled",
DROP COLUMN "freeUntilDate",
DROP COLUMN "gracePeriodEnd",
DROP COLUMN "reactivatedAt",
ADD COLUMN     "autopayStatus" "AutopayStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
ADD COLUMN     "graceEndsAt" TIMESTAMP(3),
ADD COLUMN     "moneyReceived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "planSource" "PlanSource",
ADD COLUMN     "subscriptionBlockReason" TEXT,
ADD COLUMN     "subscriptionBlockedAt" TIMESTAMP(3),
ADD COLUMN     "subscriptionBlockedBy" TEXT,
ALTER COLUMN "subscriptionStatus" SET DEFAULT 'NONE',
ALTER COLUMN "graceDebtPlanPrice" SET DATA TYPE INTEGER;

-- AlterTable
ALTER TABLE "tenants" DROP COLUMN "isActive",
DROP COLUMN "onboardingCompleted",
DROP COLUMN "status",
ADD COLUMN     "accountStatus" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "blockedAt" TIMESTAMP(3),
ADD COLUMN     "blockedBy" TEXT,
ADD COLUMN     "blockedReason" TEXT,
ADD COLUMN     "createdVia" "TenantCreatedVia" NOT NULL DEFAULT 'SELF',
ADD COLUMN     "deletedBy" TEXT,
ADD COLUMN     "deletedEmail" TEXT,
ADD COLUMN     "deletedFacebookId" TEXT,
ADD COLUMN     "deletedGoogleId" TEXT,
ADD COLUMN     "deletedUsername" TEXT,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "lastUnblockedAt" TIMESTAMP(3),
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "onboardingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "onboardingStatus" "OnboardingStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "passwordChangedAt" TIMESTAMP(3),
ADD COLUMN     "pendingExpiresAt" TIMESTAMP(3),
ADD COLUMN     "staleWarningSentAt" TIMESTAMP(3),
ADD COLUMN     "tempPasswordEnc" TEXT,
ADD COLUMN     "tempPasswordExpiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "deletedEmail" TEXT,
ADD COLUMN     "deletedUsername" TEXT,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "passwordChangedAt" TIMESTAMP(3),
ADD COLUMN     "tempPasswordExpiresAt" TIMESTAMP(3),
ALTER COLUMN "username" SET NOT NULL;

-- DropTable
DROP TABLE "tenant_auth";

-- DropTable
DROP TABLE "tenant_data_deletions";

-- DropEnum
DROP TYPE "TenantStatus";

-- CreateTable
CREATE TABLE "subscription_intents" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "purchaseType" "PurchaseType" NOT NULL DEFAULT 'PLAN',
    "planId" TEXT,
    "addOnId" TEXT,
    "billingCycle" "BillingCycle",
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "expectedAmount" INTEGER NOT NULL,
    "isTrial" BOOLEAN NOT NULL DEFAULT false,
    "razorpayPlanId" TEXT,
    "razorpaySubscriptionId" TEXT,
    "status" "IntentStatus" NOT NULL DEFAULT 'PENDING',
    "fulfilledAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscription_intents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "razorpay_cancel_tasks" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "razorpaySubscriptionId" TEXT NOT NULL,
    "tenantAddOnId" TEXT,
    "atCycleEnd" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "status" "CancelTaskStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "razorpay_cancel_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_intents_razorpaySubscriptionId_key" ON "subscription_intents"("razorpaySubscriptionId");

-- CreateIndex
CREATE INDEX "subscription_intents_tenantId_status_idx" ON "subscription_intents"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "razorpay_cancel_tasks_razorpaySubscriptionId_key" ON "razorpay_cancel_tasks"("razorpaySubscriptionId");

-- CreateIndex
CREATE INDEX "razorpay_cancel_tasks_status_nextAttemptAt_idx" ON "razorpay_cancel_tasks"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "razorpay_cancel_tasks_tenantId_idx" ON "razorpay_cancel_tasks"("tenantId");

-- CreateIndex
CREATE INDEX "invoices_tenantId_createdAt_idx" ON "invoices"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "payments_tenantId_createdAt_idx" ON "payments"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "payments_razorpayOrderId_idx" ON "payments"("razorpayOrderId");

-- CreateIndex
CREATE INDEX "payments_razorpaySubscriptionId_idx" ON "payments"("razorpaySubscriptionId");

-- CreateIndex
CREATE INDEX "payments_intentId_idx" ON "payments"("intentId");

-- CreateIndex
CREATE INDEX "refresh_tokens_tenantId_idx" ON "refresh_tokens"("tenantId");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

-- CreateIndex
CREATE INDEX "refresh_tokens_superAdminId_idx" ON "refresh_tokens"("superAdminId");

-- CreateIndex
CREATE INDEX "refresh_tokens_expiresAt_idx" ON "refresh_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "tenant_add_ons_tenantId_status_idx" ON "tenant_add_ons"("tenantId", "status");

-- CreateIndex
CREATE INDEX "tenant_add_ons_status_expiresAt_idx" ON "tenant_add_ons"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "tenant_subscription_planPeriodEnd_idx" ON "tenant_subscription"("planPeriodEnd");

-- CreateIndex
CREATE INDEX "tenant_subscription_graceEndsAt_idx" ON "tenant_subscription"("graceEndsAt");

-- CreateIndex
CREATE INDEX "tenants_onboardingStatus_idx" ON "tenants"("onboardingStatus");

-- CreateIndex
CREATE INDEX "tenants_accountStatus_idx" ON "tenants"("accountStatus");

-- CreateIndex
CREATE INDEX "tenants_pendingExpiresAt_idx" ON "tenants"("pendingExpiresAt");

-- CreateIndex
CREATE INDEX "tenants_lastLoginAt_idx" ON "tenants"("lastLoginAt");

-- CreateIndex
CREATE INDEX "tenants_createdAt_idx" ON "tenants"("createdAt");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "subscription_intents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_intents" ADD CONSTRAINT "subscription_intents_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
