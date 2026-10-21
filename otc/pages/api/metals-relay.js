import { timingSafeEqual } from 'node:crypto';
import { FAPI_HOST, METAL_FUTURES, METAL_INTERVALS } from '../../lib/metalsSource';

// fapi.binance.com refuses US IPs and every other function runs in iad1, so
// vercel.json pins only this route to a non-US region. It forwards a fixed set
// of public gold/silver market-data reads and nothing else.

const SYMBOLS = new Set(Object.values(METAL_FUTURES));
const ALLOWED_PARAMS = {
  '/fapi/v1/ticker/price': ['symbol'],
  '/fapi/v1/ticker/24hr': ['symbol'],
  '/fapi/v1/klines': ['symbol', 'interval', 'limit'],
};
const HEALTH_TTL_MS = 60 * 1000;
let health = null;

function upstreamPath(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/fapi/v1/')) return null;
  const url = new URL(raw, FAPI_HOST);
  const allowed = ALLOWED_PARAMS[url.pathname];
  if (!allowed) return null;
  const keys = [...url.searchParams.keys()];
  if (keys.some(k => !allowed.includes(k)) || new Set(keys).size !== keys.length) return null;

  const symbol = url.searchParams.get('symbol');
  if (!SYMBOLS.has(symbol)) return null;
  const out = new URLSearchParams({ symbol });
  if (url.pathname === '/fapi/v1/klines') {
    const interval = url.searchParams.get('interval');
    const limit = Number(url.searchParams.get('limit') ?? 500);
    if (!METAL_INTERVALS.includes(interval) || !Number.isInteger(limit) || limit < 1 || limit > 500) return null;
    out.set('interval', interval);
    out.set('limit', String(limit));
  }
  return `${url.pathname}?${out}`;
}

function secretMatches(given, expected) {
  const a = Buffer.from(typeof given === 'string' ? given : '');
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const region = process.env.VERCEL_REGION || 'local';

  // Unauthenticated reachability check: reports only this function's region and
  // the HTTP status Binance gave it. Cached per instance so it can't be used to
  // burn the region's Binance rate limit.
  if (req.query.health !== undefined) {
    if (!health || Date.now() - health.at > HEALTH_TTL_MS) {
      let binanceStatus;
      try {
        binanceStatus = (await fetch(`${FAPI_HOST}/fapi/v1/ticker/price?symbol=XAUUSDT`, { signal: AbortSignal.timeout(6000) })).status;
      } catch (e) {
        binanceStatus = `unreachable: ${e.message}`;
      }
      health = { at: Date.now(), body: { region, binanceStatus, relayConfigured: Boolean(process.env.METALS_RELAY_SECRET) } };
    }
    return res.status(200).json(health.body);
  }

  const secret = process.env.METALS_RELAY_SECRET;
  if (!secret) return res.status(503).json({ error: 'Relay not configured' });
  if (!secretMatches(req.headers['x-relay-secret'], secret)) return res.status(401).json({ error: 'Unauthorized' });

  const path = upstreamPath(req.query.path);
  if (!path) return res.status(400).json({ error: 'Path not allowed' });

  let upstream;
  try {
    upstream = await fetch(`${FAPI_HOST}${path}`, { signal: AbortSignal.timeout(6000) });
  } catch (e) {
    return res.status(502).json({ error: `Binance futures request failed from ${region}: ${e.message}` });
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Relay-Region', region);
  return res.status(upstream.status).send(await upstream.text());
}
