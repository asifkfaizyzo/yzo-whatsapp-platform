-- AlterTable
ALTER TABLE "users" ADD COLUMN     "forgotPasswordEmailError" TEXT,
ADD COLUMN     "forgotPasswordEmailSentAt" TIMESTAMP(3),
ADD COLUMN     "forgotPasswordRequested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "forgotPasswordRequestedAt" TIMESTAMP(3),
ADD COLUMN     "passwordChangeApprovedAt" TIMESTAMP(3),
ADD COLUMN     "passwordChangeRequested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "passwordChangeRequestedAt" TIMESTAMP(3);
