// admin-web/src/api/addon.js (do not remove this comment)
import api from './axios';

/**
 * Fetch all Add-Ons with linked plan summary and edit-lock statuses
 */
export const getAddOns = async (params = {}) => {
  const response = await api.get('/addons', { params });
  return response.data;
};

/**
 * Fetch single Add-On details
 */
export const getAddOn = async (id) => {
  const response = await api.get(`/addons/${id}`);
  return response.data;
};

/**
 * Create a new Add-On catalog entry
 */
export const createAddOn = async (payload) => {
  const response = await api.post('/addons', payload);
  return response.data;
};

/**
 * Update existing Add-On (handles locked price/entitlements vs always-editable plan links)
 */
export const updateAddOn = async (id, payload) => {
  const response = await api.put(`/addons/${id}`, payload);
  return response.data;
};

/**
 * Toggle active/inactive status of an Add-On
 */
export const toggleAddOnStatus = async (id) => {
  const response = await api.patch(`/addons/${id}/toggle-status`);
  return response.data;
};

/**
 * Reorder Add-Ons by passing ordered array of IDs
 */
export const reorderAddOns = async (orderedIds) => {
  const response = await api.patch('/addons/reorder', { orderedIds });
  return response.data;
};

/**
 * Delete an Add-On (fails if purchase history exists)
 */
export const deleteAddOn = async (id) => {
  const response = await api.delete(`/addons/${id}`);
  return response.data;
};