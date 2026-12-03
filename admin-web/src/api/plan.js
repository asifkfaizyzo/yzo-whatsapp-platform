// admin-web/src/api/plan.js (do not remove this comment)
import api from './axios';

/**
 * Fetch Entitlement Registry metadata (canonical entitlement definitions & catalogs)
 */
export const getRegistry = async () => {
  const response = await api.get('/plans/registry');
  return response.data;
};

/**
 * List all subscription plans with optional filter query parameters
 * @param {Object} params { status, planType, visibility, isPromo, search, includeArchived }
 */
export const getPlans = async (params = {}) => {
  const response = await api.get('/plans', { params });
  return response.data;
};

/**
 * Fetch single plan details by ID
 * @param {string} id 
 */
export const getPlan = async (id) => {
  const response = await api.get(`/plans/${id}`);
  return response.data;
};

/**
 * Create a new subscription plan
 * @param {Object} planData 
 */
export const createPlan = async (planData) => {
  const response = await api.post('/plans', planData);
  return response.data;
};

/**
 * Update an existing subscription plan
 * @param {string} id 
 * @param {Object} planData 
 */
export const updatePlan = async (id, planData) => {
  const response = await api.put(`/plans/${id}`, planData);
  return response.data;
};

/**
 * Toggle active/inactive status for a plan
 * @param {string} id 
 */
export const togglePlanStatus = async (id) => {
  const response = await api.patch(`/plans/${id}/toggle-status`);
  return response.data;
};

/**
 * Reorder all plans
 * @param {Array<string>} orderedIds Complete list of plan IDs in desired order
 */
export const reorderPlans = async (orderedIds) => {
  const response = await api.patch('/plans/reorder', { orderedIds });
  return response.data;
};

/**
 * Archive a deprecated subscription plan (requires status=INACTIVE and liveSubscriptions=0)
 * @param {string} id 
 * @param {string} [reason] Optional reason for audit log
 */
export const archivePlan = async (id, reason) => {
  const response = await api.post(`/plans/${id}/archive`, { reason });
  return response.data;
};


/**
 * Delete a subscription plan (blocked if active subscribers exist)
 * @param {string} id 
 */
export const deletePlan = async (id) => {
  const response = await api.delete(`/plans/${id}`);
  return response.data;
};

/**
 * Fetch global GST/Tax settings
 */
export const getTaxSettings = async () => {
  const response = await api.get('/settings/tax');
  return response.data;
};

/**
 * Update global GST/Tax settings
 * @param {Object} taxData 
 */
export const updateTaxSettings = async (taxData) => {
  const response = await api.put('/settings/tax', taxData);
  return response.data;
};

const planApi = {
  getRegistry,
  getPlans,
  getPlan,
  createPlan,
  updatePlan,
  togglePlanStatus,
  archivePlan,
  reorderPlans,
  deletePlan,
  getTaxSettings,
  updateTaxSettings,
};

export default planApi;