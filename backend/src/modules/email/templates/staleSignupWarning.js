// backend/src/modules/email/templates/staleSignupWarning.js (do not remove this comment)

import { wrapEmail, renderHeader, renderButton, renderFooter, getFrontendUrl } from "./_helpers.js";
import { ICONS } from "./_icons.js";

/**
 * Warning sent to a self-signup that never finished setup, before the account is removed.
 *
 * @param {Object} context
 * @param {string} [context.tenantName]
 * @param {number|string} context.daysLeft
 * @param {string} context.deletionDate - Formatted date the account will be removed
 * @returns {{ subject: string, html: string }}
 */
export default function staleSignupWarning({ tenantName = "there", daysLeft, deletionDate }) {
  const subject = "Finish setting up your SudoReply account";
  const appUrl = getFrontendUrl("/");

  const html = wrapEmail({
    title: "Finish Setting Up",
    header: renderHeader({
      title: "Your Account Setup Is Incomplete",
      subtitle: `Your account will be removed on ${deletionDate}`,
      bgColor: "#2563EB",
      icon: ICONS.ALERT,
    }),
    body: `
      <p>Hi <strong>${tenantName}</strong>,</p>
      <p>You created a SudoReply account but have not finished setting it up. If you do not sign in and complete setup, the account will be removed on <strong>${deletionDate}</strong>.</p>

      <div class="info-card">
        <table>
          <tr>
            <td>Days Remaining</td>
            <td>${daysLeft}</td>
          </tr>
          <tr>
            <td>Removal Date</td>
            <td>${deletionDate}</td>
          </tr>
        </table>
      </div>

      <p>No payment has been taken. Signing in before that date keeps your account.</p>

      ${renderButton({ href: appUrl, text: "Sign In" })}
    `,
    footer: renderFooter({ extra: "Need help? Contact info@sudoreply.com" }),
  });

  return { subject, html };
}
