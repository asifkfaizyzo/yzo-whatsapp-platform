// admin-web/src/api/axios.js (do not remove this comment)
import axios from "axios";
import { useAdminAuthStore } from "../store/useAdminAuthStore";

const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL}/sradmin`,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Wait for initial checkAuth if still loading, then attach Access Token
api.interceptors.request.use(
  async (config) => {
    const store = useAdminAuthStore.getState();

    // If app is still mounting/checking auth, wait for it before dispatching
    if (store.isLoading && store.checkAuth) {
      await store.checkAuth();
    }

    const token = useAdminAuthStore.getState().accessToken;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Queue Concurrent Refresh Requests via useAdminAuthStore.checkAuth
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Do not attempt refresh on auth routes themselves
    if (
      originalRequest.url?.includes("/login") ||
      originalRequest.url?.includes("/refresh")
    ) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const result = await useAdminAuthStore.getState().checkAuth();
        const newAccessToken = useAdminAuthStore.getState().accessToken;

        if (!result?.success || !newAccessToken) {
          throw new Error("Token refresh failed");
        }

        processQueue(null, newAccessToken);
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        await useAdminAuthStore.getState().logout();
        window.location.href = "/login";
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  },
);

export default api;