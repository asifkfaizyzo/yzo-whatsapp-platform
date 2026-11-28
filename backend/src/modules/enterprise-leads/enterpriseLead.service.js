// backend/src/modules/enterprise-leads/enterpriseLead.service.js (do not remove this comment)
import prisma from "../../config/prisma.js";
import logger from "../../config/logger.js";
import { HttpError } from "../../lib/utils/http.error.js";
import { ONBOARDING } from "../../lib/access/access.constants.js";
import { runInTx, lockTenant } from "../../lib/access/writers/writer.shared.js";
import {
  sendEnterpriseLeadConfirmationEmail,
  sendEnterpriseLeadNotificationEmail,
  sendEnterpriseAccountActivationEmail,
} from "../email/index.js";
import { assignPlanService } from "../superadmin/subscriptions/sradmin.subscriptions.service.js";

// ---------------------------------------------------------------
// Lead state model
//   pending -> contacted -> negotiating -> converted (activation only)
//   any open state -> rejected (admin)      any open state -> withdrawn (tenant)
//   converted, rejected, withdrawn are final.
// ---------------------------------------------------------------
export const OPEN_STATUSES = ["pending", "contacted", "negotiating"];
export const ACTIVATABLE_STATUSES = ["contacted", "negotiating"];
const FORWARD = { pending: "contacted", contacted: "negotiating" };

const MIN_STEP_FOR_LEAD = 5;
const CLAIM_TTL_MS = 5 * 60 * 1000;

export const nextStatuses = (status) =>
  OPEN_STATUSES.includes(status)
    ? [FORWARD[status], "rejected"].filter(Boolean)
    : [];

