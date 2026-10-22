import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { getAdminExecutionPrice } from '../../lib/executionPrice';
import { isLotSymbol, tradePnl } from '../../lib/lotPnl';
import { closeTradeAndSettle } from '../../lib/settle';
import { ObjectId } from 'mongodb';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db, client } = await connectToDatabase();

  if (req.method === 'GET') {
    const { status = 'open', symbol, page = 1, limit = 50 } = req.query;
    const query = { status };
    if (symbol) query.symbol = symbol;

    const [trades, total] = await Promise.all([
      db.collection('trades').find(query).sort({ openedAt: -1 }).skip((page-1)*limit).limit(parseInt(limit)).toArray(),
      db.collection('trades').countDocuments(query),
    ]);

    return res.status(200).json({ trades, total });
  }

  if (req.method === 'POST') {
    const { action, tradeId } = req.body;
    if (!action || !tradeId) return res.status(400).json({ error: 'action and tradeId required' });

    if (action === 'force_close') {
      const trade = await db.collection('trades').findOne({ _id: new ObjectId(tradeId), status: 'open' });
      if (!trade) return res.status(404).json({ error: 'Trade not found or already closed' });

      // Close at entry price — neutral (no win/loss). Conditional on status:'open'
      // so a user close or the stop-loss cron settling the same trade at the same
      // moment can't also have its margin refunded here.
      const flip = await db.collection('trades').updateOne(
        { _id: trade._id, status: 'open' },
        { $set: { status: 'closed', exitPrice: trade.entryPrice, pnl: 0, closedAt: new Date(), closeReason: 'admin_force_close', updatedAt: new Date() } }
      );
      if (flip.modifiedCount !== 1) return res.status(409).json({ error: 'Trade was already closed.' });
      // Return margin to user
      await db.collection('users').updateOne(
        { walletAddress: trade.walletAddress },
        { $inc: { balanceUsdt: trade.amount }, $set: { updatedAt: new Date() } }
      );

      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'force_close_trade',
        tradeId, walletAddress: trade.walletAddress, timestamp: new Date(),
      }).catch(() => {});

      return res.status(200).json({ success: true });
    }

    if (action === 'force_close_market') {
      // Close a specific trade at the REAL live market price, with a mandatory
      // reason and a full audit record. This is the legitimate "admin trade
      // outcome" control: the admin decides WHEN to close, the market decides
      // the P&L. It cannot fabricate a profit or a loss.
      const { reason } = req.body;
      if (!reason || !String(reason).trim())
        return res.status(400).json({ error: 'A reason is required to force-close at market.' });

      const trade = await db.collection('trades').findOne({ _id: new ObjectId(tradeId), status: 'open' });
      if (!trade) return res.status(404).json({ error: 'Trade not found or already closed' });
      if (trade.viaAiSignal)
        return res.status(400).json({ error: 'AI-routed trades settle on the external exchange and cannot be market-closed from here. Use the neutral emergency close if required.' });

      const marketPrice = await getAdminExecutionPrice(db, trade.symbol);
      if (!marketPrice)
        return res.status(503).json({ error: 'Live price unavailable for this asset right now — refusing to settle against a stale price. Try again shortly.' });

      // Same spread and P&L math as the user engine (otc/lib/prices
      // spreadPercentFor): gold has a fixed dollar Buy-Sell gap
      // (gold_spread_usd), silver and forex use lot_spread_percent, and lot
      // symbols settle by contract size.
      const lotSymbol = isLotSymbol(trade.symbol);
      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      let spread;
      if (trade.symbol === 'GOLD') {
        const goldDoc = await db.collection('platform_config').findOne({ key: 'gold_spread_usd' });
        spread = (typeof goldDoc?.value === 'number' ? goldDoc.value : 0.18) / 2;
      } else {
        const spreadDoc = await db.collection('platform_config').findOne({ key: lotSymbol ? 'lot_spread_percent' : 'spread_percent' });
        const spreadPercent = typeof spreadDoc?.value === 'number' ? spreadDoc.value : (lotSymbol ? 0.01 : 0.3);
        spread = marketPrice * (spreadPercent / 100);
      }
      const exitPrice = closeDirection === 'buy' ? marketPrice + spread : marketPrice - spread;

      const marketPnl = tradePnl(trade, exitPrice);
      // Never settle against a non-finite P&L (e.g. a corrupt entryPrice 0 -> Infinity):
      // it would credit unlimited funds and poison every $sum over pnl. Flat instead.
      const rawPnl = Number.isFinite(marketPnl) ? marketPnl : 0;

      // Close and settle in one transaction (mirrors otc closeInternalTrade), so a
      // race with the user's own close or the stop-loss cron can't double-pay, and
      // a failure leaves the trade open with nothing settled.
      let settlement;
      try {
        settlement = await closeTradeAndSettle(db, client, {
          trade, rawPnl,
          setFields: {
            status: 'closed', exitPrice, marketPriceAtExit: marketPrice,
            closedAt: new Date(), updatedAt: new Date(),
            closeReason: 'admin_market_close',
            adminCloseReason: String(reason).trim(),
            closedByAdmin: session.email,
          },
        });
      } catch (e) {
        console.error('[admin trades] force_close_market', e);
        return res.status(500).json({ error: `Close failed, nothing was changed: ${e.message}` });
      }
      if (!settlement.closed) return res.status(409).json({ error: 'Trade was already closed.' });
      const pnl = settlement.pnl;

      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'force_close_trade_market',
        tradeId, walletAddress: trade.walletAddress, symbol: trade.symbol,
        entryPrice: trade.entryPrice, exitPrice, marketPrice, pnl: parseFloat(pnl.toFixed(6)),
        credited: parseFloat(settlement.credited.toFixed(6)), debited: parseFloat(settlement.debited.toFixed(6)),
        uncovered: parseFloat(settlement.uncovered.toFixed(6)), reason: String(reason).trim(),
        timestamp: new Date(),
      }).catch(() => {});

      return res.status(200).json({ success: true, exitPrice, pnl: parseFloat(pnl.toFixed(4)), credited: parseFloat(settlement.credited.toFixed(4)), debited: parseFloat(settlement.debited.toFixed(4)) });
    }

    if (action === 'force_close_all') {
      const { symbol } = req.body; // optional — omit to close ALL open trades platform-wide
      const query = { status: 'open', ...(symbol ? { symbol } : {}) };
      const openTrades = await db.collection('trades').find(query).toArray();

      if (openTrades.length === 0) {
        return res.status(200).json({ success: true, closedCount: 0, message: 'No open trades matched.' });
      }

      let closedCount = 0;
      for (const trade of openTrades) {
        const flip = await db.collection('trades').updateOne(
          { _id: trade._id, status: 'open' },
          { $set: { status: 'closed', exitPrice: trade.entryPrice, pnl: 0, closedAt: new Date(), closeReason: 'admin_emergency_close_all', updatedAt: new Date() } }
        );
        if (flip.modifiedCount !== 1) continue; // settled elsewhere meanwhile — its margin was already returned
        await db.collection('users').updateOne(
          { walletAddress: trade.walletAddress },
          { $inc: { balanceUsdt: trade.amount }, $set: { updatedAt: new Date() } }
        );
        closedCount++;
      }

      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'emergency_close_all_trades',
        symbol: symbol || 'ALL', closedCount, timestamp: new Date(),
      }).catch(() => {});

      return res.status(200).json({ success: true, closedCount });
    }

    return res.status(400).json({ error: 'Unknown action' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
