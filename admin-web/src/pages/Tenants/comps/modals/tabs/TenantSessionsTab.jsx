// admin-web/src/pages/Tenants/comps/modals/tabs/TenantSessionsTab.jsx (do not remove this comment)
import React, { useState, useEffect, useCallback } from 'react';
import {
  Monitor,
  Smartphone,
  RefreshCw,
  LogOut,
  ShieldCheck,
  Globe,
} from 'lucide-react';
import { listTenantSessions } from '../../../../../api/tenants';
import { ToneBadge } from '../../TenantBadges';
import { getRelativeTime, formatDateTime } from '../../../tenant.constants';

const TenantSessionsTab = ({ tenant, onForceLogout }) => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [revokingKey, setRevokingKey] = useState(null);

  const loadSessions = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    const res = await listTenantSessions(tenant.id);
    if (res.success && res.data) {
      const list = Array.isArray(res.data)
        ? res.data
        : res.data.sessions || res.data.items || [];
      setSessions(list);
    } else {
      setSessions([]);
    }
    setLoading(false);
  }, [tenant?.id]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleRevokeAll = async () => {
    if (!tenant?.id) return;
    setRevokingKey('ALL');
    const res = await onForceLogout?.(tenant.id, {
      reason: 'Administrator revoked all organization sessions',
    });
    setRevokingKey(null);
    if (res?.success) {
      await loadSessions();
    }
  };

  const handleRevokeSession = async (session) => {
    if (!tenant?.id) return;
    const key = session.id || session.agentId || 'OWNER';
    setRevokingKey(key);
    const payload = session.agentId
      ? {
          agentId: session.agentId,
          reason: 'Administrator revoked agent session',
        }
      : { reason: 'Administrator revoked owner session' };

    const res = await onForceLogout?.(tenant.id, payload);
    setRevokingKey(null);
    if (res?.success) {
      await loadSessions();
    }
  };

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
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          {sessions.length > 0 && (
            <button
              type="button"
              disabled={revokingKey === 'ALL'}
              onClick={handleRevokeAll}
              className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <LogOut size={13} />
              <span>
                {revokingKey === 'ALL'
                  ? 'Signing Out...'
                  : 'Sign Out All Sessions'}
              </span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 rounded-2xl bg-white animate-pulse border border-slate-200/70"
            />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="py-12 text-center bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <ShieldCheck size={20} />
          </div>
          <p className="text-sm font-bold text-slate-800">No Active Sessions</p>
          <p className="text-xs text-slate-400 mt-1">
            Neither the owner nor any team agent currently has an active login
            session.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {sessions.map((session, idx) => {
            const isMobile = /mobile|android|iphone|ipad/i.test(
              session.platform || session.userAgent || ''
            );
            const DeviceIcon = isMobile ? Smartphone : Monitor;
            const isOwner =
              session.kind === 'TENANT' ||
              session.userType === 'TENANT' ||
              !session.agentId;
            const sessionKey = session.id || session.agentId || idx;

            return (
              <div
                key={sessionKey}
                className="p-3.5 rounded-2xl bg-white border border-slate-200/85 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0 mt-0.5">
                    <DeviceIcon size={17} />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {session.userName ||
                          session.agentName ||
                          session.email ||
                          (isOwner ? 'Organization Owner' : 'Team Agent')}
                      </span>
                      <ToneBadge tone={isOwner ? 'blue' : 'slate'}>
                        {isOwner ? 'Owner' : 'Agent'}
                      </ToneBadge>
                      {session.platform && (
                        <span className="text-xs font-medium text-slate-400">
                          {session.platform}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap text-xs text-slate-500 tnum">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200/70 font-mono text-[11px]">
                        <Globe size={11} className="text-slate-400" />
                        {session.ipAddress || session.ip || 'IP unavailable'}
                      </span>
                      <span>
                        Last active:{' '}
                        <strong className="font-medium text-slate-700">
                          {getRelativeTime(
                            session.lastUsedAt || session.createdAt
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
                  disabled={revokingKey === sessionKey}
                  onClick={() => handleRevokeSession(session)}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 self-end sm:self-center shrink-0 transition-colors disabled:opacity-50"
                >
                  <LogOut size={13} />
                  <span>
                    {revokingKey === sessionKey ? 'Revoking...' : 'Sign Out'}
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