// Pure: the admin status change rules.
export function leadTransition(from, to) {
  if (!OPEN_STATUSES.includes(from)) {
    return {
      ok: false,
      message: `This request is already ${from} and can no longer be changed.`,
    };
  }
  if (to === from) {
    return { ok: false, message: `This request is already ${from}.` };
  }
  if (to === "converted") {
    return {
      ok: false,
      message: "A request becomes converted only by activating the account.",
    };
  }
  if (to === "withdrawn") {
    return { ok: false, message: "Only the tenant can withdraw a request." };
  }
  if (!nextStatuses(from).includes(to)) {
    return {
      ok: false,
      message: `A request cannot go from ${from} to ${to}. Move one step at a time: pending, contacted, negotiating. Rejecting is allowed from any open state.`,
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------
const refuse = (status, code, message, details = null) => {
  const err = new HttpError(status, message, details);
  err.code = code;
  return err;
};

const background = (label, fn) => {
  Promise.resolve()
    .then(fn)
    .catch((err) =>
      logger.error(`[enterprise-leads] ${label} failed`, {
        error: err?.message,
      }),
    );
};

// UI values <-> Prisma enum keys
const SIZE_TO_DB = {
  "1-10": "size_1_10",
  "11-50": "size_11_50",
  "51-200": "size_51_200",
  "200+": "size_200_plus",
};
const SIZE_FROM_DB = Object.fromEntries(
  Object.entries(SIZE_TO_DB).map(([ui, db]) => [db, ui]),
);
const TIMELINE_TO_DB = {
  urgent: "urgent",
  "1-3months": "months_1_3",
  exploring: "exploring",
};
const TIMELINE_FROM_DB = Object.fromEntries(
  Object.entries(TIMELINE_TO_DB).map(([ui, db]) => [db, ui]),
);

const historyOf = (row) => (Array.isArray(row?.history) ? row.history : []);

const historyEntry = (status, actor, notes) => ({
  status,
  timestamp: new Date().toISOString(),
  adminName: actor?.name ?? actor?.email ?? "Admin",
  adminId: actor?.id ?? "unknown",
  notes,
});

const SYSTEM = { id: "system", name: "System" };
const tenantActor = (tenantId) => ({ id: tenantId, name: "Tenant" });

const claimIsLive = (lead, now = new Date()) =>
  lead.activatedAt != null &&
  lead.status !== "converted" &&
  now.getTime() - new Date(lead.activatedAt).getTime() < CLAIM_TTL_MS;

// The only tenant fields an admin lead view may carry.
const TENANT_SUMMARY = {
  select: {
    id: true,
    tenantName: true,
    firstName: true,
    lastName: true,
    email: true,
    createdAt: true,
    onboardingStatus: true,
    accountStatus: true,
    subscription: {
      select: {
        subscriptionStatus: true,
        currentPlan: true,
        planPeriodEnd: true,
      },
    },
  },
};

const summarizeTenant = (t) => ({
  id: t.id,
  tenantName: t.tenantName,
  firstName: t.firstName,
  lastName: t.lastName,
  email: t.email,
  createdAt: t.createdAt,
  onboardingStatus: t.onboardingStatus,
  accountStatus: t.accountStatus,
  subscriptionStatus: t.subscription?.subscriptionStatus ?? "NONE",
  currentPlan: t.subscription?.currentPlan ?? null,
  planPeriodEnd: t.subscription?.planPeriodEnd ?? null,
});

// Built field by field, so a column added later cannot leak by accident.
function serializeLead(row, { detail = false } = {}) {
  const converted = row.status === "converted";
  const out = {
    id: row.id,
    tenantId: row.tenantId,
    companyName: row.companyName,
    contactName: row.contactName,
    email: row.email,
    phone: row.phone,
    role: row.role,
    companySize: SIZE_FROM_DB[row.companySize] ?? row.companySize,
    estimatedUsers: row.estimatedUsers,
    requirements: row.requirements,
    timeline: TIMELINE_FROM_DB[row.timeline] ?? row.timeline,
    preferredContact: row.preferredContact,
    status: row.status,
    internalNotes: row.internalNotes,
    activatedAt: converted ? row.activatedAt : null,
    activatedByAdminId: converted ? row.activatedByAdminId : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    allowed: {
      statuses: nextStatuses(row.status),
      canActivate: ACTIVATABLE_STATUSES.includes(row.status),
    },
  };
  if (row.tenant) out.tenant = summarizeTenant(row.tenant);
  if (detail) out.history = historyOf(row);
  return out;
}

// What the tenant may see of their own request: no internal notes, no history.
const serializeMyLead = (row) => ({
  id: row.id,
  status: row.status,
  companyName: row.companyName,
  contactName: row.contactName,
  email: row.email,
  phone: row.phone,
  role: row.role,
  companySize: SIZE_FROM_DB[row.companySize] ?? row.companySize,
  estimatedUsers: row.estimatedUsers,
  requirements: row.requirements,
  timeline: TIMELINE_FROM_DB[row.timeline] ?? row.timeline,
  preferredContact: row.preferredContact,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const notFoundLead = () =>
  refuse(404, "LEAD_NOT_FOUND", "Lead not found");

const loadLead = async (id) => {
  const row = await prisma.enterpriseLead.findUnique({ where: { id } });
  if (!row) throw notFoundLead();
  return row;
};

// ---------------------------------------------------------------
// Tenant side
// ---------------------------------------------------------------
export async function submitLeadService(tenantId, input) {
  const lead = await runInTx(async (tx) => {
    // The tenant row lock makes "one open lead" safe under double submits.
    await lockTenant(tx, tenantId);

    const tenant = await tx.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
      select: { onboardingStatus: true, onboardingStep: true },
    });
    if (!tenant) throw refuse(404, "TENANT_NOT_FOUND", "Account not found.");

    if (tenant.onboardingStatus === ONBOARDING.COMPLETED) {
      throw refuse(
        409,
        "ONBOARDING_COMPLETE",
        "Onboarding is already complete.",
      );
    }
    if (
      tenant.onboardingStatus !== ONBOARDING.ONBOARDING ||
      (tenant.onboardingStep || 1) < MIN_STEP_FOR_LEAD
    ) {
      throw refuse(
        409,
        "ONBOARDING_STEP_REQUIRED",
        "Please finish the earlier setup steps before requesting an enterprise plan.",
      );
    }

    const open = await tx.enterpriseLead.findFirst({
      where: { tenantId, status: { in: OPEN_STATUSES } },
      select: { id: true },
    });
    if (open) {
      throw refuse(
        409,
        "LEAD_ALREADY_OPEN",
        "You already have an open enterprise request.",
      );
    }

    return tx.enterpriseLead.create({
      data: {
        tenantId,
        companyName: input.companyName,
        contactName: input.contactName,
        email: input.email,
        phone: input.phone ?? null,
        role: input.role ?? null,
        companySize: SIZE_TO_DB[input.companySize],
        estimatedUsers: input.estimatedUsers ?? null,
        requirements: input.requirements ?? null,
        timeline: TIMELINE_TO_DB[input.timeline],
        preferredContact: input.preferredContact,
        status: "pending",
        history: [
          historyEntry(
            "pending",
            SYSTEM,
            "Enterprise lead request submitted via onboarding flow.",
          ),
        ],
      },
    });
  });

  // After commit, never blocking the response.
  background("confirmation email", () =>
    sendEnterpriseLeadConfirmationEmail(input.email, input.contactName),
  );
  const adminEmail = process.env.ADMIN_ALERT_EMAIL || process.env.SES_FROM_EMAIL;
  if (adminEmail) {
    background("admin notification email", () =>
      sendEnterpriseLeadNotificationEmail(adminEmail, {
        companyName: input.companyName,
        contactName: input.contactName,
        email: input.email,
        phone: input.phone,
        role: input.role,
        companySize: input.companySize,
        estimatedUsers: input.estimatedUsers,
        requirements: input.requirements,
        timeline: input.timeline,
        preferredContact: input.preferredContact,
      }),
    );
  }

  return serializeMyLead(lead);
}

export async function getMyLeadService(tenantId) {
  const row = await prisma.enterpriseLead.findFirst({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
  });
  return row ? serializeMyLead(row) : null;
}

// "Choose a different plan": the open request is withdrawn, never deleted.
export async function withdrawLeadService(tenantId) {
  return runInTx(async (tx) => {
    await lockTenant(tx, tenantId);

    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, onboardingStatus: true, onboardingStep: true },
    });

    const lead = await tx.enterpriseLead.findFirst({
      where: { tenantId, status: { in: OPEN_STATUSES } },
      orderBy: { createdAt: "desc" },
    });
    if (!lead) return { withdrawn: false, lead: null, tenant };

    if (claimIsLive(lead)) {
      throw refuse(
        409,
        "LEAD_BEING_ACTIVATED",
        "Your request is being activated right now. Please try again in a moment.",
      );
    }

    const history = [
      ...historyOf(lead),
      historyEntry(
        "withdrawn",
        tenantActor(tenantId),
        "Tenant withdrew the request to choose a different plan.",
      ),
    ];
    const { count } = await tx.enterpriseLead.updateMany({
      where: { id: lead.id, status: lead.status },
      data: { status: "withdrawn", history },
    });
    if (!count) return { withdrawn: false, lead: null, tenant };

    const updated = await tx.enterpriseLead.findUnique({
      where: { id: lead.id },
    });
    return { withdrawn: true, lead: serializeMyLead(updated), tenant };
  });
}

