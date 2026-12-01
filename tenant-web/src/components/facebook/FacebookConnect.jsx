// tenant-web/src/components/facebook/FacebookConnect.jsx (do not remove this comment)
import { useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import api from "../../api/axios";
import { WhatsAppLoader } from "../CustomLoader";
import { FaFacebookMessenger, FaInstagram } from "react-icons/fa";

// ⚠️ Replace with your actual Config ID that is currently working
const FACEBOOK_CONFIG_ID = "1468812597911286";

export default function FacebookConnect({
  targetChannel = "ALL", // "FACEBOOK" | "INSTAGRAM" | "ALL"
  onSuccess,
  onClose,
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionDetails, setConnectionDetails] = useState(null);
  const [error, setError] = useState(null);
  const [availablePages, setAvailablePages] = useState([]);
  const [showSelector, setShowSelector] = useState(false);

  const isProcessingRef = useRef(false);

  const isInstagram = targetChannel === "INSTAGRAM";
  const isFacebook = targetChannel === "FACEBOOK";

  // ── Exchange code / token → save connection ──────────────────────────
  const doExchange = async (payload) => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    try {
      console.log("[Meta Connect] Connecting channels...");
      setIsLoading(true);
      setError(null);

  const response = await api.post("/facebook/exchange-token", {
        ...payload,
        targetChannel, // 👈 "FACEBOOK" | "INSTAGRAM" | "ALL"
      });

      if (response.data.requiresSelection) {
        setAvailablePages(response.data.pages);
        setShowSelector(true);
        setIsLoading(false);
        isProcessingRef.current = false;
        return;
      }

      if (response.data.success) {
        console.log("[Meta Connect] Connected:", response.data);
        setConnectionDetails(response.data);
        setIsConnected(true);
        if (onSuccess) onSuccess(response.data);
      } else {
        setError(
          response.data.message || "Connection failed. Please try again.",
        );
      }
    } catch (err) {
      console.error("[Meta Connect] Exchange error:", err);
      setError(
        err.response?.data?.message || "Failed to connect. Please try again.",
      );
    } finally {
      setIsLoading(false);
      isProcessingRef.current = false;
    }
  };

  // ── Select a Page (multi-page case) ─────────────────────────────────
  const handleSelectPage = async (pageId) => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    try {
      setIsLoading(true);
      setShowSelector(false);
      setError(null);

      const response = await api.post("/facebook/select-page", {
        pageId,
        targetChannel, // 👈 "FACEBOOK" | "INSTAGRAM" | "ALL"
      });

      if (response.data.success) {
        console.log("[Meta Connect] Page connected:", response.data);
        setConnectionDetails(response.data);
        setIsConnected(true);
        if (onSuccess) onSuccess(response.data);
      } else {
        setError(response.data.message || "Failed to select page.");
      }
    } catch (err) {
      console.error("[Meta Connect] Select page error:", err);
      setError(err.response?.data?.message || "Failed to connect page.");
    } finally {
      setIsLoading(false);
      isProcessingRef.current = false;
    }
  };

  // ── Launch Facebook Login for Business ──────────────────────────────
  const launchFacebookLogin = useCallback(() => {
    setIsLoading(true);
    setError(null);
    isProcessingRef.current = false;

    FB.login(
      (response) => {
        console.log("[FB.login] Full Response:", response);

        if (response.authResponse?.accessToken) {
          console.log("[FB.login] ✅ Access token received directly");
          doExchange({ accessToken: response.authResponse.accessToken });
        } else if (response.authResponse?.code) {
          console.log("[FB.login] Code received, sending with current URL");
          doExchange({
            code: response.authResponse.code,
            redirectUri: window.location.href.split("#")[0],
          });
        } else if (response.status === "not_authorized") {
          setError("Please authorize the app to continue.");
          setIsLoading(false);
        } else {
          setTimeout(() => {
            if (!isProcessingRef.current) {
              setError("Login cancelled. Please try again.");
              setIsLoading(false);
            }
          }, 1000);
        }
      },
      {
        config_id: FACEBOOK_CONFIG_ID,
      },
    );
  }, []);

  // ── Success Screen ──────────────────────────────────────────────────
  if (isConnected) {
    const pageName = connectionDetails?.facebook?.pageName;
    const igUsername = connectionDetails?.instagram?.username;

    return createPortal(
      <div
        className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
        style={{ zIndex: 99999 }}
      >
        <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center shadow-2xl border border-slate-100">
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 ${
              isInstagram
                ? "bg-gradient-to-tr from-[#FD1D1D] via-[#E1306C] to-[#833AB4] text-white shadow-lg shadow-pink-500/25"
                : "bg-blue-100 text-blue-600"
            }`}
          >
            {isInstagram ? (
              <FaInstagram size={32} />
            ) : (
              <FaFacebookMessenger size={30} />
            )}
          </div>

          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            {isInstagram
              ? "Instagram Connected! 🎉"
              : isFacebook
                ? "Messenger Connected! 🎉"
                : "Channels Connected! 🎉"}
          </h2>

          <div className="text-gray-500 text-sm mb-6 leading-relaxed">
            {igUsername ? (
              <span className="block font-semibold text-slate-800 text-base">
                @{igUsername}
              </span>
            ) : isInstagram ? (
              <span className="block text-amber-600 text-xs font-semibold bg-amber-50 p-2 rounded-lg border border-amber-200 mb-2">
                ⚠️ Connected, but no Instagram account was found linked to your Facebook Page. Please link it in Meta Business Suite.
              </span>
            ) : null}

            {pageName && (
              <span className="block text-xs text-slate-500 mt-1">
                Linked Page: {pageName}
              </span>
            )}
            <p className="mt-2 text-xs text-slate-400">
              Messages will now appear in your unified SudoReply inbox.
            </p>
          </div>

          <button
            onClick={onClose}
            className={`w-full text-white py-3 px-6 rounded-xl font-bold text-sm transition-all shadow-md ${
              isInstagram
                ? "bg-gradient-to-r from-[#E1306C] to-[#833AB4] hover:opacity-95"
                : "bg-[#1877F2] hover:bg-[#166FE5]"
            }`}
          >
            Go to Dashboard →
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  // ── Page Selector (multi-page case) ─────────────────────────────────
  if (showSelector && availablePages.length > 0) {
    return createPortal(
      <div
        className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
        style={{ zIndex: 99999 }}
      >
        <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-gray-900">
              Select Facebook Page
            </h2>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-slate-400"
            >
              ✕
            </button>
          </div>
          <p className="text-gray-500 mb-6 text-sm">
            {isInstagram
              ? "Choose the Facebook Page linked to your Instagram account:"
              : "Choose which Facebook Page to connect:"}
          </p>
          <div className="space-y-3">
            {availablePages.map((page) => (
              <button
                key={page.id}
                onClick={() => handleSelectPage(page.id)}
                className="w-full text-left p-4 border border-gray-200 rounded-xl hover:border-blue-500 hover:bg-blue-50 transition-colors"
              >
                <div className="font-semibold text-gray-900">{page.name}</div>
                <div className="text-sm text-gray-500 mt-0.5">
                  {page.instagramUsername
                    ? `Instagram: @${page.instagramUsername}`
                    : "No Instagram linked"}
                </div>
              </button>
            ))}
          </div>
          {error && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
              {error}
            </div>
          )}
          <button
            onClick={() => {
              setShowSelector(false);
              setAvailablePages([]);
            }}
            className="mt-4 w-full text-gray-600 py-2 hover:text-gray-800"
          >
            Cancel
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  // ── Loading ─────────────────────────────────────────────────────────
  if (isLoading) {
    return <WhatsAppLoader visible={true} />;
  }

  // ── Main UI ─────────────────────────────────────────────────────────
  return createPortal(
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
      style={{ zIndex: 99999 }}
    >
      <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto border border-slate-100">
        {/* Header */}
        <div className="sticky top-0 bg-white z-10 flex items-center justify-between p-6 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg text-white ${
                isInstagram
                  ? "bg-gradient-to-tr from-[#FD1D1D] via-[#E1306C] to-[#833AB4]"
                  : "bg-[#0084FF]"
              }`}
            >
              {isInstagram ? <FaInstagram /> : <FaFacebookMessenger />}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Official Meta Integration
              </p>
              <h2 className="text-base font-bold text-gray-900">
                {isInstagram
                  ? "Connect Instagram Direct"
                  : isFacebook
                    ? "Connect Facebook Messenger"
                    : "Connect Facebook & Instagram"}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-slate-400 hover:text-slate-700 transition"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-5">
          {isInstagram ? (
            <div className="border border-pink-200 bg-pink-50/60 rounded-2xl p-5 space-y-2.5">
              <h3 className="font-bold text-pink-950 text-xs flex items-center gap-1.5">
                <span>📸</span>
                <span>Before connecting Instagram, make sure:</span>
              </h3>
              <ul className="text-xs text-pink-900 space-y-1.5 ml-5 list-disc leading-relaxed">
                <li>
                  Your Instagram account is <strong>Business</strong> or <strong>Creator</strong> (not Personal).
                </li>
                <li>
                  Your Instagram is linked to your Facebook Page in Meta Business Suite.
                </li>
                <li>
                  In Instagram app: <strong>Settings &gt; Messages &gt; Connected tools &gt; Allow access to messages</strong> is ON.
                </li>
              </ul>
            </div>
          ) : (
            <div className="border border-blue-200 bg-blue-50/60 rounded-2xl p-5 space-y-2.5">
              <h3 className="font-bold text-blue-950 text-xs flex items-center gap-1.5">
                <span>📘</span>
                <span>Facebook Messenger Setup:</span>
              </h3>
              <ul className="text-xs text-blue-900 space-y-1.5 ml-5 list-disc leading-relaxed">
                <li>Select the Facebook Page you manage in the Meta popup.</li>
                <li>Messages will automatically route into your SudoReply inbox.</li>
                <li>Credentials are stored securely with enterprise encryption.</li>
              </ul>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs font-semibold">
              {error}
            </div>
          )}

          <button
            onClick={launchFacebookLogin}
            className={`w-full text-white py-3.5 px-6 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2.5 shadow-md ${
              isInstagram
                ? "bg-gradient-to-r from-[#FD1D1D] via-[#E1306C] to-[#833AB4] hover:opacity-95"
                : "bg-[#1877F2] hover:bg-[#166FE5]"
            }`}
          >
            {isInstagram ? <FaInstagram size={18} /> : <FaFacebookMessenger size={18} />}
            <span>
              {isInstagram
                ? "Continue with Instagram / Meta"
                : "Continue with Facebook / Meta"}
            </span>
          </button>

          <p className="text-center text-[11px] text-gray-400">
            🔒 Secured by Meta — SudoReply never stores your personal login password.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}