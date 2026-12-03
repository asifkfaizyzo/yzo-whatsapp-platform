/*
  Warnings:

  - The values [HIDDEN_LINK_ONLY,ADMIN_ONLY] on the enum `PlanVisibility` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `customTenantId` on the `subscription_plans` table. All the data in the column will be lost.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "PlanVisibility_new" AS ENUM ('PUBLIC', 'HIDDEN');
ALTER TABLE "public"."subscription_plans" ALTER COLUMN "visibility" DROP DEFAULT;
ALTER TABLE "subscription_plans" ALTER COLUMN "visibility" TYPE "PlanVisibility_new" USING ("visibility"::text::"PlanVisibility_new");
ALTER TYPE "PlanVisibility" RENAME TO "PlanVisibility_old";
ALTER TYPE "PlanVisibility_new" RENAME TO "PlanVisibility";
DROP TYPE "public"."PlanVisibility_old";
ALTER TABLE "subscription_plans" ALTER COLUMN "visibility" SET DEFAULT 'PUBLIC';
COMMIT;

-- AlterTable
ALTER TABLE "subscription_plans" DROP COLUMN "customTenantId",
ADD COLUMN     "isPromo" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "tenant_subscription" ADD COLUMN     "pendingBillingCycle" "BillingCycle",
ADD COLUMN     "pendingPlanAssignedAt" TIMESTAMP(3),
ADD COLUMN     "pendingPlanAssignedBy" TEXT,
ADD COLUMN     "pendingPlanId" TEXT;

-- CreateIndex
CREATE INDEX "tenant_subscription_pendingPlanId_idx" ON "tenant_subscription"("pendingPlanId");

-- AddForeignKey
ALTER TABLE "tenant_subscription" ADD CONSTRAINT "tenant_subscription_pendingPlanId_fkey" FOREIGN KEY ("pendingPlanId") REFERENCES "subscription_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
