// admin-web/src/pages/Tenants/comps/modals/tabs/TenantSessionsTab.jsx
import { useState, useEffect, useCallback } from 'react';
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
      ? { agentId: session.agentId, reason: 'Administrator revoked agent session' }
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
          <h4 className="text-sm font-semibold text-slate-900">
            Active Authentication Sessions
          </h4>
          <p className="text-xs text-slate-500">
            Live refresh-token sessions for the organization owner and team agents.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadSessions}
            disabled={loading}
            className="btn-secondary h-9 px-3 text-xs gap-1.5"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          {sessions.length > 0 && (
            <button
              type="button"
              disabled={revokingKey === 'ALL'}
              onClick={handleRevokeAll}
              className="h-9 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <LogOut size={13} />
              <span>{revokingKey === 'ALL' ? 'Signing Out...' : 'Sign Out All Sessions'}</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 rounded-xl bg-slate-100 animate-pulse border border-[#EEF1F6]"
            />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="py-12 text-center bg-[#F8FAFD] rounded-xl border border-[#EEF1F6]">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
            <ShieldCheck size={20} />
          </div>
          <p className="text-sm font-semibold text-slate-800">No Active Sessions</p>
          <p className="text-xs text-slate-400 mt-1">
            Neither the owner nor any team agent currently has an active login session.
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
                className="p-3.5 rounded-xl bg-white border border-[#E5E9F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#125FE2]/[0.07] text-[#125FE2] flex items-center justify-center flex-shrink-0 mt-0.5">
                    <DeviceIcon size={17} />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900">
                        {session.userName ||
                          session.agentName ||
                          session.email ||
                          (isOwner ? 'Organization Owner' : 'Team Agent')}
                      </span>
                      <ToneBadge tone={isOwner ? 'blue' : 'slate'}>
                        {isOwner ? 'Owner' : 'Agent'}
                      </ToneBadge>
                      {session.platform && (
                        <span className="text-xs text-slate-400">
                          {session.platform}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap text-xs text-slate-500 tnum">
                      <span className="inline-flex items-center gap-1">
                        <Globe size={12} className="text-slate-400" />
                        {session.ipAddress || session.ip || 'IP unavailable'}
                      </span>
                      <span>·</span>
                      <span>
                        Last active: {getRelativeTime(session.lastUsedAt || session.createdAt)}
                      </span>
                      {session.expiresAt && (
                        <>
                          <span>·</span>
                          <span>Expires: {formatDateTime(session.expiresAt)}</span>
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
                  className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-medium inline-flex items-center gap-1.5 self-end sm:self-center flex-shrink-0 transition-colors disabled:opacity-50"
                >
                  <LogOut size={13} />
                  <span>{revokingKey === sessionKey ? 'Revoking...' : 'Sign Out'}</span>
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