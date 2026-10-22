import { connectToDatabase } from '../../../lib/mongodb';
import { isRateLimited } from '../../../lib/security';
import { mailConfigured, sendMail, isMailableAddress } from '../../../lib/mailer';
import { SUPPORT_EMAIL } from '../../../lib/siteInfo';
import {
  RESET_TTL_MINUTES, RESET_MAX_PER_HOUR, newResetToken, hashResetToken, resetLink, resetEmail, clientIp, logSecurityEvent,
} from '../../../lib/passwordReset';

// POST { email } -> emails a one-time reset link when an email + password
// account uses that address. The answer is the same whether or not one does.
const SENT = `If an account uses that email, we've sent it a link to reset the password. The link works for ${RESET_TTL_MINUTES} minutes; check your spam folder if it doesn't arrive.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'no-store');
  if (isRateLimited(req, res, 'pw-reset-request', 5)) return;

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  // Checked before looking anything up, so it says nothing about the account.
  if (!mailConfigured()) {
    return res.status(503).json({
      error: `Password reset by email isn't available yet. Email ${SUPPORT_EMAIL} from the address you signed up with and we'll help you reset it.`,
      mailUnavailable: true,
    });
  }

  try {
    const { db } = await connectToDatabase();
    const resets = db.collection('password_resets');
    const user = await db.collection('users').findOne(
      { email },
      { projection: { walletAddress: 1, email: 1, passwordHash: 1, banned: 1 } },
    );

    // Email + password accounts only: wallet sign-in accounts have no password.
    if (!user || !user.passwordHash || user.banned || !isMailableAddress(user.email)) {
      return res.status(200).json({ success: true, message: SENT });
    }

    const now = new Date();
    const recent = await resets.countDocuments({
      walletAddress: user.walletAddress, requestedBy: 'self', createdAt: { $gt: new Date(now.getTime() - 3600e3) },
    });
    if (recent >= RESET_MAX_PER_HOUR) {
      await logSecurityEvent(db, 'password_reset_throttled', user, req);
      return res.status(200).json({ success: true, message: SENT });
    }

    const token = newResetToken();
    const { insertedId } = await resets.insertOne({
      walletAddress: user.walletAddress,
      email: user.email,
      tokenHash: hashResetToken(token),
      requestedBy: 'self',
      requestIp: clientIp(req),
      createdAt: now,
      expiresAt: new Date(now.getTime() + RESET_TTL_MINUTES * 60e3),
      usedAt: null,
    });

    try {
      await sendMail({ to: user.email, ...resetEmail({ email: user.email, link: resetLink(token), minutes: RESET_TTL_MINUTES }) });
    } catch (e) {
      // Not delivered: drop the link (so it doesn't count against the hourly
      // limit) and say so, rather than claiming an email was sent.
      await resets.deleteOne({ _id: insertedId }).catch(() => {});
      console.error('[password-reset] send failed:', e.message);
      return res.status(502).json({ error: "We couldn't send the email right now. Please try again in a few minutes." });
    }

    // Delivered: links issued before this one stop working. Only older ones,
    // so two requests at the same moment can't cancel each other.
    await resets.updateMany(
      { walletAddress: user.walletAddress, usedAt: null, createdAt: { $lt: now } },
      { $set: { usedAt: now, voidedReason: 'superseded' } },
    );
    await logSecurityEvent(db, 'password_reset_requested', user, req);
    return res.status(200).json({ success: true, message: SENT });
  } catch (e) {
    console.error('[password-reset/request]', e.message);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
