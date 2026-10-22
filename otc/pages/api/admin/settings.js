import { connectToDatabase } from '../../../lib/mongodb';
import { validateAdminToken } from '../../../lib/security';

// Whitelist + validation — mirrors admin/pages/api/settings.js. `deposit_addresses`
// and internal bookkeeping keys are deliberately not writable here; the generic
// form must never be able to redirect incoming deposits.
const NUMERIC_SETTINGS = {
  spread_percent:             { min: 0, max: 10 },
  lot_spread_percent:         { min: 0, max: 0.05 },
  gold_spread_usd:            { min: 0, max: 5 },
  max_leverage:               { min: 1, max: 200 },
  min_trade_usdt:             { min: 0, max: 1e9 },
  max_trade_usdt:             { min: 1, max: 1e12 },
  overnight_fee_percent:      { min: 0, max: 100 },
  withdrawal_fee_usdt:        { min: 0, max: 1e6 },
  ai_subscription_price_usdt: { min: 0, max: 1e6 },
  referral_commission_percent:{ min: 0, max: 100 },
  bot_position_size_percent:  { min: 0, max: 100 },
  bot_confidence_threshold:   { min: 0, max: 1 },
  min_buffer_percent:         { min: 0, max: 100, nullable: true },
  stop_out_level_percent:     { min: 0, max: 80 },
  max_symbol_exposure_usdt:   { min: 0, max: 1e12 },
  max_user_exposure_usdt:     { min: 0, max: 1e12 },
  max_trades_per_day:         { min: 0, max: 1000 }, // 0 = unlimited
};
const BOOL_SETTINGS = ['maintenance_mode', 'trading_halted'];

function validateSetting(key, value) {
  if (Object.prototype.hasOwnProperty.call(NUMERIC_SETTINGS, key)) {
    const spec = NUMERIC_SETTINGS[key];
    if (value === null && spec.nullable) return { ok: true, value: null };
    const n = typeof value === 'number' ? value : parseFloat(value);
    if (!Number.isFinite(n)) return { ok: false, error: `${key} must be a number.` };
    if (n < spec.min || n > spec.max) return { ok: false, error: `${key} must be between ${spec.min} and ${spec.max}.` };
    return { ok: true, value: n };
  }
  if (BOOL_SETTINGS.includes(key)) return { ok: true, value: Boolean(value) };
  if (key === 'halted_symbols') {
    if (!Array.isArray(value) || !value.every(s => typeof s === 'string'))
      return { ok: false, error: 'halted_symbols must be an array of symbols.' };
    return { ok: true, value };
  }
  return { ok: false, error: `Setting "${key}" cannot be changed here.` };
}

export default async function handler(req, res) {
  try {
    const { db } = await connectToDatabase();
    const admin = await validateAdminToken(req, db);
    if (!admin) return res.status(401).json({ error: 'Unauthorized' });

    if (req.method === 'GET') {
      const configs = await db.collection('platform_config').find({}).toArray();
      const settings = {};
      for (const c of configs) settings[c.key] = c.value;
      return res.status(200).json(settings);
    }

    if (req.method === 'POST') {
      const { key, value } = req.body;
      if (!key) return res.status(400).json({ error: 'key required' });

      const check = validateSetting(key, value);
      if (!check.ok) return res.status(400).json({ error: check.error });

      await db.collection('platform_config').updateOne(
        { key },
        { $set: { key, value: check.value, updatedBy: admin.email, updatedAt: new Date() } },
        { upsert: true }
      );

      await db.collection('admin_logs').insertOne({
        adminEmail: admin.email,
        action: 'update_setting',
        key, value: check.value,
        timestamp: new Date(),
      }).catch(() => {});

      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