// ---------------------------------------------------------------
// Admin side
// ---------------------------------------------------------------
export async function listLeadsService(q) {
  const where = {};
  if (q.status) where.status = q.status;
  if (q.company_size) where.companySize = SIZE_TO_DB[q.company_size];
  if (q.timeline) where.timeline = TIMELINE_TO_DB[q.timeline];
  if (q.search) {
    where.OR = [
      { companyName: { contains: q.search, mode: "insensitive" } },
      { contactName: { contains: q.search, mode: "insensitive" } },
      { email: { contains: q.search, mode: "insensitive" } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.enterpriseLead.findMany({
      where,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      include: { tenant: TENANT_SUMMARY },
      // Enum order puts open requests first, finished ones last.
      orderBy: [{ status: "asc" }, { createdAt: "desc" }, { id: "asc" }],
    }),
    prisma.enterpriseLead.count({ where }),
  ]);

  return {
    items: rows.map((r) => serializeLead(r)),
    pagination: {
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit),
    },
  };
}

export async function getLeadService(id) {
  const row = await prisma.enterpriseLead.findUnique({
    where: { id },
    include: { tenant: TENANT_SUMMARY },
  });
  if (!row) throw notFoundLead();
  return serializeLead(row, { detail: true });
}

export async function updateLeadStatusService(id, { status, note }, actor) {
  const lead = await loadLead(id);

  const verdict = leadTransition(lead.status, status);
  if (!verdict.ok) {
    throw refuse(409, "ILLEGAL_LEAD_TRANSITION", verdict.message);
  }
  if (claimIsLive(lead)) {
    throw refuse(
      409,
      "LEAD_BEING_ACTIVATED",
      "This request is being activated right now. Reload in a moment.",
    );
  }

  const history = [
    ...historyOf(lead),
    historyEntry(status, actor, note || `Status changed to '${status}'`),
  ];

  // Compare-and-swap on the old status: two admins cannot both win.
  const { count } = await prisma.enterpriseLead.updateMany({
    where: { id, status: lead.status },
    data: { status, history },
  });
  if (!count) {
    throw refuse(
      409,
      "LEAD_CHANGED",
      "This request was just changed by someone else. Reload and try again.",
    );
  }
  return getLeadService(id);
}

