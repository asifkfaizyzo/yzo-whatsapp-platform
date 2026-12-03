// admin-web/src/components/layout/AdminSidebar.jsx (do not remove this comment)
import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faTachographDigital,
  faUsers,
  faMoneyCheckDollar,
  faArrowTrendUp,
  faHeadset,
  faEnvelopeOpenText,
  faChartColumn,
  faShieldHalved,
  faGear,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { useMenuStore } from "../../store/useMenuStore";

const navItems = [
  { label: "Dashboard", path: "/dashboard", icon: faTachographDigital },
  { label: "Tenants", path: "/tenants", icon: faUsers },
  { label: "Plans", path: "/subscription-plans", icon: faMoneyCheckDollar },
  { label: "Revenue", path: "/revenue", icon: faArrowTrendUp },
  { label: "Tickets", path: "/tickets", icon: faHeadset },
  { label: "Enquiries", path: "/enquiries", icon: faEnvelopeOpenText },
  { label: "Reports", path: "/reports", icon: faChartColumn },
  { label: "Audit Logs", path: "/audit-logs", icon: faShieldHalved },
  { label: "Settings", path: "/settings", icon: faGear },
];

export const AdminSidebar = () => {
  const location = useLocation();
  const { mobileOpen, closeMobile } = useMenuStore();

  const isItemActive = (path) => {
    if (path === "/dashboard") {
      return location.pathname === "/dashboard";
    }
    return location.pathname.startsWith(path);
  };

  const renderNavContent = (scope) => (
    <div className="flex flex-col justify-center h-full min-h-0 bg-[#F4F7FB] select-none py-3 pl-2.5 pr-1">
      {/* Recessed Dock Track Container */}
      <div className="h-fit max-h-full my-auto overflow-y-auto space-y-1.5 p-1.5 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05),inset_0_1px_2px_rgba(15,23,42,0.02)] sidebar-nav [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        {navItems.map((item) => {
          const active = isItemActive(item.path);

          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={closeMobile}
              className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#125FE2]/40 rounded-xl"
            >
              <motion.div
                whileTap={{ scale: 0.95 }}
                className={`group relative flex flex-col items-center justify-center py-2.5 px-1 rounded-xl text-center transition-colors duration-150 ${
                  active
                    ? "text-white"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-100/80"
                }`}
              >
                {/* Flat Solid Blue Tile — Smoothly Gliding via layoutId */}
                {active && (
                  <motion.div
                    layoutId={`activeFlatTile-${scope}`}
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 32,
                      mass: 0.8,
                    }}
                    className="absolute inset-0 bg-[#125FE2] rounded-xl shadow-sm"
                  />
                )}

                {/* Font Awesome Icon */}
                <FontAwesomeIcon
                  icon={item.icon}
                  className={`relative z-10 w-5 h-5 transition-transform duration-200 ease-out group-hover:scale-105 group-hover:-translate-y-0.5 ${
                    active
                      ? "text-white"
                      : "text-slate-500 group-hover:text-slate-700"
                  }`}
                />

                {/* Label Below Icon */}
                <span
                  className={`relative z-10 text-[10.5px] mt-1 tracking-tight leading-tight line-clamp-1 font-medium transition-colors duration-150 ${
                    active
                      ? "text-white"
                      : "text-slate-500 group-hover:text-slate-800"
                  }`}
                >
                  {item.label}
                </span>
              </motion.div>
            </NavLink>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Compact Dock Rail (~84px) below Header */}
      <aside className="hidden md:flex flex-col w-[84px] flex-shrink-0 h-full bg-[#F4F7FB]">
        {renderNavContent("desktop")}
      </aside>

      {/* Mobile Drawer Overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={closeMobile}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            />

            {/* Slide-in Panel */}
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 300 }}
              className="relative w-24 bg-[#F4F7FB] h-full shadow-2xl flex flex-col z-10 border-r border-slate-200"
            >
              {/* Mobile Close Button */}
              <div className="flex justify-end p-2 border-b border-slate-200/60 bg-white shrink-0">
                <button
                  type="button"
                  onClick={closeMobile}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  <FontAwesomeIcon icon={faXmark} className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0">{renderNavContent("mobile")}</div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

export default AdminSidebar;
