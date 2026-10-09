import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';
import crypto from 'crypto';

// Review queue for "I subscribed to the bot before" claims, and the only place a free month is granted.
//
// Inlined decrypt (same pattern as kyc.js): must mirror otc/lib/security.js encrypt(), and
// ENCRYPTION_KEY must be the SAME value on the otc and admin projects.
function getEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 32) throw new Error('ENCRYPTION_KEY env var is missing or too short (32+ chars required).');
  return key;
}
function decrypt(encryptedData) {
  const [ivHex, authTagHex, encryptedHex] = String(encryptedData).split(':');
  const key = crypto.createHash('sha256').update(getEncryptionKey()).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString('utf8');
}

const FREE_DAYS = 30;
const unwrap = r => (r && typeof r === 'object' && 'value' in r && 'ok' in r ? r.value : r) || null;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    // The proof image is never included in the list — only when you explicitly open one.
    const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
    const claims = await db.collection('bot_claims')
      .find({ status })
      .project({ proofImageEncrypted: 0 })
      .sort({ submittedAt: 1 })
      .limit(200)
      .toArray();
    const counts = {
      pending: await db.collection('bot_claims').countDocuments({ status: 'pending' }),
      approved: await db.collection('bot_claims').countDocuments({ status: 'approved' }),
      rejected: await db.collection('bot_claims').countDocuments({ status: 'rejected' }),
    };
    return res.status(200).json({ claims, counts });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { action, claimId, reason } = req.body || {};
  if (typeof claimId !== 'string' || !/^[0-9a-f]{24}$/i.test(claimId)) return res.status(400).json({ error: 'Invalid claim.' });
  const _id = new ObjectId(claimId);
  const claim = await db.collection('bot_claims').findOne({ _id });
  if (!claim) return res.status(404).json({ error: 'Claim not found.' });
  const now = new Date();

  if (action === 'view') {
    let image;
    try { image = decrypt(claim.proofImageEncrypted); }
    catch (e) {
      console.error('[bot-claims view] decrypt failed for', claimId, ':', e.message);
      return res.status(500).json({ error: 'Could not open this screenshot. If it was sent before ENCRYPTION_KEY was set to its current value, it cannot be recovered and the customer needs to send it again.' });
    }
    await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'bot_claim_view_proof', walletAddress: claim.walletAddress, claimId, timestamp: now }).catch(() => {});
    return res.status(200).json({ proofImageBase64: image, solanaAddress: claim.solanaAddress, txHash: claim.txHash, email: claim.email, walletAddress: claim.walletAddress, note: claim.note || '' });
  }

  if (action === 'approve') {
    // Claim the row first, so a double-click (or two admins) can only grant the free month once.
    const won = unwrap(await db.collection('bot_claims').findOneAndUpdate(
      { _id, status: 'pending' },
      { $set: { status: 'approved', reviewedBy: session.email, reviewedAt: now } },
      { returnDocument: 'before' }));
    if (!won) return res.status(409).json({ error: 'This claim has already been handled.' });

    const putBack = (why) => db.collection('bot_claims').updateOne(
      { _id }, { $set: { status: 'pending', grantError: why }, $unset: { reviewedBy: '', reviewedAt: '' } });

    let expiresAt;
    try {
      const user = await db.collection('users').findOne({ walletAddress: claim.walletAddress });
      if (!user) {
        await putBack('account not found');
        return res.status(404).json({ error: 'That customer account no longer exists.' });
      }

      if (user.freeMonthClaimId === claimId) {
        // An earlier attempt already extended the subscription, then failed on a later
        // step and put the claim back. Finish recording it; never add a second month.
        expiresAt = new Date(user.aiSubscriptionExpiresAt);
      } else {
        // Extend from whichever is later: now, or an existing paid period (never shorten what they already have).
        const current = user.aiSubscriptionExpiresAt ? new Date(user.aiSubscriptionExpiresAt) : null;
        const from = current && current > now ? current : now;
        expiresAt = new Date(from.getTime() + FREE_DAYS * 24 * 60 * 60 * 1000);
        // Tagged with the claim id, so this extension can only ever be applied once per claim.
        const granted = await db.collection('users').updateOne(
          { walletAddress: claim.walletAddress, freeMonthClaimId: { $ne: claimId } },
          { $set: { aiSubscriptionActive: true, aiSubscriptionExpiresAt: expiresAt, freeMonthGrantedAt: now, freeMonthClaimId: claimId, updatedAt: now } }
        );
        if (granted.modifiedCount !== 1) throw new Error('subscription was not updated');
      }

      // Recorded at $0 so revenue and referral commission stay truthful: nothing was actually paid.
      // Keyed by claimId (upsert) so a retry can't write a second record.
      await db.collection('subscription_payments').updateOne(
        { claimId, freeMonth: true },
        { $setOnInsert: {
          walletAddress: claim.walletAddress, amountUsdt: 0, periodStart: new Date(expiresAt.getTime() - FREE_DAYS * 24 * 60 * 60 * 1000),
          periodEnd: expiresAt, createdAt: now, auto: false, grantedBy: session.email,
        } },
        { upsert: true }
      );
      await db.collection('bot_claims').updateOne({ _id }, { $set: { grantedUntil: expiresAt }, $unset: { grantError: '' } });
    } catch (e) {
      console.error('[bot-claims approve]', claimId, e.message);
      // Put the claim back so it can be approved again. A retry is safe: the
      // subscription step above is guarded by freeMonthClaimId.
      await putBack(`grant failed: ${e.message}`).catch(() => {});
      return res.status(500).json({ error: 'Could not grant the free month right now. The claim is back in the queue — please try again.' });
    }

    await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'bot_claim_approve', walletAddress: claim.walletAddress, claimId, grantedUntil: expiresAt, timestamp: now }).catch(() => {});
    return res.status(200).json({ success: true, message: `Free month granted until ${expiresAt.toISOString().slice(0, 10)}.`, expiresAt });
  }

  if (action === 'reject') {
    const why = String(reason || '').trim().slice(0, 300);
    if (why.length < 3) return res.status(400).json({ error: 'Please type a short reason.' });
    const won = unwrap(await db.collection('bot_claims').findOneAndUpdate(
      { _id, status: 'pending' },
      { $set: { status: 'rejected', reviewedBy: session.email, reviewedAt: now, rejectionReason: why } },
      { returnDocument: 'before' }));
    if (!won) return res.status(409).json({ error: 'This claim has already been handled.' });
    await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'bot_claim_reject', walletAddress: claim.walletAddress, claimId, reason: why, timestamp: now }).catch(() => {});
    return res.status(200).json({ success: true, message: 'Claim rejected. Nothing was granted.' });
  }

  return res.status(400).json({ error: 'Unknown action.' });
}
