// backend/src/modules/email/templates/subscriptionBlocked.js (do not remove this comment)


import { wrapEmail, renderHeader, renderButton, renderFooter, getFrontendUrl } from "./_helpers.js";


const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");


const toValidDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};


const formatDate = (d) =>
  d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });


/**
 * Subscription blocked by SuperAdmin notification.
 *
 * @param {Object} context
 * @param {string} context.tenantName
 * @param {string} context.planName
 * @param {string} [context.reason]
 * @param {string|Date} [context.paidThrough]  The paid-through date (end of the current period).
 * @returns {{ subject: string, html: string }}
 */
export default function subscriptionBlocked({
  tenantName = "Customer",
  planName = "Subscription",
  reason,
  paidThrough,
}) {
  const end = toValidDate(paidThrough);
  const stillCovered = end !== null && end.getTime() > Date.now();


  const subject = `Your SudoReply ${planName} subscription has been blocked`;
  const billingUrl = getFrontendUrl("/dashboard/billing");


  const accessLine = stillCovered
    ? `You can keep using SudoReply until <strong>${formatDate(end)}</strong>. After that date the application is locked, and you will only be able to sign in to view billing and choose another plan.`
    : `The application is now locked. You can still sign in to view billing and choose another plan.`;


  const html = wrapEmail({
    title: "Subscription Blocked",
    header: renderHeader({
      title: "Subscription Blocked",
      subtitle: "Renewals for this plan have been stopped",
      bgColor: "#2563EB",
    }),
    body: `
      <p>Hi <strong>${esc(tenantName)}</strong>,</p>
      <p>Your <strong>${esc(planName)}</strong> subscription has been blocked by our team. AutoPay for this plan has been cancelled, and no further payments will be collected for it.</p>


      <div class="info-card">
        <table>
          <tr>
            <td>Plan</td>
            <td><strong>${esc(planName)}</strong></td>
          </tr>
          <tr>
            <td>Access</td>
            <td>${stillCovered ? `Until <strong>${formatDate(end)}</strong>` : "Locked"}</td>
          </tr>
          ${
            reason
              ? `<tr>
                  <td>Reason</td>
                  <td>${esc(reason)}</td>
                </tr>`
              : ""
          }
        </table>
      </div>


      <p>${accessLine}</p>
      <p>To continue using SudoReply, choose another plan from your billing page.</p>


      ${renderButton({ href: billingUrl, text: "View Billing", color: "primary" })}
    `,
    footer: renderFooter({ extra: "Questions? Contact info@sudoreply.com" }),
  });


  return { subject, html };
}