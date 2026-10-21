import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, ASSETS } from '../../lib/prices';
import { getSessionWallet } from '../../lib/userAuth';
import { isForex, lotSizeToMargin, FOREX_SPECS } from '../../lib/forexSpecs';
import { isRateLimited } from '../../lib/security';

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
    const { symbol, orderType, triggerPrice, lots, amount, leverage = 1, stopLoss, takeProfit } = req.body;

    if (!symbol || !orderType || !triggerPrice)
      return res.status(400).json({ error: 'symbol, orderType, triggerPrice required' });
    if (!ORDER_TYPES.includes(orderType))
      return res.status(400).json({ error: `orderType must be one of: ${ORDER_TYPES.join(', ')}` });
    if (!ASSETS[symbol])
      return res.status(400).json({ error: `Unknown asset: ${symbol}` });

    const trigger = parseFloat(triggerPrice);
    if (isNaN(trigger) || trigger <= 0)
      return res.status(400).json({ error: 'Invalid trigger price.' });

    const forexPair = isForex(symbol);
    const lotSize = forexPair && lots ? parseFloat(lots) : null;
    if (forexPair && lotSize !== null) {
      const spec = FOREX_SPECS[symbol];
      if (isNaN(lotSize) || lotSize < spec.minLot || lotSize > spec.maxLot)
        return res.status(400).json({ error: `Lot size must be between ${spec.minLot} and ${spec.maxLot}` });
    }
    const amt = parseFloat(amount);
    if (!forexPair && (isNaN(amt) || amt <= 0))
      return res.status(400).json({ error: 'Invalid trade amount.' });

    const sl = stopLoss ? parseFloat(stopLoss) : null;
    const tp = takeProfit ? parseFloat(takeProfit) : null;
    if (sl !== null && (isNaN(sl) || sl <= 0)) return res.status(400).json({ error: 'Invalid stop loss price.' });
    if (tp !== null && (isNaN(tp) || tp <= 0)) return res.status(400).json({ error: 'Invalid take profit price.' });

    const marketPrice = await getFreshExecutionPrice(db, symbol);
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable.' });

    const direction = orderType.startsWith('buy') ? 'buy' : 'sell';
    if (orderType === 'buy_stop' && trigger <= marketPrice)
      return res.status(400).json({ error: `Buy Stop trigger ($${trigger}) must be above current price ($${marketPrice.toFixed(4)}).` });
    if (orderType === 'sell_stop' && trigger >= marketPrice)
      return res.status(400).json({ error: `Sell Stop trigger ($${trigger}) must be below current price ($${marketPrice.toFixed(4)}).` });
    if (orderType === 'buy_limit' && trigger >= marketPrice)
      return res.status(400).json({ error: `Buy Limit trigger ($${trigger}) must be below current price ($${marketPrice.toFixed(4)}).` });
    if (orderType === 'sell_limit' && trigger <= marketPrice)
      return res.status(400).json({ error: `Sell Limit trigger ($${trigger}) must be above current price ($${marketPrice.toFixed(4)}).` });

    if (sl !== null) {
      const badSl = (direction === 'buy' && sl >= trigger) || (direction === 'sell' && sl <= trigger);
      if (badSl) return res.status(400).json({ error: `Stop loss must be ${direction === 'buy' ? 'below' : 'above'} trigger price.` });
    }
    if (tp !== null) {
      const badTp = (direction === 'buy' && tp <= trigger) || (direction === 'sell' && tp >= trigger);
      if (badTp) return res.status(400).json({ error: `Take profit must be ${direction === 'buy' ? 'above' : 'below'} trigger price.` });
    }

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.frozen || user.tradingFrozen) return res.status(403).json({ error: 'Trading restricted on your account.' });

    let estimatedMargin;
    if (forexPair && lotSize !== null) {
      estimatedMargin = lotSizeToMargin(symbol, lotSize, trigger, Math.min(Math.max(Number(leverage) || 1, 1), 500));
    } else {
      estimatedMargin = amt;
    }

    const pendingCount = await db.collection('pending_orders').countDocuments({ walletAddress, status: 'pending' });
    if (pendingCount >= 20)
      return res.status(400).json({ error: 'Maximum 20 pending orders. Cancel some first.' });

    const order = {
      walletAddress,
      symbol,
      orderType,
      direction,
      triggerPrice: trigger,
      lots: forexPair && lotSize !== null ? lotSize : undefined,
      amount: !forexPair ? amt : undefined,
      leverage: Math.min(Math.max(Number(leverage) || 1, 1), 500),
      stopLoss: sl,
      takeProfit: tp,
      estimatedMargin,
      marketPriceAtCreation: marketPrice,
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
