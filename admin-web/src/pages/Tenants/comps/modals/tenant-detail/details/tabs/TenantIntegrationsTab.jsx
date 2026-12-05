// admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantIntegrationsTab.jsx (do not remove this comment)
import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faComments,
  faShareNodes,
  faCloud,
  faCreditCard,
  faCheckCircle,
  faTimesCircle,
  faExclamationTriangle,
  faClock,
  faPlug,
  faShieldAlt,
  faPhone,
  faHashtag,
  faSyncAlt,
  faCircleInfo,
  faCheck,
  faTimes,
  faBolt,
  faBuilding,
} from "@fortawesome/free-solid-svg-icons";
import { ToneBadge } from '../../../../TenantBadges';
import { formatDateTime } from '../../../../../tenant.constants';

const CARD_SHELL =
  "p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]";
const TILE_SHELL =
  "flex flex-col gap-1 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70";
const LABEL_SHELL =
  "text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5";

const TenantIntegrationsTab = ({ tenant }) => {
  const integrations = tenant?.integrations || {};
  const whatsapp = integrations.whatsapp || null;
  const social = integrations.social || null;
  const zoho = integrations.zoho || null;
  const merchantGateway = integrations.merchantGateway || null;

  // Connection count calculations
  const isWhatsappActive = Boolean(
    whatsapp && (whatsapp.isLive || whatsapp.status === "CONNECTED"),
  );
  const isSocialActive = Boolean(
    social && (social.status === "CONNECTED" || social.pageId),
  );
  const isZohoActive = Boolean(zoho && zoho.isConnected);
  const isGatewayActive = Boolean(
    merchantGateway &&
    (merchantGateway.hasKeys || merchantGateway.accountStatus === "ACTIVE"),
  );

  const activeCount = [
    isWhatsappActive,
    isSocialActive,
    isZohoActive,
    isGatewayActive,
  ].filter(Boolean).length;

  return (
    <div className="space-y-4">
      {/* Overview Strip */}
      <div
        className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faPlug} className="text-sm" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Workspace Channel &amp; Platform Integrations
            </h4>
            <p className="text-xs text-slate-500">
              Read-only connection health, authorization states, and metadata
              configured by the tenant.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ToneBadge tone={activeCount > 0 ? "emerald" : "slate"} dot={true}>
            {activeCount} of 4 Channels Configured
          </ToneBadge>
        </div>
      </div>

      {/* 2x2 Grid of Integrations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. WhatsApp Cloud / On-Premise API */}
        <div
          className={`${CARD_SHELL} flex flex-col justify-between space-y-3.5`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <FontAwesomeIcon icon={faComments} className="text-sm" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">
                    WhatsApp Business API
                  </h5>
                  <span className="text-[11px] text-slate-400 block">
                    Cloud API / BSP Connection
                  </span>
                </div>
              </div>
              <ToneBadge
                tone={
                  isWhatsappActive
                    ? "emerald"
                    : whatsapp?.status === "PENDING"
                      ? "amber"
                      : "slate"
                }
              >
                {whatsapp?.status ||
                  (isWhatsappActive ? "CONNECTED" : "DISCONNECTED")}
              </ToneBadge>
            </div>

            {whatsapp ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faPhone} className="text-[10px]" />
                    Phone Number
                  </span>
                  <span className="font-semibold text-slate-800 font-mono mt-0.5 truncate">
                    {whatsapp.phoneNumber || "—"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faBuilding}
                      className="text-[10px]"
                    />
                    Display Name
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    {whatsapp.displayName || "—"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faBolt} className="text-[10px]" />
                    Quality Rating
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        whatsapp.qualityRating === "GREEN"
                          ? "bg-emerald-500"
                          : whatsapp.qualityRating === "YELLOW"
                            ? "bg-amber-500"
                            : whatsapp.qualityRating === "RED"
                              ? "bg-rose-500"
                              : "bg-slate-300"
                      }`}
                    />
                    <span className="font-semibold text-slate-800">
                      {whatsapp.qualityRating || "UNKNOWN"}
                    </span>
                  </div>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faClock} className="text-[10px]" />
                    Verified At
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 tnum truncate">
                    {formatDateTime(whatsapp.verifiedAt)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center text-xs text-slate-500">
                No WhatsApp Business account is currently connected to this
                workspace.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Status: {whatsapp?.isLive ? "Live on Cloud API" : "Not Live"}
            </span>
            {whatsapp?.id && (
              <span className="font-mono text-[10px]">
                ID: {whatsapp.id.slice(0, 8)}...
              </span>
            )}
          </div>
        </div>

        {/* 2. Social (Facebook & Instagram) */}
        <div
          className={`${CARD_SHELL} flex flex-col justify-between space-y-3.5`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <FontAwesomeIcon icon={faShareNodes} className="text-sm" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">
                    Facebook &amp; Instagram
                  </h5>
                  <span className="text-[11px] text-slate-400 block">
                    Meta Graph Messaging Channels
                  </span>
                </div>
              </div>
              <ToneBadge tone={isSocialActive ? "emerald" : "slate"}>
                {social?.status ||
                  (isSocialActive ? "CONNECTED" : "DISCONNECTED")}
              </ToneBadge>
            </div>

            {social ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faBuilding}
                      className="text-[10px]"
                    />
                    Facebook Page
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    {social.pageName || "—"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faHashtag} className="text-[10px]" />
                    Page ID
                  </span>
                  <span className="font-semibold text-slate-800 font-mono mt-0.5 truncate">
                    {social.pageId || "—"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faShareNodes}
                      className="text-[10px]"
                    />
                    Instagram Handle
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    {social.instagramUsername
                      ? `@${social.instagramUsername}`
                      : "Not Linked"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faClock} className="text-[10px]" />
                    Connected Since
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 tnum truncate">
                    {formatDateTime(social.connectedAt)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center text-xs text-slate-500">
                No Facebook Page or Instagram Business account is connected.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Instagram:{" "}
              {social?.isInstagramLinked ? "Linked & Active" : "Not Linked"}
            </span>
            {social?.id && (
              <span className="font-mono text-[10px]">
                ID: {social.id.slice(0, 8)}...
              </span>
            )}
          </div>
        </div>

        {/* 3. Zoho CRM & Desk */}
        <div
          className={`${CARD_SHELL} flex flex-col justify-between space-y-3.5`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <FontAwesomeIcon icon={faCloud} className="text-sm" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">
                    Zoho CRM &amp; Desk
                  </h5>
                  <span className="text-[11px] text-slate-400 block">
                    Two-Way Contacts &amp; Tickets Sync
                  </span>
                </div>
              </div>
              <ToneBadge
                tone={
                  isZohoActive
                    ? zoho?.syncHealth === "ERROR"
                      ? "rose"
                      : zoho?.syncHealth === "DEGRADED"
                        ? "amber"
                        : "emerald"
                    : "slate"
                }
              >
                {isZohoActive ? zoho?.syncHealth || "HEALTHY" : "DISCONNECTED"}
              </ToneBadge>
            </div>

            {zoho ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faBuilding}
                      className="text-[10px]"
                    />
                    Zoho Domain
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    {zoho.zohoDomain || "—"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faHashtag} className="text-[10px]" />
                    Zoho Org ID
                  </span>
                  <span className="font-semibold text-slate-800 font-mono mt-0.5 truncate">
                    {zoho.zohoOrgId || "—"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faSyncAlt} className="text-[10px]" />
                    Last Sync
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 tnum truncate">
                    {formatDateTime(zoho.lastSyncAt)}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faExclamationTriangle}
                      className="text-[10px]"
                    />
                    Error Count
                  </span>
                  <span
                    className={`font-semibold mt-0.5 tnum ${
                      (zoho.errorCount || 0) > 0
                        ? "text-rose-600 font-bold"
                        : "text-slate-800"
                    }`}
                  >
                    {zoho.errorCount ?? 0} errors
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center text-xs text-slate-500">
                Zoho CRM &amp; Desk integration is not configured.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Connection:{" "}
              {zoho?.isConnected ? "Authorized via OAuth" : "Not Connected"}
            </span>
            {zoho?.id && (
              <span className="font-mono text-[10px]">
                ID: {zoho.id.slice(0, 8)}...
              </span>
            )}
          </div>
        </div>

        {/* 4. Merchant Payment Gateway (Razorpay) */}
        <div
          className={`${CARD_SHELL} flex flex-col justify-between space-y-3.5`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <FontAwesomeIcon icon={faCreditCard} className="text-sm" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">
                    Merchant Payment Gateway
                  </h5>
                  <span className="text-[11px] text-slate-400 block">
                    Razorpay Merchant Checkout
                  </span>
                </div>
              </div>
              <ToneBadge tone={isGatewayActive ? "emerald" : "slate"}>
                {merchantGateway?.accountStatus ||
                  (isGatewayActive ? "ACTIVE" : "NOT CONFIGURED")}
              </ToneBadge>
            </div>

            {merchantGateway ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faShieldAlt}
                      className="text-[10px]"
                    />
                    Auth Type / Keys
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    {merchantGateway.authType || "DIRECT_KEYS"} •{" "}
                    {merchantGateway.hasKeys ? "Keys Present" : "No Keys"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faCheckCircle}
                      className="text-[10px]"
                    />
                    KYC Status
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    {merchantGateway.kycStatus || "NOT_SUBMITTED"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon
                      icon={faCreditCard}
                      className="text-[10px]"
                    />
                    Payment Modes
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    Online: {merchantGateway.enableOnlinePayment ? "Yes" : "No"}{" "}
                    | COD: {merchantGateway.enableCod ? "Yes" : "No"}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className={LABEL_SHELL}>
                    <FontAwesomeIcon icon={faClock} className="text-[10px]" />
                    Link Expiry / Currency
                  </span>
                  <span className="font-semibold text-slate-800 mt-0.5 truncate">
                    {merchantGateway.defaultCurrency || "INR"} (
                    {merchantGateway.paymentLinkExpiryMins ?? 15}m expiry)
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center text-xs text-slate-500">
                No merchant payment gateway configured for this tenant.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Auto-Confirm Orders:{" "}
              {merchantGateway?.autoConfirmOnPayment ? "Enabled" : "Disabled"}
            </span>
            <span className="text-[10px]">Razorpay Gateway</span>
          </div>
        </div>
      </div>

      {/* Footer Info Banner */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center gap-2.5">
        <FontAwesomeIcon
          icon={faCircleInfo}
          className="text-slate-400 shrink-0 text-sm"
        />
        <span>
          Integrations are configured and authenticated directly by the tenant
          owner from their workspace settings. Superadmins have read-only
          visibility into connection health and configuration metadata.
        </span>
      </div>
    </div>
  );
};

export default TenantIntegrationsTab;
