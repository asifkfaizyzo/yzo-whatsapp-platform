// tenant-web/src/components/SubscriptionStatusModal.jsx (do not remove this comment)
import { createPortal } from "react-dom";
import {
  ShieldAlert,
  CalendarDays,
  Mail,
  ArrowRight,
  LogOut,
  X,
} from "lucide-react";

export default function SubscriptionStatusModal({
  open,
  status = "expired",
  planPeriodEnd = null,
  dataDeletionDate = null,
  onViewPlans,
  onLogout,
  onClose,
}) {
  if (!open) return null;

  const isBlocked = status === "blocked";
  const title = isBlocked ? "Account Restricted" : "Subscription Expired";
  const subtitle = isBlocked
    ? "Access is paused. Contact support to restore access."
    : "Select a plan to restore access to your workspace.";

  const content = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-2xl">
        <div
          className="relative p-6 text-white"
          style={{ background: "linear-gradient(90deg, #125fe2, #3b82f6)" }}
        >
          {onClose && !isBlocked && (
            <button
              onClick={onClose}
              aria-label="Close"
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white transition hover:bg-white/30"
            >
              <X size={14} />
            </button>
          )}
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20">
              <ShieldAlert size={22} />
            </div>
            <div>
              <h3 className="text-lg font-bold leading-tight">{title}</h3>
              <p className="mt-0.5 text-[0.78rem] text-blue-100">{subtitle}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6">
          {planPeriodEnd && (
            <div className="flex items-center gap-2 text-[0.8rem] text-slate-600">
              <CalendarDays size={15} className="shrink-0 text-slate-400" />
              <span>
                Expired on{" "}
                <strong className="text-slate-800">
                  {new Date(planPeriodEnd).toLocaleDateString()}
                </strong>
              </span>
            </div>
          )}

          {dataDeletionDate && !isBlocked && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[0.78rem] font-medium text-amber-800">
              Complete resubscription before{" "}
              <strong>{new Date(dataDeletionDate).toLocaleDateString()}</strong>{" "}
              to avoid data removal.
            </div>
          )}

          {isBlocked && (
            <div className="rounded-xl border border-red-100 bg-red-50 px-3 py-2.5 text-[0.78rem] font-medium text-red-700">
              Your account is temporarily restricted. Select a plan or contact
              support to continue.
            </div>
          )}

          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#125fe2]/10 text-[#125fe2]">
              <Mail size={16} />
            </div>
            <div className="min-w-0">
              <p className="text-[0.72rem] font-semibold uppercase tracking-wide text-slate-400">
                Need help
              </p>
              <a
                href="mailto:info@sudoreply.com"
                className="truncate text-[0.82rem] font-bold text-[#125fe2] hover:underline"
              >
                info@sudoreply.com
              </a>
            </div>
          </div>
        </div>

        <div className="flex gap-2.5 border-t border-slate-100 bg-slate-50 p-4">
          {isBlocked ? (
            <>
              <a
                href="mailto:info@sudoreply.com"
                className="flex h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#125fe2] text-[0.82rem] font-bold text-white transition hover:bg-[#0f4fcc]"
              >
                <Mail size={15} />
                Contact Support
              </a>
              {onLogout && (
                <button
                  onClick={onLogout}
                  className="flex h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[0.82rem] font-bold text-slate-600 transition hover:bg-slate-100"
                >
                  <LogOut size={15} />
                  Logout
                </button>
              )}
            </>
          ) : (
            <>
              {onViewPlans && (
                <button
                  onClick={onViewPlans}
                  className="flex h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#125fe2] text-[0.82rem] font-bold text-white transition hover:bg-[#0f4fcc]"
                >
                  View Plans
                  <ArrowRight size={15} />
                </button>
              )}
              {onLogout && (
                <button
                  onClick={onLogout}
                  className="flex h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[0.82rem] font-bold text-slate-600 transition hover:bg-slate-100"
                >
                  <LogOut size={15} />
                  Logout
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(content, document.body);
}

export function SubscriptionStatusBanner({
  status = "expired",
  planPeriodEnd = null,
  onViewPlans,
}) {
  const isBlocked = status === "blocked";

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#125fe2]/20 bg-[#125fe2]/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#125fe2] text-white">
          <ShieldAlert size={16} />
        </div>
        <div>
          <p className="text-[0.82rem] font-bold text-slate-800">
            {isBlocked ? "Account restricted" : "Subscription expired"}
            {planPeriodEnd && (
              <span className="ml-1.5 font-medium text-slate-500">
                on {new Date(planPeriodEnd).toLocaleDateString()}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-[0.75rem] text-slate-500">
            {isBlocked
              ? "Contact support to restore access."
              : "Select a plan to restore access."}{" "}
            <a
              href="mailto:info@sudoreply.com"
              className="font-bold text-[#125fe2] hover:underline"
            >
              info@sudoreply.com
            </a>
          </p>
        </div>
      </div>
      {onViewPlans && !isBlocked && (
        <button
          onClick={onViewPlans}
          className="inline-flex h-[38px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#125fe2] px-4 text-[0.78rem] font-bold text-white transition hover:bg-[#0f4fcc]"
        >
          View Plans
          <ArrowRight size={14} />
        </button>
      )}
      {isBlocked && (
        <a
          href="mailto:info@sudoreply.com"
          className="inline-flex h-[38px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#125fe2] px-4 text-[0.78rem] font-bold text-white transition hover:bg-[#0f4fcc]"
        >
          <Mail size={14} />
          Contact Support
        </a>
      )}
    </div>
  );
}