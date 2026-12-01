// tenant-web/src/routes/ProtectedRoute.jsx (do not remove this comment)
import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { isAuthenticated, user, isLoading, isHydrated } = useAuthStore();
  const location = useLocation();

  // ⏳ Wait for checkAuth() to finish — don't redirect yet
  if (!isHydrated || isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-[#125EF2]" />
      </div>
    );
  }

  // ❌ Not logged in
  if (!isAuthenticated || !user) {
    if (location.pathname === "/signup") {          // ← was /register
      return children;
    }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // ❌ Wrong role
  const role = user.type === "TENANT" ? "admin" : "agent";
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/dashboard" replace />;
  }

  // 1. Mandatory password change (Admin-created tenant or forced change)
  if (
    user?.mustChangePassword ||
    user?.access?.passwordChangeOnly ||
    user?.access?.state === "PASSWORD_CHANGE"
  ) {
    if (location.pathname !== "/reset-password") {
      return <Navigate to="/reset-password" replace />;
    }
    return children;
  }

  // 2. Tenant routing and access rules
  if (user?.type === "TENANT") {
    const step = Number(user.onboardingStep || 1);
    const isPlanPage =
      location.pathname === "/select-plan" ||
      location.pathname === "/plans" ||
      location.pathname === "/payment" ||
      location.pathname === "/checkout" ||
      location.pathname === "/enterprise-request";

    // Scenario A: Mid-onboarding dropout (Steps 1 to 5)
    const isMidOnboarding =
      user.access?.state === "SETUP" ||
      (!user.onboardingCompleted && step < 6);

    if (isMidOnboarding) {
      if (location.pathname !== "/signup") {
        return <Navigate to="/signup" replace />;
      }
      return children;
    }

    // Scenario B: Wizard completed, needs plan selection (Step 6)
    const needsPlan =
      user.access?.code === "PLAN_REQUIRED" ||
      user.access?.state === "PLAN_REQUIRED" ||
      (!user.onboardingCompleted && step >= 6);

    if (needsPlan) {
      if (location.pathname === "/signup") {
        return <Navigate to="/select-plan" replace />;
      }
      if (isPlanPage) {
        return children;
      }
      return <Navigate to="/select-plan" replace />;
    }

    // Scenario C: Onboarding completed
    if (user.onboardingCompleted) {
      // Setup gate: completed onboarding but missing newer fields
      if (user?.setup?.isComplete === false) {
        if (location.pathname !== "/signup") {
          return <Navigate to="/signup" state={{ setupMode: true }} replace />;
        }
        return children;
      }

      // Enterprise Pending check
      if (user?.planStatus === "enterprise_pending") {
        if (location.pathname !== "/enterprise-request") {
          return <Navigate to="/enterprise-request" replace />;
        }
        return children;
      }

      // Already finished onboarding - prevent accessing signup page
      if (location.pathname === "/signup") {
        return <Navigate to="/dashboard" replace />;
      }

      // Fallback: If subscription is somehow missing, redirect to plan selection
      if (
        !user.planId &&
        user?.planStatus !== "enterprise_active" &&
        !isPlanPage
      ) {
        return <Navigate to="/select-plan" replace />;
      }
    }
  }

  return children;
};

export default ProtectedRoute;