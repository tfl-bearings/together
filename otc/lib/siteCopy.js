// Plain-language disclosures about HOW trades are executed, in one place.
//
// These statements are legal/consumer disclosures: people deposit real money
// relying on them. They must describe what the platform ACTUALLY does.
//
//   NEXT_PUBLIC_LIVE_EXECUTION unset (default) -> the model the code implements
//       today: manual trades are settled against Bitget FX Markets as counterparty
//       (executionVenue 'internal_book'); only AlgoBot trades go to Binance.
//   NEXT_PUBLIC_LIVE_EXECUTION=true -> ONLY once every manual trade is routed
//       to Binance and verified. Then Bitget FX Markets is no longer the counterparty
//       and the wording below changes accordingly.
//
// Strict match on the string 'true' on purpose: 'TRUE', '1', 'yes' do nothing,
// so a typo can never silently switch the wording. NEXT_PUBLIC_ variables are
// baked in at build time: change it in Vercel, then redeploy.

export const LIVE_EXECUTION = process.env.NEXT_PUBLIC_LIVE_EXECUTION === 'true';

export const INTERNAL_COPY = {
  termsExecution:
    'Trades you open on the Platform are executed bilaterally between you and Bitget FX Markets at a quoted price, and Bitget FX Markets is the counterparty to those trades. The exception is AlgoBot: trades placed automatically by AlgoBot are routed to the Binance exchange, and Bitget FX Markets is not the counterparty to them.',
  riskExecHeading: 'Trades are executed against Bitget FX Markets, not a public market',
  riskExecBody:
    'When you open a position, Bitget FX Markets quotes you a price derived from third-party market data plus a spread, and takes the opposite side of your trade internally. You are not being matched with another trader or routed to an external exchange order book. This allows for instant execution without the slippage that can occur on public markets, but it also means:',
  riskExecBullets: [
    "Your profits are paid out of Bitget FX Markets' pooled funds.",
    'Your losses are retained by Bitget FX Markets.',
    'Bitget FX Markets has a direct financial interest in the outcome of your trades.',
  ],
  riskExecAlgobot:
    'AlgoBot is different. Trades placed automatically by AlgoBot are routed to the Binance exchange and executed on its live market. Bitget FX Markets is not the counterparty to those trades and, like any trade on a live market, they can be affected by slippage and partial fills.',
  // Not "no slippage": orders fill at the live price when they reach the
  // server, which can differ from the price that was on screen.
  homeBadge: 'INSTANT EXECUTION AT LIVE PRICES',
  homeHero: 'Live prices and instant execution. No volatility surprises — trade in stable USDT.',
  homeExecTitle: 'Trades execute against Bitget FX Markets, not a public order book.',
  homeExecBody:
    'We quote you a price (market price plus a spread) and take the other side of your trade. This is how we offer instant execution — but it also means your gains and losses are settled directly against our pool, not matched with another trader. AlgoBot trades are the exception: they are placed on the real exchange, where Bitget FX Markets is not your counterparty.',
};

export const LIVE_COPY = {
  termsExecution:
    'Orders you place on the Platform are routed by Bitget FX Markets to the Binance exchange and executed on its live market. Bitget FX Markets is not the counterparty to your trades. Execution prices and fills are determined by the exchange; any spread or fee Bitget FX Markets charges is described in section 7. [Confirm before publishing: how fees and any spread are applied, and what happens when an order cannot be filled in full.]',
  riskExecHeading: 'Trades are executed on the Binance exchange',
  riskExecBody:
    'When you open a position, Bitget FX Markets routes your order to the Binance exchange, where it is executed on a live market against other participants. Bitget FX Markets is not the counterparty to your trade. Because this is a live market:',
  riskExecBullets: [
    'The price you receive can differ from the price shown when you placed the order (slippage), particularly in fast-moving markets.',
    'Orders may fill partially or not at all, and exchange outages, limits or maintenance can delay or prevent execution.',
    "Your funds remain in Bitget FX Markets' custody (see section 1).",
  ],
  riskExecAlgobot: null,
  homeBadge: 'REAL-MARKET EXECUTION',
  homeHero: 'Live prices and real-market execution. Hold your balance in stable USDT.',
  homeExecTitle: 'Trades execute on the real market.',
  homeExecBody:
    'Your orders are routed to Binance and filled on its live market, so Bitget FX Markets is not the counterparty to your trades. Prices and fills come from the exchange, which means slippage is possible and orders can fill partially.',
};

export const COPY = LIVE_EXECUTION ? LIVE_COPY : INTERNAL_COPY;
