// admin-web/src/pages/Tenants/comps/modals/tabs/useTabFeedback.jsx (do not remove this comment)
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheckCircle,
  faExclamationCircle,
  faTimes,
} from "@fortawesome/free-solid-svg-icons";

const AUTO_DISMISS_MS = 5000;

/**
 * Inline feedback banner used inside tenant detail tabs.
 * If the parent modal provides a `notify(type, message)` callback the message
 * is routed there (toast system); otherwise a self-dismissing local banner
 * is rendered inside the tab itself.
 */
export const TabFeedbackBanner = ({ notice, onDismiss }) => {
  if (!notice) return null;
  const isError = notice.type === "error";

  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)] ${
        isError
          ? "bg-rose-50/90 border-rose-200 text-rose-700"
          : "bg-emerald-50/90 border-emerald-200 text-emerald-700"
      }`}
    >
      <FontAwesomeIcon
        icon={isError ? faExclamationCircle : faCheckCircle}
        className={`mt-0.5 text-[13px] shrink-0 ${
          isError ? "text-rose-500" : "text-emerald-500"
        }`}
      />
      <p className="font-medium leading-relaxed break-words min-w-0 flex-1">
        {notice.message}
      </p>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 opacity-60 hover:opacity-100 transition-opacity"
        aria-label="Dismiss notice"
      >
        <FontAwesomeIcon icon={faTimes} className="text-[11px]" />
      </button>
    </div>
  );
};

export const useTabFeedback = (notify) => {
  const [notice, setNotice] = useState(null);
  const timerRef = useRef(null);
  const notifyRef = useRef(notify);

  // Keep the latest notify callback in a ref so `push` stays referentially
  // stable even when the parent passes an inline function.
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const dismiss = useCallback(() => setNotice(null), []);

  const push = useCallback((type, message) => {
    const handler = notifyRef.current;
    if (typeof handler === "function") {
      handler(type, message);
      return;
    }
    setNotice({ type, message });
  }, []);

  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!notice) return undefined;
    timerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, AUTO_DISMISS_MS);
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [notice]);

  const banner = notice ? (
    <TabFeedbackBanner notice={notice} onDismiss={dismiss} />
  ) : null;

  return { push, banner, dismiss };
};
