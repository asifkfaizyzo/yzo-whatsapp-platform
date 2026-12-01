// tenant-web/src/layouts/MainLayout.jsx (do not remove this comment)

import React, { useEffect, useState, useRef } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import TopNavBar from "../components/TopNavBar";
import ExpiredSubscriptionBanner from "../components/billing/ExpiredSubscriptionBanner";
import SubscriptionStatusModal from "../components/SubscriptionStatusModal";
import api from "../api/axios";
import { useAuthStore } from "../store/useAuthStore";
import { useWhatsAppStore } from "../store/useWhatsAppStore";
import CallOverlay from "../components/calls/CallOverlay";
import { useCallSocketListener } from "../hooks/useCallSocketListener";

export default function MainLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, accessToken } = useAuthStore();
  const [tenantStatus, setTenantStatus] = useState("APPROVED");
  const [userRole, setUserRole] = useState("agent");
  const [loading, setLoading] = useState(true);
  const fetchedMeRef = useRef(false);

  // ✅ WhatsApp Store actions
  const fetchStatus = useWhatsAppStore((s) => s.fetchStatus);
  const bindSocket = useWhatsAppStore((s) => s.bindSocket);
  const resetWa = useWhatsAppStore((s) => s.reset);

  // ✅ Global Call Listeners
  useCallSocketListener();

  // ✅ Bootstrap WhatsApp status once when app loads
  useEffect(() => {
    if (!accessToken) {
      resetWa();
      return;
    }
    fetchStatus();
    bindSocket();
  }, [accessToken, fetchStatus, bindSocket, resetWa]);

  // ── Session & Role Verification ──
  useEffect(() => {
    if (!accessToken || !user) {
      navigate("/login");
      return;
    }

    try {
      const role = user.type === "TENANT" ? "admin" : "agent";
      setUserRole(role);

      const status = user.status || "APPROVED";
      setTenantStatus(status);

      // Fetch fresh tenant status from database to sync
      if (user.type === "TENANT" && !fetchedMeRef.current) {
        fetchedMeRef.current = true;
        api
          .get("/me")
          .then((res) => {
            if (res.data?.success && res.data?.data) {
              const freshTenant = res.data.data;

              // If tenant status became BLOCKED or de-activated, record status without silent kickout
              if (
                freshTenant.status === "BLOCKED" ||
                freshTenant.accountStatus === "BLOCKED" ||
                !freshTenant.isActive
              ) {
                setTenantStatus("BLOCKED");
              }

              if (freshTenant.status !== user.status) {
                // Status updated! Sync with state
                useAuthStore.setState((state) => ({
                  user: { ...state.user, status: freshTenant.status },
                }));
                setTenantStatus(freshTenant.status);
              }
              // Sync all fresh tenant and subscription state from DB
              useAuthStore.setState((state) => ({
                user: { ...state.user, ...freshTenant },
              }));
              setTenantStatus(freshTenant.status);
            }
          })
          .catch((err) => {
            console.error("Failed to sync tenant status:", err);
            if (err.response?.status === 403 || err.response?.status === 401) {
              console.warn(
                "Unauthorized access or blocked account. Logging out.",
              );
              useAuthStore.getState().logout();
              navigate("/login");
            }
          });
      }

      if (status === "PENDING") {
        const allowedPendingPaths = ["/dashboard", "/dashboard/settings"];
        const isAllowed = allowedPendingPaths.some(
          (path) =>
            location.pathname === path || location.pathname === path + "/",
        );
        if (!isAllowed) {
          console.warn("Restricted account: Redirecting to Dashboard.");
          navigate("/dashboard");
          return;
        }
      }

      // Role-based Route Protection
      const adminOnlyPaths = [
        "/dashboard/broadcasts",
        "/dashboard/templates",
        "/dashboard/team",
        "/dashboard/reports",
      ];

      const isAdminPath = adminOnlyPaths.some((path) =>
        location.pathname.startsWith(path),
      );

      if (role !== "admin" && isAdminPath) {
        console.warn(
          "Unauthorized access: Redirecting agent to Inbox console.",
        );
        navigate("/dashboard/inbox");
      }
    } catch (e) {
      console.error("Failed to parse user role:", e);
    }
    setLoading(false);
  }, [navigate, location.pathname, accessToken, user]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8fafc]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-[#CFE0FD] border-t-emerald-600 rounded-full animate-spin"></div>
          <p className="text-sm text-slate-500 font-medium">
            Verifying session...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#f8fafc] overflow-hidden">
      {/* Sidebar (fixed full-height) + Spacer */}
      <Sidebar userRole={userRole} tenantStatus={tenantStatus} />

      {/* Right side: Header + Content */}
      <div className="flex-1 flex flex-col overflow-hidden min-h-screen">
        {/* Header */}
        <TopNavBar />

        {/* Blocked Account Modal (informs user and provides support contact without loop) */}
        {(tenantStatus === "BLOCKED" ||
          user?.accountStatus === "BLOCKED" ||
          user?.access?.code === "ACCOUNT_BLOCKED") && (
          <SubscriptionStatusModal
            isOpen={true}
            status="BLOCKED"
            supportEmail="info@sudoreply.com"
            onClose={() => {
              useAuthStore.getState().logout();
              navigate("/login");
            }}
          />
        )}

        {/* Expired / Grace Period Subscription Banner */}
        {user?.subscriptionStatus?.toUpperCase() === "GRACE_PERIOD" && (
          <SubscriptionStatusModal
            variant="banner"
            status="GRACE_PERIOD"
            supportEmail="info@sudoreply.com"
          />
        )}

        {/* Expired Subscription Banner (safely positioned inside main content column) */}
        {(user?.subscriptionStatus === "expired" ||
          user?.subscriptionStatus?.toUpperCase() === "EXPIRED") &&
          user?.planPeriodEnd && (
            <ExpiredSubscriptionBanner
              expiredDate={user.planPeriodEnd}
              dataDeletionDate={user.dataDeletionDate}
            />
          )}

        {/* Dynamic Content Panel */}
        <main className="flex-1 p-6 lg:p-8 overflow-y-auto">
          <Outlet context={{ tenantStatus }} />
        </main>
      </div>

      {/* Global Call Overlay */}
      <CallOverlay />
    </div>
  );
}
