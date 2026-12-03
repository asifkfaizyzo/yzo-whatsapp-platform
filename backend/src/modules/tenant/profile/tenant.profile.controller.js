// backend/src/modules/tenant/profile/tenant.profile.controller.js (do not remove this comment)
import prisma from "../../../config/prisma.js";
import {
  updateTenantByIdService,
  updateTenantPasswordService,
  uploadTenantLogoService,
  deleteTenantLogoService,
} from "./tenant.profile.service.js";
import { extractRequestMeta } from "../../../lib/utils/request.meta.js";
import { getSetupStatus } from "../auth/tenant.setup.service.js";
import { formatPendingPlan } from "../plans/tenant.plans.service.js";
import {
  SUBSCRIPTION,
  SUBSCRIPTION_GRACE,
  effectiveSubscription,
} from "../../../lib/access/index.js";

const NO_SUBSCRIPTION = Object.freeze({
  subscriptionStatus: SUBSCRIPTION.NONE,
  planPeriodEnd: null,
  graceEndsAt: null,
});

export const getLoggedInTenant = async (req, res) => {
  try {
    const tenantId = req.tenant?.id;

    if (!tenantId) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
        code: "INVALID_CREDENTIALS",
      });
    }

    const row = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        tenantName: true,
        email: true,
        username: true,
        phone: true,
        address: true,
        firstName: true,
        lastName: true,
        password: true,
        websiteUrl: true,
        industry: true,
        companySize: true,
        country: true,
        useCase: true,
        logo: true,
        timezone: true,
        authProvider: true,
        isEmailVerified: true,
        onboardingStatus: true,
        accountStatus: true,
        onboardingStep: true,
        onboardingCompletedAt: true,
        createdVia: true,
        mustChangePassword: true,
        deletedAt: true,
        createdAt: true,
        subscription: {
          select: {
            planId: true,
            currentPlan: true,
            billingCycle: true,
            subscriptionStatus: true,
            planActivatedAt: true,
            planPeriodStart: true,
            planPeriodEnd: true,
            planSource: true,
            moneyReceived: true,
            graceEndsAt: true,
            autopayStatus: true,
            cancelRequestedAt: true,
            dataDeletionDate: true,
            pendingPlanId: true,
            pendingBillingCycle: true,
            pendingPlanAssignedAt: true,
            pendingPlan: {
              select: {
                id: true,
                name: true,
                planType: true,
                status: true,
              },
            },
            plan: {
              select: {
                id: true,
                name: true,
                planType: true,
                visibility: true,
                status: true,
                badgeText: true,
              },
            },
          },
        },
      },
    });

    if (!row || row.deletedAt) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
        code: "INVALID_CREDENTIALS",
      });
    }

    const {
      password,
      subscription: sub,
      deletedAt: _deletedAt,
      ...tenantFields
    } = row;

    const eff = effectiveSubscription(sub ?? NO_SUBSCRIPTION, new Date());
    const isTrial = eff.state === SUBSCRIPTION.TRIALING;

    // Raw staged-plan columns stay server-side. The client gets only the shaped,
    // ACTIVE-only `pendingPlan`.
    const pendingPlan = formatPendingPlan(sub);
    const {
      pendingPlanId: _pendingPlanId,
      pendingBillingCycle: _pendingBillingCycle,
      pendingPlanAssignedAt: _pendingPlanAssignedAt,
      pendingPlan: _stagedPlanRow,
      ...subFields
    } = sub || {};


    const subData = {
      ...subFields,
      pendingPlan,
      planName: sub?.plan?.name || sub?.currentPlan || null,
      subscriptionStatus: eff.inGrace ? SUBSCRIPTION_GRACE : eff.state,
      inGrace: eff.inGrace,
      isTrial,
      trialEndsAt: isTrial ? sub?.planPeriodEnd || null : null,
    };

    const a = req.access;

    return res.status(200).json({
      success: true,
      data: {
        ...tenantFields,
        ...subData,
        subscription: sub ? subData : null,
        hasPassword: !!password,
        setup: getSetupStatus(row),
        access: a
          ? {
              state: a.state,
              code: a.code,
              message: a.message,
              notice: a.notice,
              canUseApp: a.canUseApp,
              canUseBilling: a.canUseBilling,
              canUseSetup: a.canUseSetup,
              passwordChangeOnly: a.passwordChangeOnly,
              billingOnly: a.billingOnly,
            }
          : null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateTenantProfile = async (req, res) => {
  try {
    const tenantId = req.tenant?.id;
    const meta = { ...extractRequestMeta(req), sessionId: req.sessionId }


    if (!tenantId) {
      return res.status(401).json({
        success: false,
        message: "Tenant not authenticated",
      });
    }

    // NOTE: email is intentionally excluded from self-serve updates.
    // Email changes require OTP verification (handled separately).
    const {
      tenantName,
      firstName,
      lastName,
      phone,
      address,
      websiteUrl,
      industry,
      companySize,
      country,
      timezone,
      logo,
    } = req.body;

    const result = await updateTenantByIdService(
      tenantId,
      {
        tenantName,
        firstName,
        lastName,
        phone,
        address,
        websiteUrl,
        industry,
        companySize,
        country,
        timezone,
        logo,
      },
      null,
      meta,
    );

    return res.status(200).json({
      success: true,
      message: "Tenant profile updated successfully",
      data: result.tenant,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateTenantPassword = async (req, res) => {
  try {
    const tenantId = req.tenant?.id;
    if (!tenantId) {
      return res.status(401).json({
        success: false,
        message: "Tenant not authenticated",
      });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body;
    const result = await updateTenantPasswordService(
      tenantId,
      { currentPassword, newPassword, confirmPassword },
      extractRequestMeta(req),
    );

    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const uploadTenantLogo = async (req, res) => {
  try {
    const result = await uploadTenantLogoService(req.tenantId, req.file);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteTenantLogo = async (req, res) => {
  try {
    const result = await deleteTenantLogoService(req.tenantId);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};
