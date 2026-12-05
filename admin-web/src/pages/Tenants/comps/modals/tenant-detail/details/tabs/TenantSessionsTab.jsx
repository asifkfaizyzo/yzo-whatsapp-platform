// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantSessionsTab.jsx (do not remove this comment)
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
import {
  formatDateTime,
  getRelativeTime,
} from "../../../../../tenant.constants";
import { useTabFeedback, TabFeedbackBanner } from "../../TenantDetailModal";

const TenantSessionsTab = ({
  tenant,
  detail,
  tenantId,
  onForceLogout,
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

  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);

  const tenantData = detail || tenant;
  const resolvedTenantId = tenantId || tenantData?.id;

  // Response shape: { tenantId, total, sessions: [{ sessionId, kind, personId,
  // agentId, name, email, platform, userAgent, ipAddress, lastUsedAt,
  // createdAt, expiresAt }] }
  const loadSessions = useCallback(async () => {
    if (!resolvedTenantId) return;
    setLoading(true);
    const res = await listTenantSessions(resolvedTenantId);
    if (res.success && res.data) {
      const list = Array.isArray(res.data) ? res.data : res.data.sessions || [];
      setSessions(list);
    } else {
      setSessions([]);
      push("error", res.message || "Failed to load active sessions.");
    }
    setLoading(false);
  }, [resolvedTenantId, push]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const doForceLogout = async (payload) => {
    if (typeof onForceLogout === "function") {
      return onForceLogout(resolvedTenantId, payload);
    }
    return forceLogoutTenant(resolvedTenantId, payload);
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
      <TabFeedbackBanner feedback={feedback} onDismiss={clearFeedback} />

      {/* Top Header & Info Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
              <FontAwesomeIcon icon={faDesktop} className="text-xs" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-xs font-semibold text-slate-800">
                  Active Authentication Sessions
                </h4>
                {!loading && (
                  <>
                    <span className="px-2 py-0.5 rounded-lg bg-[#F8FAFC] border border-slate-200/80 text-[11px] font-semibold text-slate-700 tnum">
                      {sessionCount} active
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#125FE2]/[0.08] border border-[#125FE2]/20 text-[11px] font-semibold text-[#125FE2] tnum">
                      {ownerCount} owner{ownerCount === 1 ? "" : "s"}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Live refresh-token sessions for the organization owner and team
                agents.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadSessions}
            disabled={loading}
            className="btn-secondary h-8 px-3 text-xs rounded-xl inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            <FontAwesomeIcon
              icon={faSyncAlt}
              className={`text-[11px] ${
                loading ? "animate-spin text-[#125FE2]" : ""
              }`}
            />
            <span>Refresh</span>
          </button>
        </div>

        <div className="p-3 rounded-xl bg-[#125FE2]/[0.06] border border-[#125FE2]/20 text-xs text-slate-700 flex items-start gap-2.5">
          <FontAwesomeIcon
            icon={faInfoCircle}
            className="text-xs text-[#125FE2] mt-0.5 shrink-0"
          />
          <span className="leading-relaxed">
            Force sign-out ends every session for that one person. Blocking the
            account (Overview &rarr; Account Governance) is the only action that
            ends every session at once.
          </span>
        </div>
      </div>

      {/* Sessions List / States */}
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[78px] rounded-2xl bg-white animate-pulse border border-slate-200/80"
            />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="py-12 px-4 text-center bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <FontAwesomeIcon icon={faShieldAlt} className="text-sm" />
          </div>
          <p className="text-sm font-bold text-slate-900 tracking-tight">
            No Active Sessions
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Neither the owner nor any team agent currently has an active login
            session.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {sessions.map((session, idx) => {
            const isMobile = /mobile|android|iphone|ipad/i.test(
              `${session.platform || ""} ${session.userAgent || ""}`,
            );
            const isOwner = session.kind === "OWNER" || !session.agentId;
            const sessionKey =
              session.sessionId ||
              session.personId ||
              `${session.kind}-${session.agentId || "OWNER"}-${idx}`;
            const isSigningOut = busyKey === sessionKey;

            return (
              <div
                key={sessionKey}
                className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:border-slate-300/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
                    <FontAwesomeIcon
                      icon={isMobile ? faMobileAlt : faDesktop}
                      className="text-sm"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-[13px] font-bold text-slate-900">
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
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#F8FAFC] border border-slate-200/80 font-mono text-[11px] text-slate-600">
                        <FontAwesomeIcon
                          icon={faGlobe}
                          className="text-[10px] text-slate-400"
                        />
                        {session.ipAddress || "IP unavailable"}
                      </span>
                      <span>
                        Last active:{" "}
                        <strong className="font-semibold text-slate-800">
                          {getRelativeTime(
                            session.lastUsedAt || session.createdAt,
                          )}
                        </strong>
                      </span>
                      {session.expiresAt && (
                        <>
                          <span className="text-slate-300">•</span>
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
                  disabled={isSigningOut}
                  onClick={() => handleSignOutPerson(session)}
                  title="Ends every active session for this person"
                  className="h-8 px-3.5 rounded-xl border border-rose-200/80 bg-rose-50/60 hover:bg-rose-100/60 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 self-end sm:self-center shrink-0 transition-colors disabled:opacity-50"
                >
                  <FontAwesomeIcon
                    icon={isSigningOut ? faSyncAlt : faSignOutAlt}
                    className={`text-[11px] ${
                      isSigningOut ? "animate-spin" : ""
                    }`}
                  />
                  <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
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