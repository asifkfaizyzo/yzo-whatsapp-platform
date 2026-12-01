// admin-web/src/pages/Tenants/comps/modals/tabs/TenantTeamTab.jsx (do not remove this comment)
import React, { useState } from 'react';
import { Users, LogOut, UserX, UserCheck, KeyRound } from 'lucide-react';
import { ToneBadge } from '../../TenantBadges';
import { getRelativeTime, formatDate } from '../../../tenant.constants';

const TenantTeamTab = ({
  tenant,
  onToggleAgentStatus,
  onForceLogoutAgent,
}) => {
  const [busyAgentId, setBusyAgentId] = useState(null);
  const agents = tenant?.agents || [];

  const handleToggle = async (agent) => {
    setBusyAgentId(agent.id);
    await onToggleAgentStatus?.(agent.id, agent.isActive);
    setBusyAgentId(null);
  };

  const handleForceLogout = async (agent) => {
    setBusyAgentId(agent.id);
    await onForceLogoutAgent?.(tenant.id, {
      agentId: agent.id,
      reason: 'Signed out by administrator',
    });
    setBusyAgentId(null);
  };

  if (agents.length === 0) {
    return (
      <div className="py-12 text-center bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]">
        <div className="w-11 h-11 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center mx-auto mb-3">
          <Users size={20} />
        </div>
        <p className="text-sm font-bold text-slate-800">No Team Agents Found</p>
        <p className="text-xs text-slate-400 mt-1">
          This organization has not added any additional team members yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-0.5">
        <p className="text-xs text-slate-500">
          Showing{' '}
          <span className="font-bold text-slate-800 tnum">{agents.length}</span>{' '}
          team member{agents.length === 1 ? '' : 's'}
        </p>
      </div>

      <div className="border border-slate-200/85 rounded-2xl overflow-hidden bg-white shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2.5">Agent</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Availability</th>
                <th className="px-4 py-2.5">Last Login</th>
                <th className="px-4 py-2.5">Created</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {agents.map((agent) => {
                const isBusy = busyAgentId === agent.id;
                return (
                  <tr
                    key={agent.id}
                    className="hover:bg-[#125FE2]/[0.025] transition-colors"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[13px] text-slate-900">
                            {agent.name || agent.username || 'Unnamed Agent'}
                          </span>
                          {agent.username && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200/70">
                              @{agent.username}
                            </span>
                          )}
                        </div>
                        <span className="text-[11.5px] text-slate-400 truncate">
                          {agent.email || '—'}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <ToneBadge tone={agent.isActive ? 'emerald' : 'rose'}>
                          {agent.isActive ? 'Active' : 'Deactivated'}
                        </ToneBadge>
                        {agent.mustChangePassword && (
                          <ToneBadge tone="amber" dot={false} icon={KeyRound}>
                            Temp Pass
                          </ToneBadge>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-2.5">
                      <ToneBadge
                        tone={
                          agent.availabilityStatus === 'ONLINE'
                            ? 'emerald'
                            : 'slate'
                        }
                      >
                        {agent.availabilityStatus || 'OFFLINE'}
                      </ToneBadge>
                    </td>

                    <td className="px-4 py-2.5 text-xs font-medium text-slate-600 tnum">
                      {getRelativeTime(agent.lastLoginAt)}
                    </td>

                    <td className="px-4 py-2.5 text-xs text-slate-500 tnum">
                      {formatDate(agent.createdAt)}
                    </td>

                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleForceLogout(agent)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-[#125FE2] disabled:opacity-50 inline-flex items-center gap-1 transition-colors"
                          title="Sign out this agent's active sessions"
                        >
                          <LogOut size={12} />
                          <span>Sign Out</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggle(agent)}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-medium disabled:opacity-50 inline-flex items-center gap-1 transition-colors ${
                            agent.isActive
                              ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {agent.isActive ? (
                            <>
                              <UserX size={12} />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <UserCheck size={12} />
                              <span>Reactivate</span>
                            </>
                          )}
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