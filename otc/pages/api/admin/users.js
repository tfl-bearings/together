import { connectToDatabase } from '../../../lib/mongodb';
import { validateAdminToken } from '../../../lib/security';
import { getFreshExecutionPrice, applySpread, positionPnl, spreadPercentFor } from '../../../lib/prices';
import { getConfig } from '../../../lib/platformConfig';
import { closeInternalTrade } from '../../../lib/settleTrade';

export default async function handler(req, res) {
  try {
    const { db } = await connectToDatabase();
    const admin = await validateAdminToken(req, db);
    if (!admin) return res.status(401).json({ error: 'Unauthorized' });

    // GET — list all users
    if (req.method === 'GET') {
      const { search, page = 1 } = req.query;
      const query = search
        ? { walletAddress: { $regex: search, $options: 'i' } }
        : {};

      const users = await db.collection('users')
        .find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * 50)
        .limit(50)
        .toArray();

      const total = await db.collection('users').countDocuments(query);

      return res.status(200).json({ users, total });
    }

    if (req.method === 'POST') {
      const { action, walletAddress, amount, reason, note } = req.body;
      if (!walletAddress || !action)
        return res.status(400).json({ error: 'walletAddress and action required' });

      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found' });

      const logEntry = {
        adminEmail: admin.email,
        walletAddress,
        action,
        reason: reason || '',
        note: note || '',
        timestamp: new Date(),
      };

      switch (action) {

        case 'freeze_account':
          await db.collection('users').updateOne({ walletAddress }, { $set: { frozen: true, updatedAt: new Date() } });
          break;

        case 'unfreeze_account':
          await db.collection('users').updateOne({ walletAddress }, { $set: { frozen: false, tradingFrozen: false, withdrawalFrozen: false, updatedAt: new Date() } });
          break;

        case 'freeze_trading':
          await db.collection('users').updateOne({ walletAddress }, { $set: { tradingFrozen: true, updatedAt: new Date() } });
          break;

        case 'freeze_withdrawal':
          await db.collection('users').updateOne({ walletAddress }, { $set: { withdrawalFrozen: true, updatedAt: new Date() } });
          break;

        case 'adjust_balance':
          if (amount === undefined) return res.status(400).json({ error: 'amount required for balance adjustment' });
          const adj = parseFloat(amount);
          if (isNaN(adj)) return res.status(400).json({ error: 'Invalid amount' });
          await db.collection('users').updateOne({ walletAddress }, { $inc: { balanceUsdt: adj }, $set: { updatedAt: new Date() } });
          logEntry.amount = adj;
          break;

        case 'approve_deposit': {
          const { depositId } = req.body;
          if (!depositId) return res.status(400).json({ error: 'depositId required' });
          const { ObjectId } = await import('mongodb');
          const deposit = await db.collection('deposits').findOne({ _id: new ObjectId(depositId) });
          if (!deposit) return res.status(404).json({ error: 'Deposit not found' });

          // Atomic transition to approved — credit the balance exactly once even
          // if two approvals race or the deposit was already approved.
          const depUpd = await db.collection('deposits').updateOne(
            { _id: new ObjectId(depositId), status: { $ne: 'approved' } },
            { $set: { status: 'approved', approvedBy: admin.email, approvedAt: new Date(), updatedAt: new Date() } }
          );
          if (depUpd.modifiedCount !== 1) return res.status(400).json({ error: 'Deposit is already approved.' });
          await db.collection('users').updateOne(
            { walletAddress: deposit.walletAddress },
            { $inc: { balanceUsdt: deposit.amountUsdt }, $set: { updatedAt: new Date() } }
          );
          logEntry.depositId = depositId;
          logEntry.amount = deposit.amountUsdt;
          break;
        }

        case 'complete_withdrawal': {
          const { withdrawalId } = req.body;
          if (!withdrawalId) return res.status(400).json({ error: 'withdrawalId required' });
          const { ObjectId } = await import('mongodb');
          // Only a still-pending withdrawal can be marked completed.
          const wUpd = await db.collection('withdrawals').updateOne(
            { _id: new ObjectId(withdrawalId), status: 'pending' },
            { $set: { status: 'completed', completedBy: admin.email, completedAt: new Date(), updatedAt: new Date() } }
          );
          if (wUpd.modifiedCount !== 1) return res.status(400).json({ error: 'Withdrawal is not pending (already completed or rejected).' });
          logEntry.withdrawalId = withdrawalId;
          break;
        }

        case 'force_close_all_trades': {
          // Close all open trades for this user at the current market price.
          // Each close goes through the shared atomic settler (fresh price,
          // configured spread, settled exactly once) so this admin path can't
          // double-pay or use a stale/hardcoded spread. A trade with no live
          // price is left open and reported rather than closed at a made-up one.
          const openTrades = await db.collection('trades').find({ walletAddress, status: 'open' }).toArray();
          const spreads = await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd']);
          let totalReturn = 0;
          const skippedNoPrice = [];

          for (const trade of openTrades) {
            const marketPrice = await getFreshExecutionPrice(db, trade.symbol);
            if (!marketPrice) { skippedNoPrice.push(String(trade._id)); continue; }
            const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
            const exitPrice = applySpread(marketPrice, closeDirection, spreadPercentFor(trade.symbol, spreads, marketPrice));
            const pnl = positionPnl(trade, exitPrice);
            const r = await closeInternalTrade({
              db, collection: 'trades', trade, exitPrice, pnl,
              marketPrice, closeReason: 'admin_force_close',
            });
            if (r.closed) totalReturn += r.credited;
          }
          logEntry.skippedNoPrice = skippedNoPrice;

          await db.collection('users').updateOne(
            { walletAddress },
            { $set: { updatedAt: new Date() } }
          );
          logEntry.tradesCount = openTrades.length;
          logEntry.totalReturn = totalReturn;
          break;
        }

        case 'request_kyc':
          await db.collection('users').updateOne({ walletAddress }, { $set: { kycRequested: true, kycRequestedAt: new Date(), updatedAt: new Date() } });
          break;

        case 'approve_kyc':
          await db.collection('users').updateOne({ walletAddress }, { $set: { kycStatus: 'approved', kycApprovedBy: admin.email, kycApprovedAt: new Date(), updatedAt: new Date() } });
          break;

        case 'reject_kyc':
          await db.collection('users').updateOne({ walletAddress }, { $set: { kycStatus: 'rejected', kycRejectedBy: admin.email, kycRejectedAt: new Date(), updatedAt: new Date() } });
          break;

        default:
          return res.status(400).json({ error: `Unknown action: ${action}` });
      }

      // Log every admin action
      await db.collection('admin_logs').insertOne(logEntry).catch(() => {});

      return res.status(200).json({ success: true, action });
    }

    return res.status(405).json({ error: 'Method not allowed' });

  } catch (e) {
    console.error('[admin/users]', e);
    return res.status(500).json({ error: e.message });
  }
}
