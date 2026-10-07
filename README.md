# Wording update: remove "OTC" and the "not the real market" wording

Copy only these files into `otc/` (do **not** replace the whole folder), or apply the patches in
order from the repo root: `patch -p1 < patches/01-...patch`, then 02, then 03. Each is independent
enough to skip: 01 alone removes the word "OTC"; 02 adds the execution switch; 03 removes leftover
10x-leverage claims. No backend, API, database, `package.json` or other pages are touched.

## What changed

**01 · "OTC" removed** from the Terms (section 1) and the Risk Disclaimer (section 1). It appeared nowhere
else in customer-facing text, the admin panel, or static/config files.

**02 · The execution disclosures are now controlled by one switch** (`otc/lib/siteCopy.js`), used by the
landing page (badge, intro text, "How Custody & Execution Work"), Terms section 3, and Risk Disclaimer
section 2.

| `NEXT_PUBLIC_LIVE_EXECUTION` | What the site says |
|---|---|
| unset (default) | Manual trades are settled against SnipeXTrade as counterparty; AlgoBot trades go to Binance. |
| exactly `true` | Orders are routed to Binance; SnipeXTrade is not the counterparty; slippage and partial fills are possible. The old "no slippage / we take the other side / profits paid from our pool" statements are gone. |

Only the exact string `true` enables it (`TRUE`, `1`, `yes` do nothing). It is baked in at build time, so set it in
Vercel on the `otc` project and **redeploy**.

Even in the default mode, the wording is now correct about AlgoBot: the old text claimed
SnipeXTrade was the counterparty to *every* trade and that nothing is routed to an external exchange,
which has been untrue since AlgoBot started executing on Binance.

**03 · Leftover leverage claims removed.** Leverage was removed from the platform, but the landing
page ("up to 10x leverage", twice) and Risk Disclaimer section 4 still advertised it. Replaced with a
Stop Loss & Take Profit feature card and an accurate "no leverage, you can still lose your position" section.

## Why the switch is NOT on by default

These paragraphs are disclosures that people rely on when depositing real money. The code in this
project still settles manual trades against SnipeXTrade (`executionVenue: 'internal_book'` in
`open-trade.js`). Saying "real market" before that is actually true would misstate who is on the other
side of customers' trades. Flip the switch when the developer's work makes it true, not before.

### Checklist before setting `NEXT_PUBLIC_LIVE_EXECUTION=true`
1. Place a small trade as a normal user. The trade record must show `executionVenue: 'external_exchange'`,
   and the order must appear in the Binance account's order history.
2. Confirm **no** code path still creates `internal_book` trades for normal users.
3. Know how fees/spread, slippage, partial fills and failed orders are handled, then fill in the
   bracketed note in Terms section 3 and the fee list in section 7.
4. Have counsel review the new wording; the live text is a draft written without sight of the
   developer's implementation.
5. Also re-check anything else that describes pricing or execution (e.g. the "Spread: 0.3%" line on the Trade page).

Custody wording (deposits go to a company-controlled wallet, balance is a ledger entry, withdrawals are
reviewed) is **unchanged and stays in both modes**: it is true regardless of where trades execute.

## Tests
    sh tests/run-tests.sh      # Node 18+, no install: 9 tests
They check both modes, that only `true` enables live wording, that live mode contains none of the
internal-book claims, that default mode makes no premature real-market claim, and that neither mode
contains "OTC" or any leverage claim. They test the copy, not the rendered pages (not rendered here).
