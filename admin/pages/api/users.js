import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';
import crypto from 'crypto';

// Password reset links made by support. Same collection and token format as
// otc/lib/passwordReset.js (the site consumes them at /reset-password); the
// admin app can't import from otc, so keep the two in step.
const ADMIN_RESET_TTL_HOURS = 24;
const configuredSite = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
const SITE_URL = /^https:\/\/[a-z0-9.-]+$/i.test(configuredSite) ? configuredSite : 'https://www.bitwayfxmarkets.com';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    const { search = '', page = 1, limit = 20 } = req.query;
    const query = search ? {
      $or: [
        { walletAddress: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ]
    } : {};

    const [users, total] = await Promise.all([
      db.collection('users').find(query)
        .project({ passwordHash: 0, passwordSalt: 0 }) // never send hashes to the browser, even for an authorized admin
        .sort({ createdAt: -1 }).skip((page-1)*limit).limit(parseInt(limit)).toArray(),
      db.collection('users').countDocuments(query),
    ]);

    // Attach open trade count to each user
    const walletsInPage = users.map(u => u.walletAddress);
    const tradeCounts = await db.collection('trades').aggregate([
      { $match: { walletAddress: { $in: walletsInPage }, status: 'open' } },
      { $group: { _id: '$walletAddress', count: { $sum: 1 } } },
    ]).toArray();
    const tradeMap = Object.fromEntries(tradeCounts.map(t => [t._id, t.count]));

    return res.status(200).json({
      users: users.map(u => ({ ...u, openTrades: tradeMap[u.walletAddress] || 0 })),
      total,
    });
  }

  if (req.method === 'POST') {
    const { action, walletAddress, amount, reason, depositId, withdrawalId, message } = req.body;
    if (!action || !walletAddress) return res.status(400).json({ error: 'action and walletAddress required' });

    const log = { adminEmail: session.email, action, walletAddress, reason: reason || '', timestamp: new Date() };

    try {
      switch (action) {
        case 'freeze_account':
          await db.collection('users').updateOne({ walletAddress }, { $set: { frozen: true, tradingFrozen: true, withdrawalFrozen: true, updatedAt: new Date() } });
          break;

        case 'unfreeze_account':
          await db.collection('users').updateOne({ walletAddress }, { $set: { frozen: false, tradingFrozen: false, withdrawalFrozen: false, updatedAt: new Date() } });
          break;

        case 'ban_user':
          // Distinct from freeze — freeze is a temporary hold (e.g. suspicious activity pending review),
          // ban is a permanent consequence for a confirmed ToS violation. Blocks trading and withdrawal,
          // same as freeze mechanically, but tracked/labeled separately so the two aren't confused later.
          await db.collection('users').updateOne(
            { walletAddress },
            { $set: { banned: true, bannedAt: new Date(), bannedReason: reason || '', tradingFrozen: true, withdrawalFrozen: true, updatedAt: new Date() } }
          );
          break;

        case 'unban_user':
          await db.collection('users').updateOne(
            { walletAddress },
            { $set: { banned: false, tradingFrozen: false, withdrawalFrozen: false, updatedAt: new Date() } }
          );
          break;

        case 'revoke_algobot':
          // Immediate kill switch — stops trading right now (botRunning) and
          // ends the subscription itself (aiSubscriptionActive), regardless
          // of how much time was left on it. Does not touch balanceUsdt —
          // this revokes access, it's not a refund decision.
          await db.collection('users').updateOne(
            { walletAddress },
            { $set: { aiSubscriptionActive: false, botRunning: false, updatedAt: new Date() } }
          );
          break;

        case 'freeze_trading':
          await db.collection('users').updateOne({ walletAddress }, { $set: { tradingFrozen: true, updatedAt: new Date() } });
          break;

        case 'freeze_withdrawal':
          await db.collection('users').updateOne({ walletAddress }, { $set: { withdrawalFrozen: true, updatedAt: new Date() } });
          break;

        case 'adjust_balance': {
          const adj = parseFloat(amount);
          if (isNaN(adj)) return res.status(400).json({ error: 'Invalid amount' });
          await db.collection('users').updateOne({ walletAddress }, { $inc: { balanceUsdt: adj }, $set: { updatedAt: new Date() } });
          log.amount = adj;
          break;
        }

        case 'force_close_all_trades': {
          const openTrades = await db.collection('trades').find({ walletAddress, status: 'open' }).toArray();
          let totalReturn = 0;
          for (const trade of openTrades) {
            // Close at entry price (neutral). Only refund margin for trades THIS
            // call actually flipped, so a concurrent user/cron close isn't paid twice.
            const flip = await db.collection('trades').updateOne(
              { _id: trade._id, status: 'open' },
              { $set: { status: 'closed', exitPrice: trade.entryPrice, pnl: 0, closedAt: new Date(), closeReason: 'admin_force_close', updatedAt: new Date() } }
            );
            if (flip.modifiedCount === 1) totalReturn += trade.amount;
          }
          await db.collection('users').updateOne({ walletAddress }, { $inc: { balanceUsdt: totalReturn }, $set: { updatedAt: new Date() } });
          log.tradesCount = openTrades.length;
          log.totalReturn = totalReturn;
          break;
        }

        case 'approve_kyc':
          await db.collection('users').updateOne({ walletAddress }, { $set: { kycStatus: 'approved', kycApprovedBy: session.email, kycApprovedAt: new Date(), updatedAt: new Date() } });
          break;

        case 'reject_kyc':
          await db.collection('users').updateOne({ walletAddress }, { $set: { kycStatus: 'rejected', updatedAt: new Date() } });
          break;

        case 'send_notification':
          await db.collection('notifications').insertOne({
            walletAddress, message, sentBy: session.email,
            read: false, createdAt: new Date(),
          });
          break;

        case 'approve_deposit': {
          if (!depositId) return res.status(400).json({ error: 'depositId required' });
          const deposit = await db.collection('deposits').findOne({ _id: new ObjectId(depositId) });
          if (!deposit) return res.status(404).json({ error: 'Deposit not found' });
          // Atomic transition — credit the balance exactly once even if two
          // approvals race or the deposit was already approved.
          const depUpd = await db.collection('deposits').updateOne(
            { _id: new ObjectId(depositId), status: { $ne: 'approved' } },
            { $set: { status: 'approved', approvedBy: session.email, approvedAt: new Date(), updatedAt: new Date() } }
          );
          if (depUpd.modifiedCount !== 1) return res.status(400).json({ error: 'Deposit is already approved.' });
          await db.collection('users').updateOne(
            { walletAddress: deposit.walletAddress },
            { $inc: { balanceUsdt: deposit.amountUsdt }, $set: { updatedAt: new Date() } }
          );
          log.depositId = depositId;
          log.amount = deposit.amountUsdt;
          break;
        }

        case 'reject_deposit': {
          if (!depositId) return res.status(400).json({ error: 'depositId required' });
          const deposit = await db.collection('deposits').findOne({ _id: new ObjectId(depositId) });
          if (!deposit) return res.status(404).json({ error: 'Deposit not found' });
          if (deposit.status === 'approved') return res.status(400).json({ error: 'Already approved — cannot reject a completed deposit. Use a balance adjustment instead if this needs reversing.' });
          if (deposit.status === 'rejected') return res.status(400).json({ error: 'Already rejected' });
          // No balance change — an unapproved deposit never credited anything,
          // so rejecting it just closes the review with a reason on record.
          await db.collection('deposits').updateOne(
            { _id: new ObjectId(depositId) },
            { $set: { status: 'rejected', rejectedBy: session.email, rejectedAt: new Date(), rejectionReason: reason || '', updatedAt: new Date() } }
          );
          log.depositId = depositId;
          log.reason = reason || '';
          break;
        }

        case 'complete_withdrawal': {
          if (!withdrawalId) return res.status(400).json({ error: 'withdrawalId required' });
          // Only a still-pending withdrawal can be marked completed.
          const wUpd = await db.collection('withdrawals').updateOne(
            { _id: new ObjectId(withdrawalId), status: 'pending' },
            { $set: { status: 'completed', completedBy: session.email, completedAt: new Date(), updatedAt: new Date() } }
          );
          if (wUpd.modifiedCount !== 1) return res.status(400).json({ error: 'Withdrawal is not pending (already completed or rejected).' });
          log.withdrawalId = withdrawalId;
          break;
        }

        case 'reject_withdrawal': {
          if (!withdrawalId) return res.status(400).json({ error: 'withdrawalId required' });
          const withdrawal = await db.collection('withdrawals').findOne({ _id: new ObjectId(withdrawalId) });
          if (!withdrawal) return res.status(404).json({ error: 'Withdrawal not found' });
          // Atomic pending -> rejected; refund ONLY if this call flipped it, so a
          // double-reject (or rejecting an already-paid withdrawal) can't refund twice.
          const wUpd = await db.collection('withdrawals').updateOne(
            { _id: new ObjectId(withdrawalId), status: 'pending' },
            { $set: { status: 'rejected', rejectedBy: session.email, rejectedAt: new Date(), updatedAt: new Date() } }
          );
          if (wUpd.modifiedCount !== 1) return res.status(400).json({ error: 'Withdrawal is not pending (already completed or rejected).' });
          await db.collection('users').updateOne(
            { walletAddress: withdrawal.walletAddress },
            { $inc: { balanceUsdt: withdrawal.totalDeducted }, $set: { updatedAt: new Date() } }
          );
          log.amount = withdrawal.totalDeducted;
          break;
        }

        case 'create_password_reset': {
          // A one-time link for a customer who asked support to reset their
          // password. Only its hash is stored, it is never logged, and it is
          // shown to the admin once.
          const user = await db.collection('users').findOne({ walletAddress }, { projection: { email: 1, passwordHash: 1 } });
          if (!user) return res.status(404).json({ error: 'User not found' });
          if (!user.email || !user.passwordHash) return res.status(400).json({ error: 'This account signs in with a wallet and has no password to reset.' });
          const now = new Date();
          const token = crypto.randomBytes(32).toString('base64url');
          const expiresAt = new Date(now.getTime() + ADMIN_RESET_TTL_HOURS * 3600e3);
          await db.collection('password_resets').insertOne({
            walletAddress, email: user.email,
            tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
            requestedBy: `admin:${session.email}`, createdAt: now, expiresAt, usedAt: null,
          });
          // Older links stop working, so only the newest one is ever valid.
          await db.collection('password_resets').updateMany(
            { walletAddress, usedAt: null, createdAt: { $lt: now } },
            { $set: { usedAt: now, voidedReason: 'superseded' } },
          );
          await db.collection('admin_logs').insertOne({ ...log, reason: 'password reset link created (link itself not logged)' }).catch(() => {});
          return res.status(200).json({ success: true, action, url: `${SITE_URL}/reset-password#token=${token}`, email: user.email, expiresAt });
        }

        default:
          return res.status(400).json({ error: `Unknown action: ${action}` });
      }

      await db.collection('admin_logs').insertOne(log).catch(() => {});
      return res.status(200).json({ success: true, action });

    } catch (e) {
      console.error('[admin/users]', e);
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
