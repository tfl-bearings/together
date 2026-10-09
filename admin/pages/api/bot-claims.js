import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';
import crypto from 'crypto';

// Review queue for "I subscribed to the bot before" claims, and the only place a free month is granted —
// either by approving a customer's claim, or by an admin granting it directly to a registered user.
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
const DAY_MS = 24 * 60 * 60 * 1000;
const unwrap = r => (r && typeof r === 'object' && 'value' in r && 'ok' in r ? r.value : r) || null;
const day = d => new Date(d).toISOString().slice(0, 10);
const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function accessOf(user, now) {
  const expiresAt = user?.aiSubscriptionExpiresAt ? new Date(user.aiSubscriptionExpiresAt) : null;
  return { active: !!(user?.aiSubscriptionActive && expiresAt && expiresAt > now), expiresAt: expiresAt ? expiresAt.toISOString() : null };
}

class GrantError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Grants 30 free days on the SAME subscription fields that subscribe.js, the renewal cron and the bot use.
// The free month is once per customer: freeMonthGrantedAt is the guard, checked atomically in the
// update itself. Extends from the later of now or an existing paid period — never shortens it.
async function grantFreeMonth(db, { walletAddress, claimId, adminEmail, now }) {
  const user = await db.collection('users').findOne({ walletAddress });
  if (!user) throw new GrantError(404, 'That customer account no longer exists.');
  if (user.freeMonthClaimId === claimId) return new Date(user.aiSubscriptionExpiresAt); // already applied
  if (user.freeMonthGrantedAt) throw new GrantError(409, `This customer already received their free month (${day(user.freeMonthGrantedAt)}).`);

  const current = user.aiSubscriptionExpiresAt ? new Date(user.aiSubscriptionExpiresAt) : null;
  const from = current && current > now ? current : now;
  const expiresAt = new Date(from.getTime() + FREE_DAYS * DAY_MS);

  // Recorded at $0 so revenue and referral commission stay truthful: nothing was actually paid.
  // Written BEFORE the grant (keyed by claimId, so never twice) and removed again if the grant doesn't happen.
  await db.collection('subscription_payments').updateOne(
    { claimId, freeMonth: true },
    { $setOnInsert: { walletAddress, amountUsdt: 0, periodStart: from, periodEnd: expiresAt, createdAt: now, auto: false, grantedBy: adminEmail } },
    { upsert: true }
  );
  const granted = await db.collection('users').updateOne(
    { walletAddress, freeMonthGrantedAt: { $exists: false } },
    { $set: { aiSubscriptionActive: true, aiSubscriptionExpiresAt: expiresAt, freeMonthGrantedAt: now, freeMonthClaimId: claimId, updatedAt: now } }
  );
  if (granted.modifiedCount !== 1) throw new GrantError(409, 'This customer already received their free month.');
  return expiresAt;
}

// Runs the grant for one claim record. If anything throws, re-read the user to learn whether the
// grant actually landed (e.g. the write succeeded but the reply was lost): if it did, it counts as
// granted; if not, the $0 payment row is removed so the caller can roll the claim back cleanly.
async function settleGrant(db, { walletAddress, claimId, recordId, adminEmail, now }) {
  try {
    const expiresAt = await grantFreeMonth(db, { walletAddress, claimId, adminEmail, now });
    await db.collection('bot_claims').updateOne({ _id: recordId }, { $set: { grantedUntil: expiresAt }, $unset: { grantError: '' } }).catch(() => {});
    return { expiresAt };
  } catch (e) {
    const user = await db.collection('users').findOne({ walletAddress }).catch(() => null);
    if (user?.freeMonthClaimId === claimId) {
      const expiresAt = new Date(user.aiSubscriptionExpiresAt);
      await db.collection('bot_claims').updateOne({ _id: recordId }, { $set: { grantedUntil: expiresAt } }).catch(() => {});
      return { expiresAt };
    }
    await db.collection('subscription_payments').deleteOne({ claimId, freeMonth: true }).catch(() => {});
    return { error: e };
  }
}

