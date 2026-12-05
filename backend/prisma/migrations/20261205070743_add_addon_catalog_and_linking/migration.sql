/*
  Warnings:

  - You are about to drop the column `updatedAt` on the `plan_add_ons` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "plan_add_ons" DROP COLUMN "updatedAt";

-- CreateTable
CREATE TABLE "_PlanAllowedAddOns" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_PlanAllowedAddOns_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_PlanAllowedAddOns_B_index" ON "_PlanAllowedAddOns"("B");

-- AddForeignKey
ALTER TABLE "_PlanAllowedAddOns" ADD CONSTRAINT "_PlanAllowedAddOns_A_fkey" FOREIGN KEY ("A") REFERENCES "plan_add_ons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PlanAllowedAddOns" ADD CONSTRAINT "_PlanAllowedAddOns_B_fkey" FOREIGN KEY ("B") REFERENCES "subscription_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
