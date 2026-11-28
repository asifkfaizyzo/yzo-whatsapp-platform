// backend/src/lib/cronHelpers.js (do not remove this comment)
import prisma from "../config/prisma.js";
import { DAY_MS } from "./access/writers/writer.shared.js";

export const PAGE_SIZE = 50;

export const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

export const formatDate = (d) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

// UTC calendar day that contains (now + daysAhead).
export function dayWindow(now, daysAhead) {
  const start = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysAhead,
  );
  return { gte: new Date(start), lt: new Date(start + DAY_MS) };
}

// Walks a table in id order, one page at a time. Uses "id > last" instead of a
// cursor row, so rows that are deleted while we iterate cannot end the walk early.
export async function eachPage({ model, idField, where, select }, fn) {
  let last = null;
  for (;;) {
    const rows = await model.findMany({
      where: last === null ? where : { AND: [where, { [idField]: { gt: last } }] },
      select: { ...select, [idField]: true },
      orderBy: { [idField]: "asc" },
      take: PAGE_SIZE,
    });
    if (rows.length === 0) return;
    for (const row of rows) await fn(row);
    last = rows[rows.length - 1][idField];
    if (rows.length < PAGE_SIZE) return;
  }
}

// Claim a reminder key for a tenant. Returns the claim row, or null if the key
// was already claimed. Serialised per (tenant, key) with an advisory lock.
export async function claimReminder(tenantId, reminderType) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reminder:${tenantId}:${reminderType}`}))`;
    const existing = await tx.subscriptionReminder.findFirst({
      where: { tenantId, reminderType },
      select: { id: true },
    });
    if (existing) return null;
    return tx.subscriptionReminder.create({
      data: { tenantId, reminderType },
      select: { id: true },
    });
  });
}

export async function releaseReminder(id) {
  await prisma.subscriptionReminder.delete({ where: { id } });
}

// Claim, then send. If the send throws, the claim is released so the next run retries.
// Returns "sent" or "duplicate".
export async function deliverReminder(tenantId, reminderType, send) {
  const claim = await claimReminder(tenantId, reminderType);
  if (!claim) return "duplicate";
  try {
    await send();
    return "sent";
  } catch (err) {
    await releaseReminder(claim.id).catch(() => {});
    throw err;
  }
}
