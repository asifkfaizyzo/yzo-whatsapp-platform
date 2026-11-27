// backend/src/modules/email/templates/subscriptionUnblocked.js (do not remove this comment)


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
 * Subscription unblocked by SuperAdmin notification.
 *
 * @param {Object} context
 * @param {string} context.tenantName
 * @param {string} context.planName
 * @param {"ACTIVE"|"EXPIRED"} context.status  Result of the unblock: ACTIVE inside the paid period, else EXPIRED.
 * @param {string|Date} [context.paidThrough]  The paid-through date (end of the period).
 * @returns {{ subject: string, html: string }}
 */
export default function subscriptionUnblocked({
  tenantName = "Customer",
  planName = "Subscription",
  status = "EXPIRED",
  paidThrough,
}) {
  const end = toValidDate(paidThrough);
  const restored = status === "ACTIVE";
  const billingUrl = getFrontendUrl("/dashboard/billing");


  const subject = restored
    ? `Your SudoReply ${planName} subscription has been restored`
    : `The block on your SudoReply ${planName} subscription has been lifted`;


  const intro = restored
    ? `The block on your <strong>${esc(planName)}</strong> subscription has been lifted, and full access is restored${end ? ` until <strong>${formatDate(end)}</strong>` : ""}.`
    : `The block on your <strong>${esc(planName)}</strong> subscription has been lifted. Your paid period${end ? ` ended on <strong>${formatDate(end)}</strong>` : " has ended"}, so the plan is now expired and the application stays locked until you renew.`;


  const nextStep = restored
    ? `AutoPay for this plan was cancelled when the block was applied and is not restored. You can set up AutoPay again from your billing page before the period ends.`
    : `You can still sign in to view billing. Choose a plan from your billing page to continue using SudoReply.`;


  const html = wrapEmail({
    title: restored ? "Subscription Restored" : "Subscription Block Lifted",
    header: renderHeader({
      title: restored ? "Subscription Restored" : "Subscription Block Lifted",
      subtitle: restored ? "Full access is back" : "Your plan has expired",
      bgColor: "#2563EB",
    }),
    body: `
      <p>Hi <strong>${esc(tenantName)}</strong>,</p>
      <p>${intro}</p>


      <div class="info-card">
        <table>
          <tr>
            <td>Plan</td>
            <td><strong>${esc(planName)}</strong></td>
          </tr>
          <tr>
            <td>Status</td>
            <td>${restored ? "Active" : "Expired"}</td>
          </tr>
          ${
            end
              ? `<tr>
                  <td>${restored ? "Paid Through" : "Period Ended"}</td>
                  <td><strong>${formatDate(end)}</strong></td>
                </tr>`
              : ""
          }
        </table>
      </div>


      <p>${nextStep}</p>


      ${renderButton({ href: billingUrl, text: restored ? "View Subscription" : "Choose a Plan", color: "primary" })}
    `,
    footer: renderFooter({ extra: "Questions? Contact info@sudoreply.com" }),
  });


  return { subject, html };
}