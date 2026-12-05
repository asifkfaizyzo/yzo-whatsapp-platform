// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantTeamTab.jsx (do not remove this comment)
import React, { useState, useCallback } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faKey,
  faSignOutAlt,
  faSyncAlt,
  faUserCheck,
  faUserSlash,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";
import { ToneBadge } from "../../../../TenantBadges";
import { formatDate, getRelativeTime } from "../../../../../tenant.constants";
import { useTabFeedback, TabFeedbackBanner } from "../../TenantDetailModal";
import {
  deactivateUser,
  forceLogoutTenant,
  getTenantById,
  reactivateUser,
} from "../../../../../../../api/tenants";

// Prisma enum AvailabilityStatus: AVAILABLE | AWAY | OFFLINE.
// ('ONLINE' is not a valid value — this was the old bug.)
const AVAILABILITY_META = {
  AVAILABLE: { label: "Available", tone: "emerald" },
  AWAY: { label: "Away", tone: "amber" },
  OFFLINE: { label: "Offline", tone: "slate" },
};

const TenantTeamTab = ({
  tenant,
  detail,
  tenantId,
  onToggleAgentStatus,
  onForceLogoutAgent,
  onTenantUpdated,
  onRefresh,
  notify,
}) => {
  const { feedback, notify: localNotify, clearFeedback } = useTabFeedback();
  const push = useCallback(
    (type, msg) => {
      localNotify(type, msg);
      notify?.(type, msg);
    },
    [localNotify, notify],
  );

  const [busyAgentId, setBusyAgentId] = useState(null);

  const tenantData = detail || tenant;
  const resolvedTenantId = tenantId || tenantData?.id;

  if (!tenantData && !resolvedTenantId) return null;

  const agents = tenantData?.agents || [];
  const activeCount = agents.filter((agent) => agent.isActive).length;

  const refreshTenant = async () => {
    if (resolvedTenantId && typeof onTenantUpdated === "function") {
      const res = await getTenantById(resolvedTenantId);
      if (res?.success && res.data) {
        onTenantUpdated(res.data);
        return;
      }
    }
    await onRefresh?.();
  };

  const handleToggle = async (agent) => {
    setBusyAgentId(agent.id);
    try {
      if (typeof onToggleAgentStatus === "function") {
        await onToggleAgentStatus(agent.id, agent.isActive);
        return;
      }
      const res = agent.isActive
        ? await deactivateUser(agent.id)
        : await reactivateUser(agent.id);
      if (!res.success) {
        push("error", res.message || "Failed to update agent status.");
        return;
      }
      push(
        "success",
        res.message ||
          `Agent ${agent.isActive ? "deactivated" : "reactivated"}.`,
      );
      await refreshTenant();
    } finally {
      setBusyAgentId(null);
    }
  };

  const handleForceLogout = async (agent) => {
    if (!resolvedTenantId) return;
    setBusyAgentId(agent.id);
    try {
      const payload = {
        agentId: agent.id,
        reason: "Signed out by administrator",
      };
      if (typeof onForceLogoutAgent === "function") {
        await onForceLogoutAgent(resolvedTenantId, payload);
        return;
      }
      const res = await forceLogoutTenant(resolvedTenantId, payload);
      if (!res.success) {
        push("error", res.message || "Failed to sign out agent.");
        return;
      }
      push("success", res.message || "Agent signed out.");
    } finally {
      setBusyAgentId(null);
    }
  };

  if (agents.length === 0) {
    return (
      <div className="space-y-4">
        <TabFeedbackBanner feedback={feedback} onDismiss={clearFeedback} />
        <div className="py-12 px-4 text-center bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center mx-auto mb-3">
            <FontAwesomeIcon icon={faUsers} className="text-sm" />
          </div>
          <p className="text-sm font-bold text-slate-900 tracking-tight">
            No Team Agents Found
          </p>
          <p className="text-xs text-slate-500 mt-1">
            This organization has not added any additional team members yet.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <TabFeedbackBanner feedback={feedback} onDismiss={clearFeedback} />

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        {/* Card Header Bar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
              <FontAwesomeIcon
                icon={faUsers}
                className="text-xs text-[#125FE2]"
              />
              <span>Team &amp; Agent Roster</span>
            </h4>
            <span className="px-2 py-0.5 rounded-lg bg-[#F8FAFC] border border-slate-200/80 text-[11px] font-semibold text-slate-700 tnum">
              {agents.length} total
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-700 tnum">
              {activeCount} active
            </span>
          </div>

          <p className="text-[11px] text-slate-400">
            Deactivating ends the agent&apos;s sessions; reactivating needs a
            free seat.
          </p>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-left text-[11px] font-medium text-slate-500">
                <th className="px-4 sm:px-5 py-2.5">Agent</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Availability</th>
                <th className="px-4 py-2.5">Last Login</th>
                <th className="px-4 py-2.5">Created</th>
                <th className="px-4 sm:px-5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {agents.map((agent) => {
                const isBusy = busyAgentId === agent.id;
                const availabilityKey = (
                  agent.availabilityStatus || "OFFLINE"
                ).toUpperCase();
                const availabilityMeta = AVAILABILITY_META[availabilityKey] || {
                  label: availabilityKey,
                  tone: "slate",
                };
                const initials = (agent.name || agent.username || "A")
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <tr
                    key={agent.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="px-4 sm:px-5 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center text-xs font-bold shrink-0">
                          {initials}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-xs sm:text-[13px] text-slate-900 truncate">
                              {agent.name || agent.username || "Unnamed Agent"}
                            </span>
                            {agent.username && (
                              <span className="px-1.5 py-0.5 rounded-md font-mono text-[10px] font-semibold bg-[#F8FAFC] text-slate-600 border border-slate-200/80">
                                @{agent.username}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-slate-500 truncate">
                            {agent.email || "—"}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <ToneBadge tone={agent.isActive ? "emerald" : "rose"}>
                          {agent.isActive ? "Active" : "Deactivated"}
                        </ToneBadge>
                        {agent.mustChangePassword && (
                          <ToneBadge tone="amber" dot={false} icon={faKey}>
                            Temp Pass
                          </ToneBadge>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <ToneBadge tone={availabilityMeta.tone}>
                        {availabilityMeta.label}
                      </ToneBadge>
                    </td>

                    <td className="px-4 py-3 text-xs font-medium text-slate-600 tnum whitespace-nowrap">
                      {getRelativeTime(agent.lastLoginAt)}
                    </td>

                    <td className="px-4 py-3 text-xs text-slate-500 tnum whitespace-nowrap">
                      {formatDate(agent.createdAt)}
                    </td>

                    <td className="px-4 sm:px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleForceLogout(agent)}
                          className="h-8 px-3 rounded-xl border border-slate-200/80 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-[#125FE2] disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors"
                          title="Ends every active session for this agent"
                        >
                          <FontAwesomeIcon
                            icon={faSignOutAlt}
                            className="text-[11px]"
                          />
                          <span>Sign Out</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggle(agent)}
                          className={`h-8 px-3 rounded-xl border text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors ${
                            agent.isActive
                              ? "border-rose-200/80 bg-rose-50/60 text-rose-600 hover:bg-rose-100/60"
                              : "border-emerald-200/80 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/70"
                          }`}
                        >
                          <FontAwesomeIcon
                            icon={
                              isBusy
                                ? faSyncAlt
                                : agent.isActive
                                  ? faUserSlash
                                  : faUserCheck
                            }
                            className={`text-[11px] ${
                              isBusy ? "animate-spin" : ""
                            }`}
                          />
                          <span>
                            {agent.isActive ? "Deactivate" : "Reactivate"}
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default TenantTeamTab;