const failure = (res, e, fallback) => res.status(e.status || 500).json({ error: e.status ? e.message : fallback });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();
  const now = new Date();

  if (req.method === 'GET') {
    // Registered users for the "Add user" picker — only the fields the picker shows.
    if (req.query.view === 'users') {
      const q = String(req.query.q || '').trim().slice(0, 100);
      const filter = q ? { $or: [
        { email: { $regex: escapeRegex(q), $options: 'i' } },
        { walletAddress: { $regex: escapeRegex(q), $options: 'i' } },
      ] } : {};
      const [users, total] = await Promise.all([
        db.collection('users').find(filter)
          .project({ walletAddress: 1, email: 1, createdAt: 1, aiSubscriptionActive: 1, aiSubscriptionExpiresAt: 1, freeMonthGrantedAt: 1 })
          .sort({ createdAt: -1 }).limit(50).toArray(),
        db.collection('users').countDocuments(filter),
      ]);
      return res.status(200).json({
        total,
        users: users.map(u => ({
          walletAddress: u.walletAddress, email: u.email || null, createdAt: u.createdAt || null,
          access: accessOf(u, now), freeMonthGrantedAt: u.freeMonthGrantedAt || null,
        })),
      });
    }

    // The proof image is never included in the list — only when you explicitly open one.
    const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
    const claims = await db.collection('bot_claims')
      .find({ status })
      .project({ proofImageEncrypted: 0 })
      .sort({ submittedAt: 1 })
      .limit(200)
      .toArray();
    // Current AlgoBot access for each listed customer, so the admin sees the live status.
    const owners = await db.collection('users')
      .find({ walletAddress: { $in: [...new Set(claims.map(c => c.walletAddress))] } })
      .project({ walletAddress: 1, aiSubscriptionActive: 1, aiSubscriptionExpiresAt: 1 })
      .toArray();
    const ownerOf = Object.fromEntries(owners.map(u => [u.walletAddress, u]));
    const counts = {
      pending: await db.collection('bot_claims').countDocuments({ status: 'pending' }),
      approved: await db.collection('bot_claims').countDocuments({ status: 'approved' }),
      rejected: await db.collection('bot_claims').countDocuments({ status: 'rejected' }),
    };
    return res.status(200).json({ claims: claims.map(c => ({ ...c, access: accessOf(ownerOf[c.walletAddress], now) })), counts });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { action, claimId, reason } = req.body || {};

  // Admin grants a free month directly to a registered user (no claim from the customer needed).
  if (action === 'grant') {
    const { walletAddress, confirmExtend } = req.body;
    if (typeof walletAddress !== 'string' || !walletAddress.trim()) return res.status(400).json({ error: 'Choose a user.' });
    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'That customer account no longer exists.' });
    if (user.freeMonthGrantedAt) {
      return res.status(409).json({ error: `${user.email || 'This customer'} already received their free month (${day(user.freeMonthGrantedAt)}).` });
    }
    const access = accessOf(user, now);
    if (access.active && confirmExtend !== true) {
      // Never change an existing subscription by accident: the admin has to confirm adding to it.
      return res.status(409).json({
        code: 'ACTIVE_SUBSCRIPTION', expiresAt: access.expiresAt,
        error: `${user.email || 'This customer'} already has AlgoBot until ${day(access.expiresAt)}. Confirm to add the free month on top.`,
      });
    }

    // Reuse the claim record: resolve their pending claim if they sent one, else record an admin grant.
    const claims = db.collection('bot_claims');
    const pending = unwrap(await claims.findOneAndUpdate(
      { walletAddress, status: 'pending' },
      { $set: { status: 'approved', reviewedBy: session.email, reviewedAt: now, grantSource: 'admin' } },
      { returnDocument: 'before' }));
    let recordId = pending?._id;
    if (!recordId) {
      recordId = (await claims.insertOne({
        walletAddress, email: user.email || null, status: 'approved', source: 'admin_grant',
        submittedAt: now, reviewedBy: session.email, reviewedAt: now,
      })).insertedId;
    }

    const { expiresAt, error } = await settleGrant(db, { walletAddress, claimId: String(recordId), recordId, adminEmail: session.email, now });
    if (error) {
      console.error('[bot-claims grant]', walletAddress, error.message);
      // Undo the claim-side change so nothing shows as granted that wasn't.
      if (pending) await claims.updateOne({ _id: recordId }, { $set: { status: 'pending' }, $unset: { reviewedBy: '', reviewedAt: '', grantSource: '' } }).catch(() => {});
      else await claims.deleteOne({ _id: recordId }).catch(() => {});
      return failure(res, error, 'Could not grant the free month right now. Nothing was changed — please try again.');
    }

    await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'bot_free_month_grant', walletAddress, claimId: String(recordId), grantedUntil: expiresAt, extendedExisting: access.active, timestamp: now }).catch(() => {});
    return res.status(200).json({ success: true, message: `Free month granted to ${user.email || walletAddress} until ${day(expiresAt)}.`, expiresAt });
  }

  if (typeof claimId !== 'string' || !/^[0-9a-f]{24}$/i.test(claimId)) return res.status(400).json({ error: 'Invalid claim.' });
  const _id = new ObjectId(claimId);
  const claim = await db.collection('bot_claims').findOne({ _id });
  if (!claim) return res.status(404).json({ error: 'Claim not found.' });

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

    const { expiresAt, error } = await settleGrant(db, { walletAddress: claim.walletAddress, claimId, recordId: _id, adminEmail: session.email, now });
    if (error) {
      console.error('[bot-claims approve]', claimId, error.message);
      // Put the claim back so it can be handled again. A retry is safe: the
      // grant is guarded by freeMonthGrantedAt.
      await db.collection('bot_claims').updateOne(
        { _id }, { $set: { status: 'pending', grantError: error.message }, $unset: { reviewedBy: '', reviewedAt: '' } }).catch(() => {});
      return failure(res, error, 'Could not grant the free month right now. The claim is back in the queue — please try again.');
    }

    await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'bot_claim_approve', walletAddress: claim.walletAddress, claimId, grantedUntil: expiresAt, timestamp: now }).catch(() => {});
    return res.status(200).json({ success: true, message: `Free month granted until ${day(expiresAt)}.`, expiresAt });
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
