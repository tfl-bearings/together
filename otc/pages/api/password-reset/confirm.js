import { connectToDatabase } from '../../../lib/mongodb';
import { isRateLimited } from '../../../lib/security';
import { hashPassword } from '../../../lib/userAuth';
import { inTransaction } from '../../../lib/txn';
import { mailConfigured, sendMail, isMailableAddress } from '../../../lib/mailer';
import {
  hashResetToken, isWellFormedToken, passwordProblem, passwordChangedEmail, clientIp, logSecurityEvent,
} from '../../../lib/passwordReset';

// POST { token, password } -> sets a new password using a reset link.
// One transaction: the link is used up, the password changes, every other
// outstanding link is cancelled and every session for the account is ended.
const INVALID = 'This reset link is invalid, has expired or was already used. Please request a new one.';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'no-store');
  if (isRateLimited(req, res, 'pw-reset-confirm', 10)) return;

  const { token, password } = req.body || {};
  if (!isWellFormedToken(token)) return res.status(400).json({ error: INVALID, invalidToken: true });
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });

  try {
    const { db } = await connectToDatabase();
    const tokenHash = hashResetToken(token);
    const { hash, salt } = hashPassword(password);   // slow by design: done before the transaction
    const now = new Date();
    const ip = clientIp(req);

    const result = await inTransaction(async (session) => {
      const resets = db.collection('password_resets');
      const link = await resets.findOneAndUpdate(
        { tokenHash, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now, usedIp: ip } },
        { session, returnDocument: 'after' },
      );
      if (!link) return null;

      const users = db.collection('users');
      const user = await users.findOne({ walletAddress: link.walletAddress }, { session, projection: { walletAddress: 1, email: 1, passwordHash: 1 } });
      if (!user || !user.passwordHash) return null;

      await users.updateOne(
        { walletAddress: user.walletAddress },
        { $set: { passwordHash: hash, passwordSalt: salt, passwordChangedAt: now, updatedAt: now } },
        { session },
      );
      await resets.updateMany(
        { walletAddress: user.walletAddress, usedAt: null },
        { $set: { usedAt: now, voidedReason: 'password_changed' } },
        { session },
      );
      const ended = await db.collection('user_sessions').deleteMany({ walletAddress: user.walletAddress }, { session });
      return { user, sessionsEnded: ended.deletedCount, via: link.requestedBy };
    });

    if (!result) return res.status(400).json({ error: INVALID, invalidToken: true });

    // This browser's session, if it had one, was deleted with the rest.
    res.setHeader('Set-Cookie', 'session=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0');
    await logSecurityEvent(db, 'password_reset_completed', result.user, req, { sessionsEnded: result.sessionsEnded, via: result.via });
    if (mailConfigured() && isMailableAddress(result.user.email)) {
      await sendMail({ to: result.user.email, ...passwordChangedEmail({ email: result.user.email }) })
        .catch(e => console.error('[password-reset] change notice failed:', e.message));
    }
    return res.status(200).json({ success: true });
  } catch (e) {
    console.error('[password-reset/confirm]', e.message);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
