// tenant-web/src/api/plan.js (do not remove this comment)
import api from "./axios";

// Get all active plans (public — no auth needed)
export const getPublicPlans = async () => {
  try {
    const response = await api.get("/plans/public");
    return {
      success: true,
      data: response.data.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to fetch plans",
    };
  }
};

// Get authenticated tenant plans catalog
export const getTenantPlans = async () => {
  try {
    const response = await api.get("/plans");
    return {
      success: true,
      data: response.data.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to fetch tenant plans",
    };
  }
};

// Get current subscription summary
export const getCurrentSubscription = async () => {
  try {
    const response = await api.get("/plans/current");
    return {
      success: true,
      data: response.data.data,
    };
  } catch (error) {
    return {
      success: false,
      message:
        error.response?.data?.message || "Failed to fetch current subscription",
    };
  }
};

// Start Cardless Free Trial
export const startPlanTrial = async (planId) => {
  try {
    const response = await api.post("/plans/start-trial", { planId });
    return {
      success: true,
      data: response.data.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to start free trial",
    };
  }
};

// Create Razorpay Recurring Subscription (Autopay)
export const createPaidSubscription = async (
  planId,
  billingType = "monthly",
) => {
  try {
    const billingCycle = (billingType || "monthly").toUpperCase();
    const response = await api.post("/plans/create-subscription", {
      planId,
      billingCycle,
    });
    return {
      success: true,
      data: response.data.data || response.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to create subscription",
    };
  }
};

// Verify Paid Subscription signature and activate
export const verifyPaidSubscription = async (subscriptionData) => {
  try {
    const response = await api.post(
      "/plans/verify-subscription",
      subscriptionData,
    );
    return {
      success: true,
      data: response.data.data,
      message: response.data.message,
    };
  } catch (error) {
    return {
      success: false,
      message:
        error.response?.data?.message || "Subscription verification failed",
    };
  }
};

// Create Razorpay order (One-time fallback)
export const createPaymentOrder = async (planId, billingType = "monthly") => {
  try {
    const billingCycle = (billingType || "monthly").toUpperCase();
    const response = await api.post("/plans/create-order", {
      planId,
      billingCycle,
    });
    return {
      success: true,
      data: response.data.data || response.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to create order",
    };
  }
};

// Verify payment and activate plan (One-time fallback)
export const verifyPayment = async (paymentData) => {
  try {
    const response = await api.post("/plans/verify-order", paymentData);
    return {
      success: true,
      data: response.data.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Payment verification failed",
    };
  }
};

// Fetch Public GST Settings
export const getPublicTaxSettings = async () => {
  try {
    const res = await api.get("/settings/tax/public");
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: true,
      data: {
        gstEnabled: false,
        gstPercent: 0,
        gstType: "CGST_SGST",
      },
    };
  }
};