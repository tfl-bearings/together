# Bitway FX Markets: chart drawing tools + real gold/silver (update notes)

**This is NOT a full-folder replacement.** Copy only the files listed here into `otc/`, or apply the
patches. Do not overwrite your whole `otc/` folder: it would undo your other (security) changes.

## Files

| File | Status | Purpose |
|---|---|---|
| `otc/components/ChartDrawingTools.js` | new | Drawing toolbar, overlay canvas, saved-drawings hook (own CSS, no global changes) |
| `otc/lib/chartDrawings.js` | new | Drawing maths, hit-testing, localStorage persistence + sanitising |
| `otc/lib/chartRender.js` | new | Canvas painting (React-free, unit-tested) |
| `otc/lib/metalsSource.js` | new | Gold/silver from Binance USD-M futures (XAUUSDT / XAGUSDT). Validated; **throws instead of guessing** |
| `otc/lib/chartSources.js` | new | Which assets have charts + which live stream feeds each |
| `otc/pages/api/cron/fetch-metal-candles.js` | new | Mirrors real gold/silver candles into `price_candles` (same shape as crypto) |
| `otc/lib/prices.js` | modified (+25 / -40) | `fetchMetalPrices()` rewritten; metals branch added to `getFreshExecutionPrice()` |
| `otc/pages/trade.js` | modified (drawing tools +26/-1, metals +8/-7) | Inside `PriceChart` + the price/CTA guard |

**Not touched:** `_app.js`, every `pages/api/*` route except the new cron, `package.json`, `vercel.json`,
`next.config.js`. No new npm dependencies, no new env vars. `METALS_API_KEY` is no longer used.

### If your files differ from mine, apply the patches in order from the repo root
    patch -p1 --dry-run < patches/01-chart-tools--trade.js.patch   # then without --dry-run
    patch -p1 < patches/02-metals--trade.js.patch
    patch -p1 < patches/02-metals--prices.js.patch
(If you already applied 01 from the earlier bundle, skip it.) Patch 03 is optional, see below.

---

## 1. What was wrong with metals pricing (please read)

In the previous `prices.js`, if `METALS_API_KEY` was unset (or its call failed):
- **silver = `goldPrice / 85`**, a made-up ratio; and if every call failed, gold/silver fell back to
  **hardcoded 2350 / 27.5**. `getFreshExecutionPrice()` falls back to this for non-crypto, and
  open/close/stop-loss all settle on it. Real prices today are far from those numbers (Binance's
  XAUUSDT traded ~4,600+ and XAGUSDT ~93 in Jan 2026), so users could have traded at a large discount
  to the real market.

**New behaviour: fail closed.** Real price or nothing. If Binance can't be reached or returns anything
that isn't a finite positive number, the asset has no price, `open-trade` / `close-trade` /
`demo-trade` answer 503 "Price unavailable", stop-loss skips it, and the Trade button shows
"Price unavailable". Nothing is ever estimated, derived from another asset, or hardcoded.

Tested with mocked Binance responses (HTTP 451, 403, 500, garbage/zero/negative numbers, partial
outage). In particular "gold works, silver doesn't" leaves silver unavailable rather than inferred.

## 2. Activation steps: do them in this order

**Step 0, now, no code needed:** in Admin -> Risk Controls, halt **GOLD** and **SILVER** (and see
Section 4 for stocks) until Step 5 passes. Un-halt only after verifying.

**Step 1:** deploy the files.

**Step 2:** add this to the `crons` array in `otc/vercel.json`:
    { "path": "/api/cron/fetch-metal-candles", "schedule": "*/5 * * * *" }

**Step 3, reachability self-test:** open `/api/cron/fetch-metal-candles` in a browser (add the
`Authorization: Bearer <CRON_SECRET>` header if CRON_SECRET is set). 
- `{"success":true,"updated":14,...}` -> Binance futures is reachable; go to Step 5.
- **502 with "HTTP 451 ... non-US region"** -> expected from Vercel's default US function region.
  Go to Step 4.

