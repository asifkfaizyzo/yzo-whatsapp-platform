// admin-web/src/pages/Tenants/comps/TenantBadges.jsx (do not remove this comment)
import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSyncAlt } from '@fortawesome/free-solid-svg-icons';
import { TABLE_CONFIG } from '../../../config/tableConfig';
import {
  ACCOUNT_STATUS_META,
  ONBOARDING_STATUS_META,
  SUBSCRIPTION_STATE_META,
  AUTOPAY_STATUS_META,
  BILLING_CYCLE_LABELS,
} from '../tenant.constants';

const { badges } = TABLE_CONFIG.styles;

/**
 * ToneBadge now accepts a FontAwesome icon definition (object) via `icon`.
 * A classic component (function) is still accepted so any not-yet-migrated
 * caller keeps rendering while the lucide-react phase-out is in progress.
 */
export const ToneBadge = ({
  tone = 'slate',
  dot = true,
  icon: Icon = null,
  children,
  className = '',
}) => {
  const toneClass = badges.tones[tone] || badges.tones.slate;
  const dotClass = badges.dots[tone] || badges.dots.slate;

  const isFontAwesomeIcon = Icon && typeof Icon === 'object';
  const isComponentIcon = typeof Icon === 'function';

  return (
    <span className={`${badges.base} ${toneClass} ${className}`.trim()}>
      {dot && <span className={`${badges.dot} ${dotClass}`} />}
      {isComponentIcon && <Icon size={11} className="flex-shrink-0" />}
      {isFontAwesomeIcon && (
        <FontAwesomeIcon icon={Icon} className="flex-shrink-0 text-[10px]" />
      )}
      <span>{children}</span>
    </span>
  );
};

export const AccountStatusBadge = ({ status }) => {
  const key = (status || 'ACTIVE').toUpperCase();
  const meta = ACCOUNT_STATUS_META[key] || { label: key, tone: 'slate' };
  return <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>;
};

export const OnboardingStatusBadge = ({ status }) => {
  const key = (status || 'PENDING').toUpperCase();
  const meta = ONBOARDING_STATUS_META[key] || { label: key, tone: 'slate' };
  return <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>;
};

export const SubscriptionStatusBadge = ({ state, inGrace = false }) => {
  const effectiveKey = inGrace
    ? 'GRACE_PERIOD'
    : (state || 'NONE').toUpperCase();
  const meta = SUBSCRIPTION_STATE_META[effectiveKey] || {
    label: effectiveKey,
    tone: 'slate',
  };
  return <ToneBadge tone={meta.tone}>{meta.label}</ToneBadge>;
};

export const AutoPayBadge = ({ status }) => {
  const key = (status || 'NOT_APPLICABLE').toUpperCase();
  const meta = AUTOPAY_STATUS_META[key] || { label: key, tone: 'slate' };
  return (
    <ToneBadge tone={meta.tone} dot={false} icon={faSyncAlt}>
      {meta.label}
    </ToneBadge>
  );
};

export const PlanBadge = ({ subscription, autopayStatus }) => {
  if (!subscription || !subscription.planName) {
    return (
      <ToneBadge tone="slate" dot={false}>
        Unassigned
      </ToneBadge>
    );
  }

  const stateKey = subscription.inGrace
    ? 'GRACE_PERIOD'
    : (subscription.state || 'NONE').toUpperCase();
  const meta = SUBSCRIPTION_STATE_META[stateKey] || SUBSCRIPTION_STATE_META.NONE;
  const cycle =
    BILLING_CYCLE_LABELS[subscription.billingCycle] ||
    subscription.billingCycle;

  const normalizedAutopay = (autopayStatus || '').toUpperCase();
  const showAutopay =
    normalizedAutopay && normalizedAutopay !== 'NOT_APPLICABLE';
  const autopayMeta = AUTOPAY_STATUS_META[normalizedAutopay];

  return (
    <div className="flex flex-col items-start gap-1 min-w-0">
      <div className="flex items-center gap-1.5 flex-wrap">
        <ToneBadge tone={meta.tone}>
          <span className="truncate max-w-[130px] font-semibold">
            {subscription.planName}
          </span>
        </ToneBadge>

        {showAutopay && autopayMeta && (
          <span
            title={autopayMeta.label}
            className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded text-[10px] font-medium border ${
              badges.tones[autopayMeta.tone] || badges.tones.slate
            }`}
          >
            <FontAwesomeIcon icon={faSyncAlt} className="text-[9px]" />
            <span>{autopayMeta.label.replace('AutoPay ', '')}</span>
          </span>
        )}
      </div>

      <span className="text-[11px] text-slate-400 pl-0.5 truncate">
        {cycle ? `${cycle} · ${meta.label}` : meta.label}
      </span>
    </div>
  );
};

export const StatusBadge = ({ status, tenant }) => {
  if (tenant?.account?.status) {
    return <AccountStatusBadge status={tenant.account.status} />;
  }
  return <AccountStatusBadge status={status} />;
};