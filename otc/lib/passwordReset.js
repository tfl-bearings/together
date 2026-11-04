import crypto from 'crypto';
import { SUPPORT_EMAIL } from './siteInfo';

// Password reset links.
//
// A link carries a random 32-byte token; only its SHA-256 hash is stored (in
// password_resets), so a database leak can't be turned into working links.
// A token works once, until it expires, and only the newest one per account is
// valid: issuing a new link cancels the older ones, and a completed reset
// cancels all of them and logs the account out everywhere.
//
// The admin panel (separate app) issues links for the same collection with the
// same token format. Keep admin/pages/api/users.js in step with this file.

export const RESET_TTL_MINUTES = 30;
export const RESET_MAX_PER_HOUR = 3;          // self-service emails per account per hour
export const PASSWORD_MIN = 8;                // same rule as /api/signup
export const PASSWORD_MAX = 128;

// Never built from the request's Host header: a forged Host would otherwise
// make us email customers a link to someone else's site.
const configured = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
export const SITE_URL = /^https:\/\/[a-z0-9.-]+$/i.test(configured) ? configured : 'https://www.bitwayfxmarkets.com';

export const newResetToken = () => crypto.randomBytes(32).toString('base64url');
export const hashResetToken = token => crypto.createHash('sha256').update(String(token)).digest('hex');
export const isWellFormedToken = token => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

// The token goes in the #fragment: browsers never send that part to a server,
// so it stays out of access logs and Referer headers.
export const resetLink = token => `${SITE_URL}/reset-password#token=${token}`;

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Password must be at most ${PASSWORD_MAX} characters.`;
  return null;
}

export function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}

// Audit trail of reset activity (security_events). Best effort: never blocks.
export function logSecurityEvent(db, type, user, req, extra = {}) {
  return db.collection('security_events').insertOne({
    type, walletAddress: user.walletAddress, email: user.email || null, ip: clientIp(req),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300), at: new Date(), ...extra,
  }).catch(() => {});
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function wrapHtml(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif;color:#0c1325">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #d8dce6">
<tr><td style="padding:28px 32px 8px;font-size:18px;font-weight:bold">Bitway FX <span style="color:#0891B2">Markets</span></td></tr>
<tr><td style="padding:8px 32px 0;font-size:20px;font-weight:bold">${esc(title)}</td></tr>
<tr><td style="padding:12px 32px 28px;font-size:15px;line-height:1.6;color:#4a5568">${bodyHtml}</td></tr>
</table>
<p style="font-size:12px;color:#7a8599;margin:16px 0 0">Bitway FX Markets will never ask for your password, seed phrase or private keys.</p>
</td></tr></table></body></html>`;
}

export function resetEmail({ email, link, minutes }) {
  const subject = 'Reset your Bitway FX Markets password';
  const text = [
    'Hello,',
    '',
    `We received a request to reset the password for your Bitway FX Markets account (${email}).`,
    '',
    `Set a new password here. The link works once, for ${minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`}:`,
    link,
    '',
    "If you didn't ask for this, ignore this email. Your password stays the same.",
    '',
    'Bitway FX Markets will never ask for your password, seed phrase or private keys.',
    '',
    `Bitway FX Markets support - ${SUPPORT_EMAIL}`,
  ].join('\n');
  const html = wrapHtml('Reset your password', `
<p style="margin:0 0 16px">We received a request to reset the password for your account (<strong>${esc(email)}</strong>).</p>
<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#0891B2;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">Set a new password</a></p>
<p style="margin:0 0 16px">The link works once, for ${minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`}. If the button doesn't work, copy this address into your browser:<br><span style="word-break:break-all;color:#0c1325">${esc(link)}</span></p>
<p style="margin:0">If you didn't ask for this, ignore this email. Your password stays the same.</p>`);
  return { subject, text, html };
}

export function passwordChangedEmail({ email }) {
  const subject = 'Your Bitway FX Markets password was changed';
  const text = [
    'Hello,',
    '',
    `The password for your Bitway FX Markets account (${email}) was just changed, and every device that was logged in has been logged out.`,
    '',
    "If you made this change, you don't need to do anything.",
    `If you didn't, contact us right away at ${SUPPORT_EMAIL}.`,
  ].join('\n');
  const html = wrapHtml('Your password was changed', `
<p style="margin:0 0 16px">The password for your account (<strong>${esc(email)}</strong>) was just changed, and every device that was logged in has been logged out.</p>
<p style="margin:0 0 16px">If you made this change, you don't need to do anything.</p>
<p style="margin:0">If you didn't, contact us right away at <a href="mailto:${esc(SUPPORT_EMAIL)}" style="color:#0891B2">${esc(SUPPORT_EMAIL)}</a>.</p>`);
  return { subject, text, html };
}
