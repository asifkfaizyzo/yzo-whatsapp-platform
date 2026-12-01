// admin-web/src/pages/Tenants/comps/modals/tabs/TenantCredentialsTab.jsx (do not remove this comment)
import React, { useState } from 'react';
import {
  KeyRound,
  Eye,
  Copy,
  Check,
  RefreshCw,
  ShieldAlert,
  CheckCircle2,
  Clock,
  Sparkles,
  Keyboard,
} from 'lucide-react';
import { ToneBadge } from '../../TenantBadges';
import { formatDateTime } from '../../../tenant.constants';

const TenantCredentialsTab = ({
  tenant,
  onRevealTempPassword,
  onRegenerateTempPassword,
}) => {
  const credentials = tenant?.credentials || {};

  // Reveal State
  const [revealedPassword, setRevealedPassword] = useState(null);
  const [revealing, setRevealing] = useState(false);
  const [copied, setCopied] = useState(false);

  // Regenerate Form State
  const [passwordMode, setPasswordMode] = useState('GENERATE');
  const [customPassword, setCustomPassword] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [formError, setFormError] = useState('');

  const handleReveal = async () => {
    if (!tenant?.id) return;
    setRevealing(true);
    const res = await onRevealTempPassword?.(tenant.id);
    setRevealing(false);

    if (res?.success && res.data) {
      const pwd =
        res.data.tempPassword ||
        res.data.password ||
        (typeof res.data === 'string' ? res.data : null);
      setRevealedPassword(pwd);
    }
  };

  const handleCopy = async (text) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRegenerate = async (e) => {
    e.preventDefault();
    setFormError('');

    if (passwordMode === 'TYPE' && customPassword.trim().length < 8) {
      setFormError('Custom password must be at least 8 characters.');
      return;
    }

    const payload = {
      passwordMode,
      sendEmail,
      ...(passwordMode === 'TYPE' ? { password: customPassword.trim() } : {}),
    };

    setRegenerating(true);
    const res = await onRegenerateTempPassword?.(tenant.id, payload);
    setRegenerating(false);

    if (res?.success) {
      const newPwd =
        res.data?.tempPassword ||
        res.data?.password ||
        (passwordMode === 'TYPE' ? customPassword.trim() : null);
      if (newPwd) {
        setRevealedPassword(newPwd);
      }
      setCustomPassword('');
    } else if (res?.message) {
      setFormError(res.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Current Credential Status */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)] space-y-3.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
              <KeyRound size={17} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Owner Password & Temporary Credentials
              </h4>
              <p className="text-xs text-slate-500">
                Manage initial login credentials and temporary password resets.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {credentials.mustChangePassword ? (
              <ToneBadge tone="amber">Must Change Password</ToneBadge>
            ) : (
              <ToneBadge tone="emerald" icon={CheckCircle2} dot={false}>
                Permanent Password Set
              </ToneBadge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 block">
              Temp Password State
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 block">
              {credentials.tempPasswordActive
                ? 'Active'
                : credentials.tempPasswordExpired
                ? 'Expired'
                : 'None'}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 block">
              Temp Password Expires
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 block tnum">
              {formatDateTime(credentials.tempPasswordExpiresAt)}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 block">
              Last Password Change
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 block tnum">
              {formatDateTime(credentials.passwordChangedAt)}
            </span>
          </div>
        </div>

        {/* One-Time Reveal Section */}
        {(credentials.revealAvailable ||
          credentials.tempPasswordActive ||
          revealedPassword) && (
          <div className="pt-1">
            {revealedPassword ? (
              <div className="p-3.5 rounded-xl bg-[#125FE2]/[0.05] border border-[#125FE2]/25 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#125FE2] block">
                    Temporary Password
                  </span>
                  <code className="text-sm font-mono font-bold text-slate-900 select-all break-all">
                    {revealedPassword}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(revealedPassword)}
                  className="btn-secondary h-9 px-3 text-xs gap-1.5 rounded-xl shrink-0"
                >
                  {copied ? (
                    <Check size={14} className="text-emerald-600" />
                  ) : (
                    <Copy size={14} />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50/80 border border-amber-200/80">
                <div className="flex items-center gap-2 text-xs font-medium text-amber-800">
                  <Clock size={15} className="text-amber-600 shrink-0" />
                  <span>
                    An active temporary password is available to reveal.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={revealing}
                  onClick={handleReveal}
                  className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-800 hover:bg-amber-100/50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Eye size={13} />
                  <span>{revealing ? 'Revealing...' : 'Reveal Password'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Regenerate Temporary Password Form */}
      <form
        onSubmit={handleRegenerate}
        className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)] space-y-4"
      >
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            Regenerate Temporary Password
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Issuing a new temporary password forces the owner to change their
            password on next login.
          </p>
        </div>

        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <ShieldAlert size={15} className="shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setPasswordMode('GENERATE')}
            className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
              passwordMode === 'GENERATE'
                ? 'bg-[#125FE2]/[0.05] border-[#125FE2] ring-2 ring-[#125FE2]/15'
                : 'bg-[#F8FAFC] border-slate-200/80 text-slate-700 hover:bg-slate-100/70'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                passwordMode === 'GENERATE'
                  ? 'bg-[#125FE2] text-white'
                  : 'bg-white text-slate-500 border border-slate-200'
              }`}
            >
              <Sparkles size={14} />
            </div>
            <div>
              <div
                className={`text-xs font-bold ${
                  passwordMode === 'GENERATE'
                    ? 'text-[#125FE2]'
                    : 'text-slate-800'
                }`}
              >
                Auto-Generate Password
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                System creates a strong random temporary password.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPasswordMode('TYPE')}
            className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
              passwordMode === 'TYPE'
                ? 'bg-[#125FE2]/[0.05] border-[#125FE2] ring-2 ring-[#125FE2]/15'
                : 'bg-[#F8FAFC] border-slate-200/80 text-slate-700 hover:bg-slate-100/70'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                passwordMode === 'TYPE'
                  ? 'bg-[#125FE2] text-white'
                  : 'bg-white text-slate-500 border border-slate-200'
              }`}
            >
              <Keyboard size={14} />
            </div>
            <div>
              <div
                className={`text-xs font-bold ${
                  passwordMode === 'TYPE' ? 'text-[#125FE2]' : 'text-slate-800'
                }`}
              >
                Specify Custom Password
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Manually type a temporary password for the owner.
              </div>
            </div>
          </button>
        </div>

        {passwordMode === 'TYPE' && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Custom Temporary Password
            </label>
            <input
              type="text"
              value={customPassword}
              onChange={(e) => setCustomPassword(e.target.value)}
              placeholder="Enter at least 8 characters..."
              className="sr-input font-mono"
              required
            />
          </div>
        )}

        <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#125FE2] focus:ring-[#125FE2]"
            />
            <span>Send new temporary password to owner via email</span>
          </label>

          <button
            type="submit"
            disabled={regenerating}
            className="btn-primary h-9 px-4 text-xs gap-1.5 rounded-xl disabled:opacity-50"
          >
            <RefreshCw size={13} className={regenerating ? 'animate-spin' : ''} />
            <span>
              {regenerating ? 'Regenerating...' : 'Issue Temporary Password'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default TenantCredentialsTab;
