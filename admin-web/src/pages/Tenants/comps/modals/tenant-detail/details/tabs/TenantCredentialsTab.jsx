// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantCredentialsTab.jsx (do not remove this comment)
import React, { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faKey,
  faEye,
  faCopy,
  faCheck,
  faSyncAlt,
  faShieldAlt,
  faCheckCircle,
  faClock,
  faWandMagicSparkles,
  faKeyboard,
  faEnvelope,
  faExclamationTriangle,
  faLock,
  faInfoCircle,
} from "@fortawesome/free-solid-svg-icons";
import { ToneBadge } from '../../../../TenantBadges';
import { formatDateTime } from '../../../../../tenant.constants';
import { useTabFeedback, TabFeedbackBanner } from '../../TenantDetailModal';
import {
  revealTempPassword,
  regenerateTempPassword,
  getTenantById,
} from '../../../../../../../api/tenants';

const CARD_SHELL =
  "p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]";
const TILE_SHELL =
  "flex flex-col gap-1 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70";
const LABEL_SHELL =
  "text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5";

const TenantCredentialsTab = ({
  tenant,
  onRevealTempPassword,
  onRegenerateTempPassword,
  onTenantUpdated,
  notify,
}) => {
  const credentials = tenant?.credentials || {};
  const { push, banner, dismiss } = useTabFeedback(notify);

  // Reveal State
  const [revealedPassword, setRevealedPassword] = useState(null);
  const [revealing, setRevealing] = useState(false);
  const [copied, setCopied] = useState(false);

  // Regenerate Form State
  const [passwordMode, setPasswordMode] = useState("GENERATE");
  const [customPassword, setCustomPassword] = useState("");
  const [sendEmail, setSendEmail] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [formError, setFormError] = useState("");

  const handleReveal = async () => {
    if (!tenant?.id) return;
    setRevealing(true);
    setFormError("");

    try {
      let res;
      if (typeof onRevealTempPassword === "function") {
        res = await onRevealTempPassword(tenant.id);
      } else {
        res = await revealTempPassword(tenant.id);
      }

      if (res?.success && res.data) {
        const pwd =
          res.data.tempPassword ||
          res.data.password ||
          (typeof res.data === "string" ? res.data : null);
        setRevealedPassword(pwd);
        push("success", "Temporary password revealed.");
      } else {
        const msg =
          res?.message ||
          res?.error ||
          "Failed to reveal temporary password. It may have expired or already been read.";
        setFormError(msg);
        push("error", msg);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to reveal temporary password.";
      setFormError(msg);
      push("error", msg);
    } finally {
      setRevealing(false);
    }
  };

  const handleCopy = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      push("success", "Password copied to clipboard.");
    } catch {
      push("error", "Failed to copy to clipboard.");
    }
  };

  const handleRegenerate = async (e) => {
    e.preventDefault();
    setFormError("");

    if (passwordMode === "TYPE" && customPassword.trim().length < 8) {
      setFormError("Custom password must be at least 8 characters.");
      return;
    }

    const payload = {
      passwordMode,
      sendEmail,
      ...(passwordMode === "TYPE" ? { password: customPassword.trim() } : {}),
    };

    setRegenerating(true);
    try {
      let res;
      if (typeof onRegenerateTempPassword === "function") {
        res = await onRegenerateTempPassword(tenant.id, payload);
      } else {
        res = await regenerateTempPassword(tenant.id, payload);
      }

      if (res?.success) {
        const newPwd =
          res.data?.credentials?.tempPassword ||
          res.data?.tempPassword ||
          res.data?.password ||
          (passwordMode === "TYPE" ? customPassword.trim() : null);

        if (newPwd) {
          setRevealedPassword(newPwd);
        }
        setCustomPassword("");

        const emailQueued =
          res.data?.email?.queued || res.data?.email?.requested;
        const successMsg = emailQueued
          ? "New temporary password issued and sent to owner via email."
          : "New temporary password issued successfully.";
        push("success", successMsg);

        // Refresh parent tenant state if available
        if (typeof onTenantUpdated === "function") {
          try {
            const fresh = await getTenantById(tenant.id);
            if (fresh?.success && fresh.data) {
              onTenantUpdated(fresh.data);
            }
          } catch {
            // non-fatal
          }
        }
      } else {
        const msg =
          res?.message ||
          res?.error ||
          "Failed to regenerate temporary password.";
        setFormError(msg);
        push("error", msg);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to regenerate temporary password.";
      setFormError(msg);
      push("error", msg);
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      <TabFeedbackBanner banner={banner} onDismiss={dismiss} />

      {/* Current Credential Status Card */}
      <div className={`${CARD_SHELL} space-y-3.5`}>
        <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
              <FontAwesomeIcon icon={faKey} className="text-sm" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Owner Password &amp; Temporary Credentials
              </h4>
              <p className="text-xs text-slate-500">
                Manage initial login credentials and owner temporary password
                resets.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {credentials.mustChangePassword ? (
              <ToneBadge tone="amber" icon={faExclamationTriangle} dot={false}>
                Must Change Password
              </ToneBadge>
            ) : (
              <ToneBadge tone="emerald" icon={faCheckCircle} dot={false}>
                Permanent Password Set
              </ToneBadge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>
              <FontAwesomeIcon icon={faLock} className="text-[10px]" />
              Temp Password State
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  credentials.tempPasswordActive
                    ? "bg-emerald-500 animate-pulse"
                    : credentials.tempPasswordExpired
                      ? "bg-amber-500"
                      : "bg-slate-300"
                }`}
              />
              <span className="text-sm font-semibold text-slate-800">
                {credentials.tempPasswordActive
                  ? "Active"
                  : credentials.tempPasswordExpired
                    ? "Expired"
                    : "None"}
              </span>
            </div>
          </div>

          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>
              <FontAwesomeIcon icon={faClock} className="text-[10px]" />
              Temp Password Expires
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 tnum truncate">
              {formatDateTime(credentials.tempPasswordExpiresAt)}
            </span>
          </div>

          <div className={TILE_SHELL}>
            <span className={LABEL_SHELL}>
              <FontAwesomeIcon icon={faShieldAlt} className="text-[10px]" />
              Last Password Change
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 tnum truncate">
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
                    Temporary Password (One-Time Reveal)
                  </span>
                  <code className="text-sm font-mono font-bold text-slate-900 select-all break-all tracking-wider">
                    {revealedPassword}
                  </code>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Make sure to copy or securely share this password with the
                    owner.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(revealedPassword)}
                  className="btn-secondary h-9 px-3 text-xs gap-1.5 rounded-xl shrink-0"
                >
                  <FontAwesomeIcon
                    icon={copied ? faCheck : faCopy}
                    className={copied ? "text-emerald-600" : "text-slate-600"}
                  />
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-amber-900">
                  <FontAwesomeIcon
                    icon={faClock}
                    className="text-amber-600 shrink-0"
                  />
                  <span>An active temporary password is ready to reveal.</span>
                </div>
                <button
                  type="button"
                  disabled={revealing}
                  onClick={handleReveal}
                  className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <FontAwesomeIcon
                    icon={revealing ? faSyncAlt : faEye}
                    className={revealing ? "animate-spin" : ""}
                  />
                  <span>{revealing ? "Revealing..." : "Reveal Password"}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Regenerate Temporary Password Form */}
      <form onSubmit={handleRegenerate} className={`${CARD_SHELL} space-y-4`}>
        <div className="flex items-start justify-between flex-wrap gap-2 pb-2 border-b border-slate-100">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Regenerate Temporary Password
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Issuing a new temporary password revokes all active owner sessions
              and requires a password change upon next login.
            </p>
          </div>
          <ToneBadge tone="blue" icon={faInfoCircle} dot={false}>
            Revokes Active Sessions
          </ToneBadge>
        </div>

        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <FontAwesomeIcon icon={faShieldAlt} className="shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setPasswordMode("GENERATE")}
            className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
              passwordMode === "GENERATE"
                ? "bg-[#125FE2]/[0.05] border-[#125FE2] ring-2 ring-[#125FE2]/15"
                : "bg-[#F8FAFC] border-slate-200/80 text-slate-700 hover:bg-slate-100/70"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                passwordMode === "GENERATE"
                  ? "bg-[#125FE2] text-white"
                  : "bg-white text-slate-500 border border-slate-200"
              }`}
            >
              <FontAwesomeIcon icon={faWandMagicSparkles} className="text-xs" />
            </div>
            <div>
              <div
                className={`text-xs font-bold ${
                  passwordMode === "GENERATE"
                    ? "text-[#125FE2]"
                    : "text-slate-800"
                }`}
              >
                Auto-Generate Password
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                System creates a cryptographically strong temporary password.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPasswordMode("TYPE")}
            className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
              passwordMode === "TYPE"
                ? "bg-[#125FE2]/[0.05] border-[#125FE2] ring-2 ring-[#125FE2]/15"
                : "bg-[#F8FAFC] border-slate-200/80 text-slate-700 hover:bg-slate-100/70"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                passwordMode === "TYPE"
                  ? "bg-[#125FE2] text-white"
                  : "bg-white text-slate-500 border border-slate-200"
              }`}
            >
              <FontAwesomeIcon icon={faKeyboard} className="text-xs" />
            </div>
            <div>
              <div
                className={`text-xs font-bold ${
                  passwordMode === "TYPE" ? "text-[#125FE2]" : "text-slate-800"
                }`}
              >
                Specify Custom Password
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Manually type an explicit temporary password for the owner.
              </div>
            </div>
          </button>
        </div>

        {passwordMode === "TYPE" && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Custom Temporary Password <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={customPassword}
              onChange={(e) => setCustomPassword(e.target.value)}
              placeholder="Enter at least 8 characters..."
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-white text-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all"
              required
              minLength={8}
            />
          </div>
        )}

        <div className="flex items-center justify-between flex-wrap gap-3 pt-2 border-t border-slate-100">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sendEmail}
              onChange={(e) => setSendEmail(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#125FE2] focus:ring-[#125FE2]"
            />
            <span className="flex items-center gap-1.5">
              <FontAwesomeIcon
                icon={faEnvelope}
                className="text-slate-400 text-xs"
              />
              Send new temporary password to owner via email
            </span>
          </label>

          <button
            type="submit"
            disabled={regenerating}
            className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors shadow-sm disabled:opacity-50"
          >
            <FontAwesomeIcon
              icon={faSyncAlt}
              className={`text-xs ${regenerating ? "animate-spin" : ""}`}
            />
            <span>
              {regenerating ? "Regenerating..." : "Issue Temporary Password"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default TenantCredentialsTab;