**Step 4, only if Step 3 returned 451:** Binance blocks US IPs on its global domains, and Vercel
functions default to a US region (iad1). Set the project's Function Region to a non-US region such as
Frankfurt (fra1) or London (lhr1), then redeploy. Avoid Singapore (Binance also restricts it).
Trade-offs to decide consciously: (a) it applies to the whole project, so check where your MongoDB Atlas
cluster lives; a US cluster means extra ~100 ms per database call; (b) this change very likely also
unblocks `api.binance.com`, which AlgoBot's real order placement (`exchangeRouter.js`) uses and which is
subject to the same US block. Re-run Step 3 afterwards.

**Step 5, verify before un-halting:** Gold and Silver charts load on all 7 timeframes; the header
price is within a few cents/dollars of Binance's XAUUSDT / XAGUSDT; open a **demo** trade and compare the
"mkt $..." value shown in Open Positions with Binance at the same moment; the live candle moves
(WebSocket to `fstream.binance.com`). Then un-halt.

## 3. Things to be aware of
- **Futures, not spot.** These are perpetual contracts that track gold/silver. They can sit slightly above
  or below spot (funding/basis), and trade 24/7: on weekends/holidays the price comes from Binance's own
  market. Consider saying so in the Risk Disclaimer ("metals prices are sourced from Binance
  gold/silver perpetual futures").
- Live candle stream is browser -> `fstream.binance.com`, so visitors in regions Binance blocks (e.g. US) get
  a static (cron-updated) metals chart. Same as crypto, there is no WebSocket reconnect logic yet.
- The chart doesn't show how old the cached candles are; if the cron stops, charts go stale silently.
- Binance's API terms for displaying market data to your end users: please have someone confirm they are
  acceptable for your use. I could not verify that.

## 4. Stocks have the same problem (separate, optional patch 03)
`fetchStockPrices()` uses Yahoo's unofficial endpoint, which frequently fails from servers. When it does,
the code falls back to **hardcoded AAPL 195 / TSLA 250 / AMZN 185 / NVDA 875**, tradable by users, and
nowhere near current prices. Tested: with Yahoo failing, those four numbers are what the platform quotes.
- **Immediate, no code:** halt the four stocks in Risk Controls.
- `patches/03-OPTIONAL-stocks-fail-closed--prices.js.patch` removes the fallback so stocks become
  "unavailable" instead. That will make stocks untradable until a real, licensed stock data source is
  connected (a decision I have not made for you; free tiers of most vendors forbid showing the data to
  customers). I left it as an opt-in patch because it changes what users can trade.

## 5. Chart drawing tools
Toolbar: cursor, trend line, horizontal line, rectangle, fib retracement, text note, eraser, colour,
undo, delete-all. Drawings are stored as (time, price) so they stay on the same candles when panning,
zooming, resizing or switching timeframe; they persist per symbol in localStorage (per device).
Known v1 limits: no drag-to-edit after placing (erase + redraw); while a drawing tool is active
(the eraser stays active until you pick Cursor) wheel/drag does not move the chart; drawings aren't synced
to the account. Nothing from this feature is sent to the server; text is only painted on a canvas, and data
read back from localStorage is validated and capped.

## 6. Tests and what they do NOT cover
    sh tests/run-tests.sh      # Node 18+, no install: 23 maths + 9 renderer + 16 metals/pricing tests
They cover the maths, hit-testing, painting calls (mock canvas), storage corruption, Binance
parsing/validation, and the fail-closed pricing behaviour.
**They do not cover real browsers or the live Binance API (not reachable from where this was written).**

Manual QA (browser + a real phone):
1. Drawing tools on BTC 15m: draw each type; pan/zoom, wait for a new live candle, resize: drawings stay put.
2. Draw in the empty space right of the last candle; switch timeframe and symbol; reload (persistence).
3. Eraser, undo, delete-all, colour; Esc cancels; on a phone drawing doesn't scroll the page.
4. Trade lines + P&L labels on the chart still render. Light theme looks right.
5. Metals: Steps 3 and 5 above. Also confirm that with Binance unreachable the Trade button says
   "Price unavailable" and a direct API call to open a GOLD trade returns 503.
