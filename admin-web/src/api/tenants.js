// admin-web/src/api/tenants.js (do not remove this comment)
import api from './axios';

const cleanParams = (params = {}) => {
  const cleaned = {};
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined && value !== false) {
      cleaned[key] = value;
    }
  });
  return cleaned;
};

export const fetchTenants = async (params = {}) => {
  try {
    const res = await api.get('/tenants', { params: cleanParams(params) });
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch organizations',
      errors: err.response?.data?.errors,
    };
  }
};

export const getTenantStats = async () => {
  try {
    const res = await api.get('/tenants/stats');
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch tenant statistics',
    };
  }
};

export const getTenantById = async (id) => {
  try {
    const res = await api.get(`/tenants/${id}`);
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch organization details',
    };
  }
};

export const createTenant = async (payload) => {
  try {
    const res = await api.post('/tenants', payload);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to create organization',
      errors: err.response?.data?.errors,
    };
  }
};

export const registerTenant = createTenant;

export const updateTenant = async (id, payload) => {
  try {
    const res = await api.put(`/tenants/${id}`, payload);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to update organization profile',
      errors: err.response?.data?.errors,
    };
  }
};

export const blockTenant = async (id, reason) => {
  try {
    const res = await api.patch(`/tenants/${id}/block`, { reason });
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to block organization',
      errors: err.response?.data?.errors,
    };
  }
};

export const unblockTenant = async (id) => {
  try {
    const res = await api.patch(`/tenants/${id}/unblock`, {});
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to unblock organization',
    };
  }
};

export const deleteTenant = async (id, confirmName) => {
  try {
    const res = await api.delete(`/tenants/${id}`, {
      data: { confirmName },
    });
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to delete organization',
      errors: err.response?.data?.errors,
    };
  }
};

export const revealTempPassword = async (id) => {
  try {
    const res = await api.post(`/tenants/${id}/temp-password/reveal`, {});
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to reveal temporary password',
    };
  }
};

export const regenerateTempPassword = async (id, payload) => {
  try {
    const res = await api.post(`/tenants/${id}/temp-password/regenerate`, payload);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to regenerate temporary password',
      errors: err.response?.data?.errors,
    };
  }
};

export const listTenantSessions = async (id) => {
  try {
    const res = await api.get(`/tenants/${id}/sessions`);
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch active sessions',
    };
  }
};

export const listSessions = listTenantSessions;

export const forceLogoutTenant = async (id, payload = {}) => {
  try {
    const res = await api.post(`/tenants/${id}/force-logout`, payload);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to force sign out sessions',
    };
  }
};

export const forceLogout = forceLogoutTenant;

export const deactivateUser = async (userId) => {
  try {
    const res = await api.patch(`/tenants/users/${userId}/deactivate`, {});
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to deactivate team member',
    };
  }
};

export const reactivateUser = async (userId) => {
  try {
    const res = await api.patch(`/tenants/users/${userId}/reactivate`, {});
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to reactivate team member',
    };
  }
};


export const checkTenantUsername = async (username) => {
  try {
    const res = await api.get('/tenants/check-username', {
      params: { username },
    });
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to check username availability',
    };
  }
};


export const suggestTenantUsername = async (params = {}) => {
  try {
    const res = await api.get('/tenants/suggest-username', {
      params: cleanParams(params),
    });
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to generate username suggestions',
    };
  }
};

// GET /sradmin/superadmin/audit-logs?tenantId=... (returns { logs, pagination })
export const getTenantAuditLogs = async (tenantId, params = {}) => {
  try {
    const res = await api.get('/superadmin/audit-logs', {
      params: cleanParams({ ...params, tenantId }),
    });
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch tenant activity logs',
    };
  }
};

// GET /sradmin/addons (returns { addOns, total })
export const getAddOnsCatalog = async (params = {}) => {
  try {
    const res = await api.get('/addons', { params: cleanParams(params) });
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch add-on catalog',
    };
  }
};