// admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx (do not remove this comment)
import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faUsers,
  faUserCheck,
  faBolt,
  faMessage,
  faHardDrive,
  faCode,
  faRobot,
  faPhone,
  faShareNodes,
  faLayerGroup,
  faSliders,
  faCheck,
  faLock,
  faUnlock,
  faInfinity,
  faBan,
  faWandMagicSparkles,
  faSearch,
  faTimes,
  faRotateLeft,
  faFolderOpen,
} from "@fortawesome/free-solid-svg-icons";
import {
  UNLIMITED_VALUE,
  ENTITLEMENT_CATEGORIES,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
} from "../plans.constants";


const CATEGORY_ICONS = {
  TEAM: faUsers,
  AUDIENCE: faUserCheck,
  AUTOMATION: faBolt,
  MESSAGING: faMessage,
  STORAGE: faHardDrive,
  API: faCode,
  AI: faRobot,
  CALLING: faPhone,
  CHANNELS: faShareNodes,
  INTEGRATIONS: faLayerGroup,
  FEATURES: faSliders,
};


const USAGE_META = {
  STATIC: {
    label: "Static DB",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200/80",
    tooltip: "Checked live against database row counts",
  },
  METERED: {
    label: "Metered / Mo",
    badgeClass: "bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/20",
    tooltip: "Resets monthly per billing cycle with Credit Pool rollover",
  },
  CONFIG: {
    label: "Throughput",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200/80",
    tooltip: "Configures worker speed / system parameter",
  },
};


