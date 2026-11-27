// backend/src/modules/email/templates/tenantTempPassword.js (do not remove this comment)

import { wrapEmail, renderHeader, renderFooter, getFrontendUrl } from "./_helpers.js";
import { ICONS } from "./_icons.js";

const BRAND_BLUE = "#2563EB";

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatExpiry = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const text = d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
  return `${text} IST`;
};

/**
 * Sign-in details for an account created by the SudoReply team.
 *
 * @param {Object} context
 * @param {string} context.tenantName
 * @param {string} context.username
 * @param {string} context.email
 * @param {string} context.tempPassword
 * @param {Date|string} [context.expiresAt]
 * @param {boolean} [context.reissued] - true when an admin reset the password
 * @returns {{ subject: string, html: string }}
 */
export default function tenantTempPassword({
  tenantName,
  username,
  email,
  tempPassword,
  expiresAt,
  reissued = false,
}) {
  const subject = reissued
    ? "Your new SudoReply temporary password"
    : "Your SudoReply account has been created";
  const loginUrl = getFrontendUrl("/login");
  const expiry = formatExpiry(expiresAt);

  const html = wrapEmail({
    title: subject,
    header: renderHeader({
      title: reissued ? "Temporary password reset" : "Your account is ready",
      subtitle: "Sign in with your temporary password",
      bgColor: BRAND_BLUE,
      icon: ICONS.STAR,
    }),
    body: `
      <p>Hello,</p>
      <p>${
        reissued
          ? `The SudoReply team has issued a new temporary password for the workspace <strong>${esc(tenantName)}</strong>.`
          : `The SudoReply team has created an account for the workspace <strong>${esc(tenantName)}</strong>.`
      } Use the details below to sign in.</p>

      <div class="info-card" style="border-color: #BFDBFE; background: #EFF6FF;">
        <table>
          <tr>
            <td style="color: #1D4ED8;">Username</td>
            <td style="color: #1E3A8A;">${esc(username)}</td>
          </tr>
          <tr>
            <td style="color: #1D4ED8;">Email</td>
            <td style="color: #1E3A8A;">${esc(email)}</td>
          </tr>
          <tr>
            <td style="color: #1D4ED8;">Temporary password</td>
            <td style="color: #1E3A8A;"><span style="font-family: 'Courier New', monospace; font-size: 15px; font-weight: 700; letter-spacing: 0.5px;">${esc(tempPassword)}</span></td>
          </tr>
          ${
            expiry
              ? `<tr>
            <td style="color: #1D4ED8;">Valid until</td>
            <td style="color: #1E3A8A;">${esc(expiry)}</td>
          </tr>`
              : ""
          }
        </table>
      </div>

      <p>You can sign in with either your username or your email. The first time you sign in you will be asked to choose a new password before you can continue.</p>

      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 24px 0;">
        <tr>
          <td style="background: ${BRAND_BLUE}; border-radius: 8px;">
            <a href="${esc(loginUrl)}" style="display: inline-block; padding: 12px 28px; color: #FFFFFF; font-size: 14px; font-weight: 600; text-decoration: none;">Sign in to SudoReply</a>
          </td>
        </tr>
      </table>
      <p style="font-size: 13px; color: #64748B;">If the button does not work, open this address in your browser: ${esc(loginUrl)}</p>

      <p style="font-size: 13px; color: #94A3B8;">
        If this temporary password expires before you use it, choose "Forgot password" on the sign-in page, or ask us to issue a new one. Please do not forward this email. Questions? Write to info@sudoreply.com.
      </p>
    `,
    footer: renderFooter(),
  });

  return { subject, html };
}