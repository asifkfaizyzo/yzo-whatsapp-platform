// admin-web/src/store/useMenuStore.js (do not remove this comment)
import { create } from "zustand";
import { persist } from "zustand/middleware";

export const useMenuStore = create(
  persist(
    (set) => ({
      activeMenu: "dashboard",
      breadcrumbs: ["Dashboard"],
      mobileOpen: false,

      setActiveMenu: (menuId) => set({ activeMenu: menuId }),
      setBreadcrumbs: (crumbs) =>
        set({ breadcrumbs: Array.isArray(crumbs) ? crumbs : [crumbs] }),
      setMobileOpen: (open) => set({ mobileOpen: open }),
      toggleMobileOpen: () => set((state) => ({ mobileOpen: !state.mobileOpen })),
    }),
    {
      name: "sudoreply-menu-storage",
      partialize: (state) => ({
        activeMenu: state.activeMenu,
      }),
    },
  ),
);