// backend/prisma/seed.sradmin.js (do not remove this comment)
// Seeds ONE SuperAdmin. Safe to re-run. Run from backend/:  node prisma/seed.sradmin.js
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/utils/hash.js";

const prisma = new PrismaClient();

// ══════════════════════════════════════════════════════════════════
// CONFIG (edit here, or override with the env vars shown)
// ══════════════════════════════════════════════════════════════════
const ADMIN = {
  name: process.env.SUPERADMIN_NAME || "Super Admin",
  email: (process.env.SUPERADMIN_EMAIL || "sr@admin.com").toLowerCase(),
  password: process.env.SUPERADMIN_PASSWORD || "Qwerty@11",
  // true = if this email already exists, overwrite its password with the one above
  resetPasswordIfExists: process.env.SEED_RESET_ADMIN_PASSWORD === "true",
};
// ══════════════════════════════════════════════════════════════════

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run the seed with NODE_ENV=production.");
  }

  const existing = await prisma.superAdmin.findUnique({
    where: { email: ADMIN.email },
    select: { id: true },
  });

  const passwordHash = await hashPassword(ADMIN.password);

  if (!existing) {
    await prisma.superAdmin.create({
      data: { name: ADMIN.name, email: ADMIN.email, password: passwordHash },
    });
    console.log(`Created SuperAdmin: ${ADMIN.email}`);
  } else if (ADMIN.resetPasswordIfExists) {
    await prisma.superAdmin.update({
      where: { email: ADMIN.email },
      data: { password: passwordHash },
    });
    console.log(`SuperAdmin already existed. Password reset: ${ADMIN.email}`);
  } else {
    console.log(`SuperAdmin already exists, left unchanged: ${ADMIN.email}`);
  }

  console.log(`\nLogin with email "${ADMIN.email}" and the password set in this file / env.`);
}

main()
  .catch((e) => {
    console.error("SuperAdmin seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());