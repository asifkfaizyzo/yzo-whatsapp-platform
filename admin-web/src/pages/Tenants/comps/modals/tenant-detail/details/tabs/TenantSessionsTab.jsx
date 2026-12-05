// admin-web/src/pages/Tenants/comps/modals/tabs/TenantSessionsTab.jsx (do not remove this comment)
import React, { useState, useEffect, useCallback } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faDesktop,
  faGlobe,
  faInfoCircle,
  faMobileAlt,
  faShieldAlt,
  faSignOutAlt,
  faSyncAlt,
} from "@fortawesome/free-solid-svg-icons";
import {
  forceLogoutTenant,
  listTenantSessions,
} from "../../../../../../../api/tenants";
import { ToneBadge } from "../../../../TenantBadges";
import { formatDateTime, getRelativeTime } from "../../../../../tenant.constants";
import { useTabFeedback } from "../../TenantDetailModal";

const TenantSessionsTab = ({ tenant, onForceLogout, notify }) => {
  const { push, banner } = useTabFeedback(notify);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);

  // Response shape: { tenantId, total, sessions: [{ sessionId, kind, personId,
  // agentId, name, email, platform, userAgent, ipAddress, lastUsedAt,
  // createdAt, expiresAt }] }
  const loadSessions = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    const res = await listTenantSessions(tenant.id);
    if (res.success && res.data) {
      const list = Array.isArray(res.data) ? res.data : res.data.sessions || [];
      setSessions(list);
    } else {
      setSessions([]);
      push("error", res.message || "Failed to load active sessions.");
    }
    setLoading(false);
  }, [tenant?.id, push]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const doForceLogout = async (payload) => {
    if (typeof onForceLogout === "function") {
      return onForceLogout(tenant.id, payload);
    }
    return forceLogoutTenant(tenant.id, payload);
  };

  // Force-logout is per person (owner or one specific agent) — the backend
  // deliberately has no "everyone" option; only blocking the account does that.
  const handleSignOutPerson = async (session) => {
    const key =
      session.sessionId ||
      session.personId ||
      `${session.kind}-${session.agentId || "OWNER"}`;
    setBusyKey(key);

    const payload =
      session.kind === "AGENT" && session.agentId
        ? {
            agentId: session.agentId,
            reason: "Administrator signed out this agent",
          }
        : { reason: "Administrator signed out the owner" };

    const res = await doForceLogout(payload);
    setBusyKey(null);

    if (res?.success) {
      push("success", res.message || "Sessions ended.");
      await loadSessions();
    } else {
      push("error", res?.message || "Failed to sign out.");
    }
  };

  const sessionCount = sessions.length;
  const ownerCount = sessions.filter(
    (s) => s.kind === "OWNER" || !s.agentId,
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            Active Authentication Sessions
          </h4>
          <p className="text-xs text-slate-500">
            Live refresh-token sessions for the organization owner and team
            agents.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadSessions}
            disabled={loading}
            className="btn-secondary h-9 px-3 text-xs gap-1.5 rounded-xl"
          >
            <FontAwesomeIcon
              icon={faSyncAlt}
              className={`text-[12px] ${loading ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {banner}

      <p className="text-[11px] text-slate-400 flex items-start gap-1.5 px-0.5">
        <FontAwesomeIcon
          icon={faInfoCircle}
          className="text-[10px] mt-0.5 shrink-0"
        />
        <span>
          Force sign-out ends every session for that one person. Blocking the
          account (Overview → Account Governance) is the only action that ends
          every session at once.
        </span>
      </p>

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[74px] rounded-2xl bg-white animate-pulse border border-slate-200/70"
            />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="py-12 text-center bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <FontAwesomeIcon icon={faShieldAlt} className="text-[19px]" />
          </div>
          <p className="text-sm font-bold text-slate-800">No Active Sessions</p>
          <p className="text-xs text-slate-400 mt-1">
            Neither the owner nor any team agent currently has an active login
            session.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-slate-500 px-0.5">
            <span className="font-bold text-slate-800 tnum">
              {sessionCount}
            </span>{" "}
            active session{sessionCount === 1 ? "" : "s"} ·{" "}
            <span className="font-bold tnum">{ownerCount}</span> owner
            {ownerCount === 1 ? "" : "s"}
          </p>

          {sessions.map((session, idx) => {
            const isMobile = /mobile|android|iphone|ipad/i.test(
              `${session.platform || ""} ${session.userAgent || ""}`,
            );
            const isOwner = session.kind === "OWNER" || !session.agentId;
            const sessionKey =
              session.sessionId ||
              session.personId ||
              `${session.kind}-${session.agentId || "OWNER"}-${idx}`;

            return (
              <div
                key={sessionKey}
                className="p-3.5 rounded-2xl bg-white border border-slate-200/85 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0 mt-0.5">
                    <FontAwesomeIcon
                      icon={isMobile ? faMobileAlt : faDesktop}
                      className="text-[15px]"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {session.name ||
                          session.email ||
                          (isOwner ? "Organization Owner" : "Team Agent")}
                      </span>
                      <ToneBadge tone={isOwner ? "blue" : "slate"}>
                        {isOwner ? "Owner" : "Agent"}
                      </ToneBadge>
                      {session.platform && (
                        <span className="text-xs font-medium text-slate-400">
                          {session.platform}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap text-xs text-slate-500 tnum">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200/70 font-mono text-[11px]">
                        <FontAwesomeIcon
                          icon={faGlobe}
                          className="text-[10px] text-slate-400"
                        />
                        {session.ipAddress || "IP unavailable"}
                      </span>
                      <span>
                        Last active:{" "}
                        <strong className="font-medium text-slate-700">
                          {getRelativeTime(
                            session.lastUsedAt || session.createdAt,
                          )}
                        </strong>
                      </span>
                      {session.expiresAt && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span>
                            Expires: {formatDateTime(session.expiresAt)}
                          </span>
                        </>
                      )}
                    </div>

                    {session.userAgent && (
                      <p className="text-[11px] text-slate-400 truncate max-w-xl">
                        {session.userAgent}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyKey === sessionKey}
                  onClick={() => handleSignOutPerson(session)}
                  title="Ends every active session for this person"
                  className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 self-end sm:self-center shrink-0 transition-colors disabled:opacity-50"
                >
                  <FontAwesomeIcon
                    icon={faSignOutAlt}
                    className="text-[12px]"
                  />
                  <span>
                    {busyKey === sessionKey ? "Signing out..." : "Sign Out"}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TenantSessionsTab;
