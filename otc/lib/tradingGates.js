import { FOREX_SPECS } from './forexSpecs';

// One rule set for whether a NEW position may open, shared by market orders,
// pending-order creation and pending-order fills, so a halt, a ban or a size
// limit can't be bypassed by using a different order type.

export async function loadGateConfig(db) {
  const docs = await db.collection('platform_config')
    .find({ key: { $in: ['maintenance_mode', 'trading_halted', 'halted_symbols', 'min_buffer_percent'] } })
    .toArray();
  const cfg = {};
  for (const d of docs) cfg[d.key] = d.value;
  return cfg;
}

export function platformGate(cfg, symbol) {
  if (cfg.maintenance_mode) return { status: 503, error: 'Platform is in maintenance mode. New trades are temporarily disabled.' };
  if (cfg.trading_halted) return { status: 503, error: 'New trade openings are currently halted by the platform. Existing positions can still be closed.' };
  const halted = Array.isArray(cfg.halted_symbols) ? cfg.halted_symbols : [];
  if (halted.includes(symbol)) return { status: 503, error: `Trading on ${symbol} is currently halted. Other assets are unaffected.` };
  return null;
}

export function userGate(user) {
  if (!user) return { status: 404, error: 'User not found. Please connect your wallet first.' };
  if (user.frozen) return { status: 403, error: 'Your account has been frozen. Please contact support.' };
  if (user.banned) return { status: 403, error: 'Your account has been banned for a Terms of Service violation. Contact support if you believe this is a mistake.' };
  if (user.tradingFrozen) return { status: 403, error: 'Trading is currently restricted on your account. Please contact support.' };
  return null;
}

// Exposure caps (USD notional; 0 = off) and the platform buffer auto-halt.
export async function exposureGate(db, { symbol, walletAddress, addExposure, maxSymbol, maxUser, minBufferPercent }) {
  const sumExposure = async (match) => {
    const r = await db.collection('trades').aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$exposure' } } }]).toArray();
    return r[0]?.total || 0;
  };
  if (maxSymbol > 0 && (await sumExposure({ status: 'open', symbol, viaAiSignal: { $ne: true } })) + addExposure > maxSymbol)
    return { status: 503, error: `Trading limit reached for ${symbol}. Please try a smaller size or try again later.` };
  if (maxUser > 0 && (await sumExposure({ status: 'open', walletAddress, viaAiSignal: { $ne: true } })) + addExposure > maxUser)
    return { status: 400, error: `This would exceed your maximum open position size of $${maxUser} USDT. Close some positions or reduce the size.` };
  if (typeof minBufferPercent === 'number') {
    const poolAgg = await db.collection('users').aggregate([{ $group: { _id: null, total: { $sum: '$balanceUsdt' } } }]).toArray();
    const pool = poolAgg[0]?.total || 0;
    const projected = (await sumExposure({ status: 'open' })) + addExposure;
    const bufferPercent = pool > 0 ? ((pool - projected) / pool) * 100 : 100;
    if (bufferPercent < minBufferPercent)
      return { status: 503, error: 'New trades are temporarily unavailable for this asset. Please try again shortly.' };
  }
  return null;
}

// Forex/metals lot size must sit within the instrument's min and max lot.
export function lotGate(symbol, lots) {
  const spec = FOREX_SPECS[symbol];
  if (!spec) return null;
  if (!(lots >= spec.minLot)) return { status: 400, error: `Minimum size is ${spec.minLot} lot.` };
  if (lots > spec.maxLot) return { status: 400, error: `Maximum size for ${symbol} is ${spec.maxLot} lots per order.` };
  return null;
}