export const EntitlementEditor = ({
  entitlements = {},
  onChange,
  registry,
  disabled = false,
}) => {
  const registryEntitlements = registry?.entitlements || [];
  const categoriesList =
    registry?.categories || Object.keys(ENTITLEMENT_CATEGORIES);


  const [activeCategory, setActiveCategory] = useState(
    categoriesList[0] || "TEAM",
  );
  const [searchQuery, setSearchQuery] = useState("");


  const getEntitlementValue = (key, meta) => {
    if (entitlements[key] !== undefined && entitlements[key] !== null) {
      return entitlements[key];
    }
    return (
      meta?.default ??
      (meta?.type === "BOOLEAN"
        ? false
        : meta?.type === "STRING_ARRAY"
          ? []
          : 0)
    );
  };


  const isCapabilityEnabled = (item) => {
    const val = getEntitlementValue(item.key, item);
    if (item.type === "BOOLEAN") return Boolean(val);
    if (item.type === "STRING_ARRAY")
      return Array.isArray(val) && val.length > 0;
    if (item.type === "INT") return val === UNLIMITED_VALUE || Number(val) > 0;
    return false;
  };


  const handleEntitlementChange = (key, value) => {
    if (disabled) return;
    onChange({
      ...entitlements,
      [key]: value,
    });
  };


  const handleResetCategoryDefaults = () => {
    if (disabled) return;
    const updated = { ...entitlements };
    currentCategoryEntitlements.forEach((item) => {
      updated[item.key] =
        item.default ??
        (item.type === "BOOLEAN"
          ? false
          : item.type === "STRING_ARRAY"
            ? []
            : 0);
    });
    onChange(updated);
  };


  const isSearching = searchQuery.trim().length > 0;


  const currentCategoryEntitlements = useMemo(() => {
    if (isSearching) {
      const q = searchQuery.trim().toLowerCase();
      return registryEntitlements.filter(
        (e) =>
          e.label?.toLowerCase().includes(q) ||
          e.key?.toLowerCase().includes(q) ||
          e.description?.toLowerCase().includes(q) ||
          e.category?.toLowerCase().includes(q),
      );
    }
    return registryEntitlements.filter((e) => e.category === activeCategory);
  }, [registryEntitlements, activeCategory, searchQuery, isSearching]);


  const activeCategoryIcon = CATEGORY_ICONS[activeCategory] || faSliders;


  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5">
      {/* Edit Locked Notice */}
      {disabled && (
        <div className="bg-amber-50/90 border border-amber-200/90 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-900 shadow-2xs shrink-0">
          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faLock} className="text-[14px]" />
          </div>
          <div>
            <span className="font-bold">Entitlement Quotas Locked:</span>{" "}
            <span className="text-amber-800">
              Quotas and feature flags cannot be modified while this plan has
              active subscribers or mandates. Duplicate this plan to create a
              new version.
            </span>
          </div>
        </div>
      )}


      {/* Split-Pane Directory + Expanded Capability Inspector */}
      <div className="bg-white border border-slate-200/85 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden flex flex-col md:flex-row flex-1 min-h-0">
        {/* LEFT PANE: Vertical Category Directory Sidebar */}
        <div className="w-full md:w-56 lg:w-60 bg-[#F8FAFC] border-b md:border-b-0 md:border-r border-slate-200/85 flex flex-col shrink-0 min-h-0 ">
          {/* Quick Search Bar */}
          <div className="p-2.5 border-b border-slate-200/80">
            <div className="relative">
              <FontAwesomeIcon
                icon={faSearch}
                className="text-[14px] text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter capabilities..."
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200/90 rounded-lg text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
              />
              {isSearching && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <FontAwesomeIcon icon={faTimes} className="text-[14px]" />
                </button>
              )}
            </div>
          </div>


          {/* Directory Section Label */}
          <div className="px-3 pt-2.5 pb-1 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Capability Folders
            </span>
            <span className="text-[10px] font-bold text-slate-400 tabular-nums">
              {categoriesList.length}
            </span>
          </div>


          {/* Vertical Folder List */}
          <div className="p-2 space-y-0.5 flex-1 min-h-0 overflow-y-auto ">
            {categoriesList.map((catKey) => {
              const catMeta = ENTITLEMENT_CATEGORIES[catKey] || {
                label: catKey,
              };
              const catIcon = CATEGORY_ICONS[catKey] || faSliders;
              const isSelected = !isSearching && activeCategory === catKey;


              const catItems = registryEntitlements.filter(
                (e) => e.category === catKey,
              );
              const enabledCount = catItems.filter(isCapabilityEnabled).length;


              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setActiveCategory(catKey);
                  }}
                  className={`relative w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer group ${
                    isSelected
                      ? "text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                  }`}
                >
                  {isSelected && (
                    <motion.div
                      layoutId="entitlementDirectoryActivePill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
                    />
                  )}


                  <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? "bg-white/15 text-white"
                          : "bg-white border border-slate-200/80 text-slate-500 group-hover:text-[#125FE2] group-hover:border-[#125FE2]/30"
                      }`}
                    >
                      <FontAwesomeIcon icon={catIcon} className="text-[14px]" />
                    </div>
                    <span className="text-xs font-bold truncate">
                      {catMeta.label}
                    </span>
                  </div>


                  <span
                    className={`relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums shrink-0 transition-colors ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : enabledCount > 0
                          ? "bg-[#125FE2]/10 text-[#125FE2]"
                          : "bg-slate-200/70 text-slate-500"
                    }`}
                    title={`${enabledCount} of ${catItems.length} enabled`}
                  >
                    {enabledCount}/{catItems.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>


        {/* RIGHT PANE: Expanded Capability Inspector */}
        <div className="flex-1 min-w-0 flex flex-col bg-white min-h-0">
          {/* Inspector Header Bar */}
          <div className="px-5 py-3 bg-[#F8FAFC]/80 border-b border-slate-200/85 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
                <FontAwesomeIcon
                  icon={isSearching ? faSearch : activeCategoryIcon}
                  className="text-[14px]"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider truncate">
                    {isSearching
                      ? `Search Results for "${searchQuery}"`
                      : `${
                          ENTITLEMENT_CATEGORIES[activeCategory]?.label ||
                          activeCategory
                        } Capabilities`}
                  </h4>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-200/70 text-slate-600 text-[10px] font-bold tabular-nums">
                    {currentCategoryEntitlements.length}{" "}
                    {currentCategoryEntitlements.length === 1
                      ? "rule"
                      : "rules"}
                  </span>
                </div>
              </div>
            </div>


            {!disabled &&
              !isSearching &&
              currentCategoryEntitlements.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetCategoryDefaults}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-transparent hover:border-slate-200/80 transition-all cursor-pointer shrink-0"
                  title="Reset this folder to registry defaults"
                >
                  <FontAwesomeIcon icon={faRotateLeft} className="text-[12px]" />
                  <span>Reset Defaults</span>
                </button>
              )}
          </div>


          {/* Expanded Capability List */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200/75 pb-6">
            {currentCategoryEntitlements.length === 0 ? (
              <div className="py-16 px-4 text-center flex flex-col items-center justify-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <FontAwesomeIcon icon={faFolderOpen} className="text-[16px]" />
                </div>
                <p className="text-xs font-bold text-slate-600">
                  No matching capabilities found
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs">
                  {isSearching
                    ? "Try clearing your search filter or searching by another capability keyword."
                    : "No entitlement definitions exist in this folder."}
                </p>
              </div>
            ) : (
              currentCategoryEntitlements.map((item) => {
                const val = getEntitlementValue(item.key, item);
                const isUnlimited =
                  item.type === "INT" && val === UNLIMITED_VALUE;
                const isZeroBlocked = item.type === "INT" && Number(val) === 0;
                const usageInfo = USAGE_META[item.usage];
                const isArrayType = item.type === "STRING_ARRAY";


                return (
                  <div
                    key={item.key}
                    className={`px-5 py-4 transition-colors ${
                      disabled
                        ? "bg-slate-50/40 opacity-85"
                        : "hover:bg-[#F8FAFC]/70"
                    }`}
                  >
                    <div
                      className={`flex flex-col ${
                        isArrayType
                          ? "gap-3"
                          : "lg:flex-row lg:items-center lg:justify-between gap-3.5"
                      }`}
                    >
                      {/* Left Column: Label, Metadata Badges, Description */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">
                            {item.label}
                          </span>


                          {isSearching && (
                            <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/80">
                              {ENTITLEMENT_CATEGORIES[item.category]?.label ||
                                item.category}
                            </span>
                          )}


                          {usageInfo && (
                            <span
                              title={usageInfo.tooltip}
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider ${usageInfo.badgeClass}`}
                            >
                              {usageInfo.label}
                            </span>
                          )}


                          {item.implemented === false && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80 px-1.5 py-0.5 rounded uppercase tracking-wider"
                              title="Roadmap placeholder capability (not yet enforced in backend)"
                            >
                              <FontAwesomeIcon icon={faWandMagicSparkles} className="text-[10px]" />
                              Roadmap
                            </span>
                          )}
                        </div>


                        {item.description && (
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            {item.description}
                          </p>
                        )}


                        <div className="flex items-center gap-2 pt-0.5 text-[10px] text-slate-400 font-medium">
                          <code className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                            {item.key}
                          </code>
                          {item.default !== undefined && (
                            <span>
                              • Default:{" "}
                              <strong className="text-slate-600">
                                {item.default === UNLIMITED_VALUE
                                  ? "Unlimited"
                                  : Array.isArray(item.default)
                                    ? `${item.default.length} selected`
                                    : String(item.default)}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>


                      {/* Right Column / Bottom Tray: Value Controls */}
                      <div className="shrink-0">
                        {/* 1. INT QUOTA CONTROLS */}
                        {item.type === "INT" && (
                          <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                            {/* Numeric Input or Unlimited Readout */}
                            <div className="relative w-36 sm:w-40">
                              {isUnlimited ? (
                                <div className="w-full h-8 px-3 bg-[#125FE2]/8 border border-[#125FE2]/25 rounded-lg text-xs font-bold text-[#125FE2] flex items-center gap-1.5">
                                  <FontAwesomeIcon icon={faInfinity} className="text-[14px] shrink-0" />
                                  <span>Unlimited</span>
                                </div>
                              ) : (
                                <div className="relative">
                                  <input
                                    type="number"
                                    disabled={disabled}
                                    value={val}
                                    min="0"
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      if (raw === "-1") {
                                        handleEntitlementChange(
                                          item.key,
                                          UNLIMITED_VALUE,
                                        );
                                        return;
                                      }
                                      const numVal = parseInt(raw, 10);
                                      handleEntitlementChange(
                                        item.key,
                                        isNaN(numVal) ? 0 : Math.max(0, numVal),
                                      );
                                    }}
                                    className={`w-full h-8 pl-3 pr-14 text-xs font-bold bg-white border rounded-lg focus:outline-none focus:ring-2 transition-all tabular-nums ${
                                      isZeroBlocked
                                        ? "border-rose-200 text-rose-600 focus:border-rose-400 focus:ring-rose-500/15"
                                        : "border-slate-200/90 text-slate-900 focus:border-[#125FE2] focus:ring-[#125FE2]/15"
                                    } disabled:bg-slate-100 disabled:text-slate-400`}
                                  />
                                  {isZeroBlocked ? (
                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-rose-500 pointer-events-none">
                                      Blocked
                                    </span>
                                  ) : (
                                    item.unit && (
                                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none truncate max-w-[52px]">
                                        {item.unit}
                                      </span>
                                    )
                                  )}
                                </div>
                              )}
                            </div>


                            {/* Quick Block (0) Button */}
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(
                                  item.key,
                                  isZeroBlocked
                                    ? item.default > 0
                                      ? item.default
                                      : 1
                                    : 0,
                                )
                              }
                              title="Set quota to 0 (Blocked)"
                              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition-all ${
                                isZeroBlocked
                                  ? "bg-rose-50 text-rose-700 border-rose-200/90 shadow-2xs"
                                  : "bg-white text-slate-500 border-slate-200/90 hover:text-slate-800 hover:border-slate-300"
                              } ${
                                disabled
                                  ? "opacity-50 cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faBan} className="text-[12px]" />
                              <span>Block</span>
                            </button>


                            {/* Unlimited (-1) Pill Button */}
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(
                                  item.key,
                                  isUnlimited
                                    ? item.default > 0
                                      ? item.default
                                      : 1
                                    : UNLIMITED_VALUE,
                                )
                              }
                              title="Set quota to Unlimited (-1)"
                              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition-all ${
                                isUnlimited
                                  ? "bg-[#125FE2] text-white border-[#125FE2] shadow-2xs"
                                  : "bg-white text-slate-600 border-slate-200/90 hover:text-slate-900 hover:border-slate-300"
                              } ${
                                disabled
                                  ? "opacity-50 cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faInfinity} className="text-[14px]" />
                              <span>Unlimited</span>
                            </button>
                          </div>
                        )}


                        {/* 2. BOOLEAN SEGMENTED SWITCH */}
                        {item.type === "BOOLEAN" && (
                          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F7FB] border border-slate-200/85">
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(item.key, false)
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-all ${
                                !val
                                  ? "bg-white text-slate-800 shadow-2xs border border-slate-200/60"
                                  : "text-slate-500 hover:text-slate-700"
                              } ${
                                disabled
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faLock} className="text-[12px]" />
                              <span>Locked</span>
                            </button>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(item.key, true)
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-all ${
                                val
                                  ? "bg-[#125FE2] text-white shadow-2xs"
                                  : "text-slate-500 hover:text-slate-700"
                              } ${
                                disabled
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faUnlock} className="text-[12px]" />
                              <span>Unlocked</span>
                            </button>
                          </div>
                        )}


                        {/* 3. STRING_ARRAY CATALOG WHITELIST */}
                        {item.type === "STRING_ARRAY" &&
                          (() => {
                            const catalogOptions =
                              item.catalog ||
                              (item.key === "allowedIntegrations"
                                ? INTEGRATION_CATALOG
                                : CHANNEL_CATALOG);
                            const currentArray = Array.isArray(val) ? val : [];
                            const allSelected =
                              catalogOptions.length > 0 &&
                              catalogOptions.every((opt) =>
                                currentArray.includes(opt),
                              );


                            return (
                              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Allowed Whitelist ({currentArray.length} of{" "}
                                    {catalogOptions.length} active)
                                  </span>
                                  {!disabled && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleEntitlementChange(
                                          item.key,
                                          allSelected
                                            ? []
                                            : [...catalogOptions],
                                        )
                                      }
                                      className="text-[11px] font-bold text-[#125FE2] hover:underline cursor-pointer"
                                    >
                                      {allSelected ? "Clear All" : "Select All"}
                                    </button>
                                  )}
                                </div>


                                <div className="flex flex-wrap gap-1.5">
                                  {catalogOptions.map((option) => {
                                    const isSelected =
                                      currentArray.includes(option);


                                    return (
                                      <button
                                        key={option}
                                        type="button"
                                        disabled={disabled}
                                        onClick={() => {
                                          const nextArray = isSelected
                                            ? currentArray.filter(
                                                (o) => o !== option,
                                              )
                                            : [...currentArray, option];
                                          handleEntitlementChange(
                                            item.key,
                                            nextArray,
                                          );
                                        }}
                                        className={`px-3 py-1.5 text-xs font-bold rounded-lg border inline-flex items-center gap-1.5 transition-all ${
                                          isSelected
                                            ? "bg-[#125FE2] text-white border-[#125FE2] shadow-2xs"
                                            : "bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:text-slate-900"
                                        } ${
                                          disabled
                                            ? "opacity-50 cursor-not-allowed"
                                            : "cursor-pointer"
                                        }`}
                                      >
                                        <div
                                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                            isSelected
                                              ? "bg-white/20 border-white/40 text-white"
                                              : "bg-slate-100 border-slate-300 text-transparent"
                                          }`}
                                        >
                                          <FontAwesomeIcon icon={faCheck} className="text-[10px]" />
                                        </div>
                                        <span>{option.replace(/_/g, " ")}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};


export default EntitlementEditor;
