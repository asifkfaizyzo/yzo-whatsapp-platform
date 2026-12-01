// admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx (do not remove this comment)
import React, { useState } from 'react';
import {
  Users,
  UserCheck,
  Zap,
  MessageSquare,
  HardDrive,
  Code,
  Bot,
  Phone,
  Share2,
  Layers,
  Sliders,
  Check,
  Lock,
} from 'lucide-react';
import {
  UNLIMITED_VALUE,
  ENTITLEMENT_CATEGORIES,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
} from '../plans.constants';

const CATEGORY_ICONS = {
  TEAM: Users,
  AUDIENCE: UserCheck,
  AUTOMATION: Zap,
  MESSAGING: MessageSquare,
  STORAGE: HardDrive,
  API: Code,
  AI: Bot,
  CALLING: Phone,
  CHANNELS: Share2,
  INTEGRATIONS: Layers,
  FEATURES: Sliders,
};

export const EntitlementEditor = ({
  entitlements = {},
  onChange,
  registry,
  disabled = false,
}) => {
  const registryEntitlements = registry?.entitlements || [];
  const categoriesList = registry?.categories || Object.keys(ENTITLEMENT_CATEGORIES);
  const [activeCategory, setActiveCategory] = useState(categoriesList[0] || 'TEAM');

  const getEntitlementValue = (key, meta) => {
    if (entitlements[key] !== undefined && entitlements[key] !== null) {
      return entitlements[key];
    }
    return meta?.default ?? (meta?.type === 'BOOLEAN' ? false : meta?.type === 'STRING_ARRAY' ? [] : 0);
  };

  const handleEntitlementChange = (key, value) => {
    if (disabled) return;
    onChange({
      ...entitlements,
      [key]: value,
    });
  };

  const currentCategoryEntitlements = registryEntitlements.filter(
    (e) => e.category === activeCategory
  );

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      {/* Edit Locked Banner */}
      {disabled && (
        <div className="bg-amber-50/80 border-b border-amber-200 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-900">
          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            <strong>Entitlements Locked:</strong> Entitlement quotas cannot be modified while this plan has active subscriptions.
          </span>
        </div>
      )}

      {/* Category Tabs Header */}
      <div className="border-b border-gray-200 bg-gray-50/70 overflow-x-auto scrollbar-thin">
        <div className="flex items-center min-w-max px-2 py-1.5 gap-1">
          {categoriesList.map((catKey) => {
            const catMeta = ENTITLEMENT_CATEGORIES[catKey] || { label: catKey };
            const IconComp = CATEGORY_ICONS[catKey] || Sliders;
            const isActive = activeCategory === catKey;

            return (
              <button
                key={catKey}
                type="button"
                onClick={() => setActiveCategory(catKey)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                }`}
              >
                <IconComp className="w-3.5 h-3.5" />
                <span>{catMeta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content Body */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-2">
          <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
            {ENTITLEMENT_CATEGORIES[activeCategory]?.label || activeCategory} Entitlements
          </h4>
          <span className="text-[11px] text-gray-500">
            {currentCategoryEntitlements.length} configured rule(s)
          </span>
        </div>

        {currentCategoryEntitlements.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">
            No entitlement definitions found for this category.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {currentCategoryEntitlements.map((item) => {
              const val = getEntitlementValue(item.key, item);
              const isUnlimited = item.type === 'INT' && val === UNLIMITED_VALUE;

              return (
                <div
                  key={item.key}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between ${
                    disabled
                      ? 'bg-gray-50/70 border-gray-200 opacity-80'
                      : 'border-gray-200 bg-gray-50/40 hover:bg-white hover:border-blue-200 shadow-sm'
                  }`}
                >
                  <div className="mb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <label className="text-xs font-bold text-gray-900 block">
                          {item.label}
                        </label>
                        {item.description && (
                          <p className="text-[11px] text-gray-500 mt-0.5 leading-tight">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {/* Feature 2: Badges (Unit, Enforcement, Usage) */}
                      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                        {item.unit && (
                          <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                            {item.unit}
                          </span>
                        )}

                        {item.usage && (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider ${
                              item.usage === 'METERED'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : item.usage === 'STATIC'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.usage}
                          </span>
                        )}

                        {item.implemented === false && (
                          <span className="text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded uppercase">
                            Roadmap
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Input Rendering per Type */}
                  <div className="mt-2">
                    {/* INT TYPE */}
                    {item.type === 'INT' && (
                      <div className="flex items-center gap-3">
                        <div className="relative flex-1">
                          <input
                            type="number"
                            disabled={disabled || isUnlimited}
                            value={isUnlimited ? '' : val}
                            placeholder={isUnlimited ? 'Unlimited' : '0'}
                            min="-1"
                            onChange={(e) => {
                              const numVal = parseInt(e.target.value, 10);
                              handleEntitlementChange(
                                item.key,
                                isNaN(numVal) ? 0 : numVal
                              );
                            }}
                            className="w-full px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:text-gray-400"
                          />
                        </div>

                        <label
                          className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                            disabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-700 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={isUnlimited}
                            onChange={(e) => {
                              handleEntitlementChange(
                                item.key,
                                e.target.checked ? UNLIMITED_VALUE : item.default ?? 0
                              );
                            }}
                            className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50"
                          />
                          <span>Unlimited</span>
                        </label>
                      </div>
                    )}

                    {/* BOOLEAN TYPE */}
                    {item.type === 'BOOLEAN' && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-medium text-gray-600">
                          {val ? 'Enabled' : 'Disabled'}
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleEntitlementChange(item.key, !val)}
                          className={`relative inline-flex h-5 w-10 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            val ? 'bg-blue-600' : 'bg-gray-300'
                          } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              val ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    )}

                    {/* STRING_ARRAY TYPE */}
                    {item.type === 'STRING_ARRAY' && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.catalog ||
                          (item.key === 'allowedIntegrations'
                            ? INTEGRATION_CATALOG
                            : CHANNEL_CATALOG)
                        ).map((option) => {
                          const currentArray = Array.isArray(val) ? val : [];
                          const isSelected = currentArray.includes(option);

                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                const nextArray = isSelected
                                  ? currentArray.filter((o) => o !== option)
                                  : [...currentArray, option];
                                handleEntitlementChange(item.key, nextArray);
                              }}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border flex items-center gap-1 transition-all ${
                                isSelected
                                  ? 'bg-blue-50 text-blue-700 border-blue-300 font-bold'
                                  : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              {isSelected && <Check className="w-3 h-3 text-blue-600" />}
                              <span>{option}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
