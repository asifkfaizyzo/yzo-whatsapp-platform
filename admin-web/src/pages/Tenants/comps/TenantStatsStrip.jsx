// admin-web/src/pages/Tenants/comps/TenantStatsStrip.jsx (do not remove this comment)
import React from 'react';
import { motion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBuilding,
  faCreditCard,
  faClock,
  faUserXmark,
} from '@fortawesome/free-solid-svg-icons';

const TenantStatsStrip = ({
  stats,
  loading = false,
  activeStat = 'ALL',
  onStatClick,
}) => {
  const totalOrgs = stats?.total ?? 0;
  const completedOnboarding = stats?.onboarding?.COMPLETED ?? 0;

  const activePaid = stats?.subscription?.ACTIVE ?? 0;
  const trialing = stats?.subscription?.TRIALING ?? 0;
  const totalActiveSubs = activePaid + trialing;

  const expiringCount = stats?.expiringSoon?.count ?? 0;
  const graceCount = stats?.subscription?.GRACE_PERIOD ?? 0;

  const blockedAccounts = stats?.account?.BLOCKED ?? 0;
  const neverLoggedIn = stats?.neverLoggedIn ?? 0;

  const items = [
    {
      key: 'ALL',
      label: 'Total Organizations',
      value: totalOrgs,
      subtext: `${completedOnboarding} onboarded`,
      icon: faBuilding,
      iconBg: 'bg-[#125FE2]/10 text-[#125FE2]',
      activeIconBg: 'bg-[#125FE2] text-white shadow-[0_4px_10px_-2px_rgba(18,95,226,0.45)]',
      activeBorder: 'border-[#125FE2]/40 bg-gradient-to-b from-[#125FE2]/[0.03] to-white',
      accentBar: 'bg-[#125FE2]',
      badgeStyle: 'bg-slate-100/90 text-slate-600 border-slate-200/70',
      activeBadgeStyle: 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/20',
      hasAlert: false,
    },
    {
      key: 'ACTIVE',
      label: 'Active Subscriptions',
      value: totalActiveSubs,
      subtext: `${activePaid} paid · ${trialing} trial`,
      icon: faCreditCard,
      iconBg: 'bg-emerald-500/10 text-emerald-600',
      activeIconBg: 'bg-emerald-600 text-white shadow-[0_4px_10px_-2px_rgba(16,185,129,0.45)]',
      activeBorder: 'border-emerald-500/40 bg-gradient-to-b from-emerald-500/[0.03] to-white',
      accentBar: 'bg-emerald-500',
      badgeStyle: 'bg-emerald-50/80 text-emerald-700 border-emerald-200/60',
      activeBadgeStyle: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25',
      hasAlert: false,
    },
    {
      key: 'EXPIRING',
      label: 'Expiring in 7 Days',
      value: expiringCount,
      subtext: `${graceCount} in grace period`,
      icon: faClock,
      iconBg:
        expiringCount > 0
          ? 'bg-amber-500/10 text-amber-600'
          : 'bg-slate-100 text-slate-500',
      activeIconBg: 'bg-amber-500 text-white shadow-[0_4px_10px_-2px_rgba(245,158,11,0.45)]',
      activeBorder: 'border-amber-500/45 bg-gradient-to-b from-amber-500/[0.04] to-white',
      accentBar: 'bg-amber-500',
      badgeStyle:
        expiringCount > 0
          ? 'bg-amber-50/90 text-amber-700 border-amber-200/70'
          : 'bg-slate-100/90 text-slate-500 border-slate-200/60',
      activeBadgeStyle: 'bg-amber-500/10 text-amber-700 border-amber-500/25',
      hasAlert: expiringCount > 0,
      alertColor: 'bg-amber-500',
    },
    {
      key: 'ATTENTION',
      label: 'Blocked Accounts',
      value: blockedAccounts,
      subtext: `${neverLoggedIn} never signed in`,
      icon: faUserXmark,
      iconBg:
        blockedAccounts > 0
          ? 'bg-rose-500/10 text-rose-600'
          : 'bg-slate-100 text-slate-500',
      activeIconBg: 'bg-rose-600 text-white shadow-[0_4px_10px_-2px_rgba(244,63,94,0.45)]',
      activeBorder: 'border-rose-500/45 bg-gradient-to-b from-rose-500/[0.04] to-white',
      accentBar: 'bg-rose-500',
      badgeStyle:
        blockedAccounts > 0
          ? 'bg-rose-50/90 text-rose-700 border-rose-200/70'
          : 'bg-slate-100/90 text-slate-500 border-slate-200/60',
      activeBadgeStyle: 'bg-rose-500/10 text-rose-700 border-rose-500/25',
      hasAlert: blockedAccounts > 0,
      alertColor: 'bg-rose-500',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map((item) => {
        const isSelected = activeStat === item.key;

        return (
          <motion.button
            key={item.key}
            type="button"
            whileTap={{ scale: 0.985 }}
            onClick={() => onStatClick?.(item.key)}
            className={`group relative text-left rounded-2xl p-3.5 bg-white border transition-all duration-200 overflow-hidden focus:outline-none ${
              isSelected
                ? `${item.activeBorder} shadow-[0_4px_16px_-4px_rgba(15,23,42,0.08)]`
                : 'border-slate-200/85 hover:border-slate-300/90 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)] hover:shadow-[0_4px_12px_-3px_rgba(15,23,42,0.07)]'
            }`}
          >
            {/* Smooth Gliding Active Top Pill */}
            {isSelected && (
              <motion.div
                layoutId="tenantStatActivePill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className={`absolute top-0 inset-x-6 h-[3px] rounded-b-full ${item.accentBar}`}
              />
            )}

            {/* Header Row: Label + Sculpted Icon Box */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`text-[11px] font-semibold tracking-wide uppercase truncate transition-colors ${
                    isSelected
                      ? 'text-slate-800'
                      : 'text-slate-400 group-hover:text-slate-600'
                  }`}
                >
                  {item.label}
                </span>

                {/* Live Alert Dot when Expiring or Blocked > 0 */}
                {!loading && item.hasAlert && (
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span
                      className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${item.alertColor}`}
                    />
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${item.alertColor}`}
                    />
                  </span>
                )}
              </div>

              {/* Icon Squircle (Fills with solid color when card is active!) */}
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 group-hover:scale-105 ${
                  isSelected ? item.activeIconBg : item.iconBg
                }`}
              >
                <FontAwesomeIcon icon={item.icon} className="w-4 h-4" />
              </div>
            </div>

            {/* Bottom Row: Primary Value + Contextual Pill */}
            {loading ? (
              <div className="mt-3 flex items-end justify-between gap-2 animate-pulse">
                <div className="h-7 w-14 bg-slate-200/80 rounded-lg" />
                <div className="h-5 w-24 bg-slate-100 rounded-md" />
              </div>
            ) : (
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold tracking-tight text-slate-900 leading-none tnum">
                  {item.value.toLocaleString()}
                </span>

                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium border truncate tnum transition-colors ${
                    isSelected ? item.activeBadgeStyle : item.badgeStyle
                  }`}
                >
                  {item.subtext}
                </span>
              </div>
            )}
          </motion.button>
        );
      })}
    </div>
  );
};

export default TenantStatsStrip;