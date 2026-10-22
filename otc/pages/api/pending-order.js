import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, spreadPercentFor, ASSETS } from '../../lib/prices';
import { getSessionWallet } from '../../lib/userAuth';
import { isForex, amountToLots } from '../../lib/forexSpecs';
import { isRateLimited } from '../../lib/security';
import { getConfig } from '../../lib/platformConfig';
import { loadGateConfig, platformGate, userGate, lotGate } from '../../lib/tradingGates';
import { accountFloating } from '../../lib/accountMargin';

const ORDER_TYPES = ['buy_stop', 'sell_stop', 'buy_limit', 'sell_limit'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'pending-order', 20)) return;

  const { action } = req.body;
  const { db } = await connectToDatabase();
  const walletAddress = await getSessionWallet(req, db);
  if (!walletAddress) return res.status(401).json({ error: 'Please log in.' });

  if (action === 'list') {
    const orders = await db.collection('pending_orders')
      .find({ walletAddress, status: 'pending' })
      .sort({ createdAt: -1 })
      .toArray();
    return res.status(200).json({ success: true, orders });
  }

  if (action === 'cancel') {
    const { orderId } = req.body;
    if (!orderId) return res.status(400).json({ error: 'orderId required' });
    const { ObjectId } = await import('mongodb');
    let oid;
    try { oid = new ObjectId(orderId); } catch (_) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }
    const result = await db.collection('pending_orders').updateOne(
      { _id: oid, walletAddress, status: 'pending' },
      { $set: { status: 'cancelled', updatedAt: new Date() } }
    );
    if (result.modifiedCount !== 1) return res.status(404).json({ error: 'Order not found or already processed.' });
    return res.status(200).json({ success: true });
  }

  if (action === 'create') {
    const { symbol, orderType, triggerPrice, amount, leverage = 1, stopLoss, takeProfit, demo } = req.body;

    // Pending orders always execute against the real balance; there is no demo book for them.
    if (demo) return res.status(400).json({ error: 'Pending orders are not available in demo mode.' });
    if (!symbol || !orderType || !triggerPrice || !amount)
      return res.status(400).json({ error: 'symbol, orderType, triggerPrice, amount required' });
    if (!ORDER_TYPES.includes(orderType))
      return res.status(400).json({ error: `orderType must be one of: ${ORDER_TYPES.join(', ')}` });
    if (!ASSETS[symbol])
      return res.status(400).json({ error: `Unknown asset: ${symbol}` });

    const trigger = parseFloat(triggerPrice);
    if (isNaN(trigger) || trigger <= 0)
      return res.status(400).json({ error: 'Invalid trigger price.' });

    const amt = parseFloat(amount);
    if (isNaN(amt) || amt < 5)
      return res.status(400).json({ error: 'Minimum trade amount is $5 USDT.' });

    const forexPair = isForex(symbol);
    const lotSize = forexPair ? amountToLots(amt) : null;

    const sl = stopLoss ? parseFloat(stopLoss) : null;
    const tp = takeProfit ? parseFloat(takeProfit) : null;
    if (sl !== null && (isNaN(sl) || sl <= 0)) return res.status(400).json({ error: 'Invalid stop loss price.' });
    if (tp !== null && (isNaN(tp) || tp <= 0)) return res.status(400).json({ error: 'Invalid take profit price.' });

    const [marketPrice, { spread_percent, lot_spread_percent, gold_spread_usd, lot_equity_ratio, min_trade_usdt, max_trade_usdt }, gateCfg] = await Promise.all([
      getFreshExecutionPrice(db, symbol),
      getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd', 'lot_equity_ratio', 'min_trade_usdt', 'max_trade_usdt']),
      loadGateConfig(db),
    ]);
    if (!forexPair && amt < min_trade_usdt) return res.status(400).json({ error: `Minimum trade is $${min_trade_usdt} USDT` });
    if (amt > max_trade_usdt) return res.status(400).json({ error: `Maximum trade is $${max_trade_usdt} USDT per order` });
    const blocked = platformGate(gateCfg, symbol) || (forexPair && lotGate(symbol, lotSize));
    if (blocked) return res.status(blocked.status).json({ error: blocked.error });
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable.' });

    const spread = spreadPercentFor(symbol, { spread_percent, lot_spread_percent, gold_spread_usd }, marketPrice);
    const askPrice = applySpread(marketPrice, 'buy', spread);
    const bidPrice = applySpread(marketPrice, 'sell', spread);
    const direction = orderType.startsWith('buy') ? 'buy' : 'sell';
    if (orderType === 'buy_stop' && trigger <= askPrice)
      return res.status(400).json({ error: `Buy Stop trigger ($${trigger}) must be above current Ask ($${askPrice.toFixed(4)}).` });
    if (orderType === 'sell_stop' && trigger >= bidPrice)
      return res.status(400).json({ error: `Sell Stop trigger ($${trigger}) must be below current Bid ($${bidPrice.toFixed(4)}).` });
    if (orderType === 'buy_limit' && trigger >= askPrice)
      return res.status(400).json({ error: `Buy Limit trigger ($${trigger}) must be below current Ask ($${askPrice.toFixed(4)}).` });
    if (orderType === 'sell_limit' && trigger <= bidPrice)
      return res.status(400).json({ error: `Sell Limit trigger ($${trigger}) must be above current Bid ($${bidPrice.toFixed(4)}).` });

    if (sl !== null) {
      const badSl = (direction === 'buy' && sl >= trigger) || (direction === 'sell' && sl <= trigger);
      if (badSl) return res.status(400).json({ error: `Stop loss must be ${direction === 'buy' ? 'below' : 'above'} trigger price.` });
    }
    if (tp !== null) {
      const badTp = (direction === 'buy' && tp <= trigger) || (direction === 'sell' && tp >= trigger);
      if (badTp) return res.status(400).json({ error: `Take profit must be ${direction === 'buy' ? 'above' : 'below'} trigger price.` });
    }

    const user = await db.collection('users').findOne({ walletAddress });
    const userBlocked = userGate(user);
    if (userBlocked) return res.status(userBlocked.status).json({ error: userBlocked.error });

    if (forexPair && lotSize !== null && lot_equity_ratio > 0) {
      const account = await accountFloating(db, walletAddress);
      if (!account.priced) return res.status(503).json({ error: 'Prices for your open positions are unavailable right now. Please try again shortly.' });
      const equity = (user.balanceUsdt || 0) + account.usedMargin + account.floating;
      const maxLots = Math.floor(equity / lot_equity_ratio) / 100;
      if (lotSize > maxLots) {
        return res.status(400).json({
          error: `Lot size ${lotSize} exceeds your max of ${maxLots.toFixed(2)} lots (equity $${equity.toFixed(2)}).`,
          maxLots,
        });
      }
    }

    const estimatedMargin = amt;

    const pendingCount = await db.collection('pending_orders').countDocuments({ walletAddress, status: 'pending' });
    if (pendingCount >= 20)
      return res.status(400).json({ error: 'Maximum 20 pending orders. Cancel some first.' });

    const order = {
      walletAddress,
      symbol,
      orderType,
      direction,
      triggerPrice: trigger,
      lots: lotSize || undefined,
      amount: amt,
      leverage: Math.min(Math.max(Number(leverage) || 1, 1), 500),
      stopLoss: sl,
      takeProfit: tp,
      estimatedMargin,
      marketPriceAtCreation: marketPrice,
      spreadPercent: spread,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection('pending_orders').insertOne(order);

    return res.status(200).json({
      success: true,
      orderId: result.insertedId,
      message: `${orderType.replace('_', ' ').toUpperCase()} order placed at $${trigger.toFixed(4)}`,
    });
  }

  return res.status(400).json({ error: 'action must be create, cancel, or list' });
}
