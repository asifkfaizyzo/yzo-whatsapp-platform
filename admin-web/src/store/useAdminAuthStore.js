// admin-web/src/store/useAdminAuthStore.js (do not remove this comment)
import { create } from "zustand";
import axios from "axios";

let checkAuthPromise = null;

export const useAdminAuthStore = create((set) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isLoading: true,

  // ── Initialize Auth on App Mount ──
  checkAuth: async () => {
    // If a checkAuth call is already in progress, return the active promise
    if (checkAuthPromise) {
      return checkAuthPromise;
    }

    checkAuthPromise = (async () => {
      set({ isLoading: true });
      try {
        const response = await axios.post(
          `${import.meta.env.VITE_API_URL}/sradmin/refresh`,
          {},
          { withCredentials: true },
        );

        const accessToken =
          response.data?.data?.accessToken || response.data?.accessToken;
        const srAdmin =
          response.data?.data?.srAdmin || response.data?.srAdmin;

        if (!accessToken) {
          throw new Error("User session invalid or incomplete");
        }

        let userData =
          srAdmin || JSON.parse(localStorage.getItem("user") || "null");

        if (!userData) {
          userData = { name: "Super Admin", type: "SUPERADMIN" };
        }
        localStorage.setItem("user", JSON.stringify(userData));

        set({
          user: userData,
          accessToken,
          isAuthenticated: true,
          isLoading: false,
        });

        return { success: true, accessToken };
      } catch (error) {
        console.log("Refresh Failed:", error.response?.data || error.message);
        localStorage.removeItem("user");
        set({
          user: null,
          accessToken: null,
          isAuthenticated: false,
          isLoading: false,
        });
        return { success: false };
      } finally {
        checkAuthPromise = null;
      }
    })();

    return checkAuthPromise;
  },

  // ── Login ──
  login: (userData, token) => {
    localStorage.setItem("user", JSON.stringify(userData));
    set({
      user: userData,
      accessToken: token,
      isAuthenticated: true,
      isLoading: false,
    });
  },

  // ── Logout ──
  logout: async () => {
    set({ isLoading: true });
    try {
      await axios.post(
        `${import.meta.env.VITE_API_URL}/sradmin/logout`,
        {},
        { withCredentials: true },
      );
    } catch (error) {
      console.error("Logout error on server:", error);
    } finally {
      localStorage.removeItem("user");
      set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  },
}));