export async function updateLeadNotesService(id, notes) {
  try {
    const row = await prisma.enterpriseLead.update({
      where: { id },
      data: { internalNotes: notes === "" ? null : notes },
      include: { tenant: TENANT_SUMMARY },
    });
    return serializeLead(row, { detail: true });
  } catch (err) {
    if (err?.code === "P2025") throw notFoundLead();
    throw err;
  }
}

// Activation = the normal admin "assign plan" with the lead attached.
// The lead becomes converted only after the assign has succeeded.
export async function activateLeadService(id, input, actor, meta = {}) {
  const lead = await loadLead(id);

  if (lead.status === "converted") {
    throw refuse(
      409,
      "LEAD_ALREADY_CONVERTED",
      "This enterprise account is already activated.",
    );
  }
  if (!ACTIVATABLE_STATUSES.includes(lead.status)) {
    throw refuse(
      409,
      "LEAD_NOT_ACTIVATABLE",
      lead.status === "pending"
        ? "Mark the request as contacted before activating it."
        : `A ${lead.status} request cannot be activated.`,
    );
  }

  // Claim the lead so a double click cannot assign (and record payment) twice.
  // The claim is released if the assign fails, and goes stale after 5 minutes.
  const claimedAt = new Date();
  const claim = await prisma.enterpriseLead.updateMany({
    where: {
      id,
      status: { in: ACTIVATABLE_STATUSES },
      OR: [
        { activatedAt: null },
        { activatedAt: { lt: new Date(claimedAt.getTime() - CLAIM_TTL_MS) } },
      ],
    },
    data: { activatedAt: claimedAt, activatedByAdminId: actor?.id ?? null },
  });
  if (!claim.count) {
    throw refuse(
      409,
      "LEAD_CHANGED",
      "This request is being activated or was just changed. Reload and try again.",
    );
  }

  let assignment;
  try {
    assignment = await assignPlanService(lead.tenantId, input, actor, meta);
  } catch (err) {
    await prisma.enterpriseLead
      .updateMany({
        where: { id, activatedAt: claimedAt },
        data: { activatedAt: null, activatedByAdminId: null },
      })
      .catch(() => {});
    throw err;
  }

  let updated;
  try {
    updated = await runInTx(async (tx) => {
      const row = await tx.enterpriseLead.findUnique({ where: { id } });
      if (!row) throw notFoundLead();
      const history = [
        ...historyOf(row),
        historyEntry(
          "converted",
          actor,
          `Enterprise account activated.${input.reason ? ` ${input.reason}` : ""}`,
        ),
      ];
      return tx.enterpriseLead.update({
        where: { id },
        data: {
          status: "converted",
          activatedAt: claimedAt,
          activatedByAdminId: actor?.id ?? null,
          history,
        },
        include: { tenant: TENANT_SUMMARY },
      });
    });
  } catch (err) {
    logger.error("[enterprise-leads] plan assigned but lead not marked converted", {
      leadId: id,
      tenantId: lead.tenantId,
      error: err?.message,
    });
    throw refuse(
      409,
      "LEAD_RECORD_NOT_UPDATED",
      "The plan was assigned, but the request record could not be updated. Do not activate again: the tenant already has the plan.",
    );
  }

  background("activation email", () =>
    sendEnterpriseAccountActivationEmail(lead.email, lead.contactName),
  );

  return { lead: serializeLead(updated, { detail: true }), assignment };
}