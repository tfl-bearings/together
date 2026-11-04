import Link from 'next/link';
import PublicLayout, { AccountCta, PageHero, SectionHead } from '../components/PublicLayout';
import Icon from '../components/Icon';
import { useLivePrices, useTradingConfig, Val, usd, pct, spreadGap } from '../components/publicData';
import { FOREX_SPECS, MARGIN_PER_MICRO_LOT } from '../lib/forexSpecs';

// Live Buy/Sell prices come from /api/prices, the feed the trading terminal
// uses, and are formatted the same way as on the trade page. An instrument the
// terminal has paused shows "Paused" with no price, exactly like the Buy/Sell
// buttons there, so this page never shows a price you could not trade at.

const FX = FOREX_SPECS.EURUSD;
const GOLD = FOREX_SPECS.GOLD;
const SILVER = FOREX_SPECS.SILVER;
const fxPipValue = 0.01 * FX.contractSize * FX.pipSize;   // $ per pip for 0.01 lot on USD-quoted pairs
const metalOz = s => +(0.01 * s.contractSize).toFixed(4);   // ounces in 0.01 lot

const MARKETS = [
  {
    id: 'forex', title: 'Forex', badge: 'FX',
    heading: 'Trade the major currency pairs',
    intro: 'Currencies are traded in pairs. Buy a pair if you expect the first currency to strengthen against the second, or sell it if you expect it to weaken. Positions are sized in lots, from 0.01.',
    points: [
      { icon: 'sliders', title: 'Lots from 0.01', desc: `$${MARGIN_PER_MICRO_LOT} of margin per 0.01 lot, up to ${FX.maxLot} lots per order.` },
      { icon: 'refresh', title: 'Buy or sell', desc: 'Go long or short on every pair, with stop loss and take profit.' },
      { icon: 'clock', title: '24 hours, 5 days a week', desc: 'Forex trades around the clock from Sunday evening to Friday evening (UTC) and pauses at weekends.' },
    ],
    symbols: [['EURUSD', 'EUR/USD', '€'], ['GBPUSD', 'GBP/USD', '£'], ['USDJPY', 'USD/JPY', '¥'], ['AUDUSD', 'AUD/USD', 'A$'], ['USDCAD', 'USD/CAD', 'C$'], ['USDCHF', 'USD/CHF', 'Fr']],
    specs: cfg => [
      ['Contract size', `1 lot = ${FX.contractSize.toLocaleString('en-US')} units of the base currency (0.01 lot = ${(FX.contractSize / 100).toLocaleString('en-US')})`],
      ['Volume per order', `${FX.minLot} to ${FX.maxLot} lots, in steps of ${FX.lotStep}`],
      ['Margin', `$${MARGIN_PER_MICRO_LOT} per 0.01 lot`],
      ['Pip value (0.01 lot)', `$${fxPipValue.toFixed(2)} per pip on EUR/USD, GBP/USD and AUD/USD. On USD/JPY, USD/CAD and USD/CHF it changes with the exchange rate.`],
      ['Spread', <>Buy–Sell gap of <Val v={cfg && spreadGap(cfg.lotSpreadPercent)} f={pct} /> of the price</>],
      ['Overnight fee', <><Val v={cfg?.overnightFeePercent} f={pct} /> of the position&apos;s margin for each night it is open (charged at 00:00 UTC)</>],
      ['Trading hours', 'While the forex market is open: 24 hours a day from Sunday evening to Friday evening (UTC). Trading pauses at weekends and whenever no current quote is available.'],
    ],
  },
  {
    id: 'metals', title: 'Metals', badge: 'Au',
    heading: 'Gold and silver',
    intro: 'Trade gold and silver against the US dollar in lots, just like forex. Each 0.01 lot is one troy ounce, so a $1 move in the price is worth $1 to a 0.01 lot position.',
    points: [
      { icon: 'sliders', title: `0.01 lot = ${metalOz(GOLD)} oz`, desc: `$${MARGIN_PER_MICRO_LOT} of margin per 0.01 lot, up to ${GOLD.maxLot} lots per order.` },
      { icon: 'chart', title: 'Spot XAU/USD pricing', desc: 'Prices follow the spot gold and silver markets, the same XAU/USD and XAG/USD that MT5 brokers quote.' },
      { icon: 'shield', title: 'Paused, not stale', desc: 'If the live price feed stops, metals trading pauses until it returns.' },
    ],
    symbols: [['GOLD', 'Gold', 'Au'], ['SILVER', 'Silver', 'Ag']],
    specs: cfg => [
      ['Contract size', GOLD.contractSize === SILVER.contractSize
        ? `1 lot = ${GOLD.contractSize} troy ounces (0.01 lot = ${metalOz(GOLD)} oz)`
        : `Gold: 1 lot = ${GOLD.contractSize} oz. Silver: 1 lot = ${SILVER.contractSize} oz.`],
      ['Volume per order', `${GOLD.minLot} to ${GOLD.maxLot} lots, in steps of ${GOLD.lotStep}`],
      ['Margin', `$${MARGIN_PER_MICRO_LOT} per 0.01 lot`],
      ['Value of a $1 move', GOLD.contractSize === SILVER.contractSize
        ? `$${metalOz(GOLD)} per 0.01 lot`
        : `Gold: $${metalOz(GOLD)} per 0.01 lot. Silver: $${metalOz(SILVER)} per 0.01 lot.`],
      ['Spread', <>Gold: a fixed <Val v={cfg?.goldSpreadUsd} f={usd} /> Buy–Sell gap. Silver: <Val v={cfg && spreadGap(cfg.lotSpreadPercent)} f={pct} /> of the price</>],
      ['Overnight fee', <><Val v={cfg?.overnightFeePercent} f={pct} /> of the position&apos;s margin for each night it is open (charged at 00:00 UTC)</>],
      ['Trading hours', 'While the spot market is open: from Sunday evening to Friday evening (UTC), with a short daily break. Trading pauses whenever no live spot quote is available.'],
    ],
  },
  {
    id: 'crypto', title: 'Crypto', badge: '₿',
    heading: 'Bitcoin and the leading cryptocurrencies',
    intro: 'Trade the price of five major cryptocurrencies against USDT, around the clock. Position size is the USDT amount you commit, with no leverage.',
    points: [
      { icon: 'clock', title: '24/7 markets', desc: 'Crypto trades every day of the week, at any hour.' },
      { icon: 'wallet', title: 'No leverage', desc: 'Your position size is the amount you put in.' },
      { icon: 'refresh', title: 'Buy or sell', desc: 'Profit from rising or falling prices, with stop loss and take profit.' },
    ],
    symbols: [['BTC', 'Bitcoin', '₿'], ['ETH', 'Ethereum', 'Ξ'], ['SOL', 'Solana', '◎'], ['BNB', 'BNB', '⬡'], ['XRP', 'XRP', '✕']],
    specs: cfg => [
      ['Position size', <><Val v={cfg?.minTradeUsdt} f={usd} /> to <Val v={cfg?.maxTradeUsdt} f={usd} /> USDT per trade</>],
      ['Leverage', 'None. Your position size is the amount you commit.'],
      ['Spread', <>Buy–Sell gap of <Val v={cfg && spreadGap(cfg.spreadPercent)} f={pct} /> of the price</>],
      ['Overnight fee', <><Val v={cfg?.overnightFeePercent} f={pct} /> of the position size for each night it is open (charged at 00:00 UTC)</>],
      ['Trading hours', '24 hours a day, 7 days a week.'],
      ['Settlement', 'Profit and loss are settled in USDT to your balance.'],
    ],
  },
  {
    id: 'stocks', title: 'US Stocks', badge: 'St',
    heading: 'Leading US shares',
    intro: 'Trade the share prices of Apple, Tesla, Amazon and NVIDIA from your USDT balance. Position size is the USDT amount you commit, with no leverage.',
    points: [
      { icon: 'chart', title: 'Household names', desc: 'Four of the most traded US technology stocks.' },
      { icon: 'wallet', title: 'No leverage', desc: 'Your position size is the amount you put in.' },
      { icon: 'clock', title: 'US market hours', desc: 'Prices move during the US trading session.' },
    ],
    symbols: [['AAPL', 'Apple', 'AAPL'], ['TSLA', 'Tesla', 'TSLA'], ['AMZN', 'Amazon', 'AMZN'], ['NVDA', 'NVIDIA', 'NVDA']],
    specs: cfg => [
      ['Position size', <><Val v={cfg?.minTradeUsdt} f={usd} /> to <Val v={cfg?.maxTradeUsdt} f={usd} /> USDT per trade</>],
      ['Leverage', 'None. Your position size is the amount you commit.'],
      ['Spread', <>Buy–Sell gap of <Val v={cfg && spreadGap(cfg.spreadPercent)} f={pct} /> of the price</>],
      ['Overnight fee', <><Val v={cfg?.overnightFeePercent} f={pct} /> of the position size for each night it is open (charged at 00:00 UTC)</>],
      ['Price updates', 'During US market hours, Monday to Friday, 9:30 to 16:00 New York time. Outside those hours the price stays at the last regular-session price.'],
      ['What you trade', 'The price movement of the share. A position carries no share ownership, voting rights or dividends.'],
    ],
  },
];

// Same format as the trade page's Buy/Sell buttons.
function fmtPrice(p, cat) {
  if (cat === 'forex') return p > 100 ? p.toFixed(2) : p.toFixed(4);
  return p < 0.01 ? p.toFixed(6) : p < 1 ? p.toFixed(4) : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Mirrors the trade page: a non-crypto instrument whose price isn't executable
// is paused there (Buy/Sell show "—"), so it is paused here too.
function statusOf(a, loading) {
  if (!a) return loading ? { key: 'na', label: 'Loading' } : { key: 'na', label: 'Unavailable' };
  if (!(a.price > 0)) return { key: 'na', label: 'Unavailable' };
  if (a.category !== 'crypto' && a.executable === false) return { key: 'paused', label: 'Paused' };
  if (a.stale) return { key: 'delayed', label: 'Delayed' };
  return { key: 'live', label: 'Live' };
}

function spreadCell(a) {
  const gap = a.ask - a.bid;
  const gapPct = `${+(a.spreadPercent * 2).toFixed(4)}%`;
  if (a.category === 'forex') {
    const pip = FOREX_SPECS[a.symbol]?.pipSize;
    return pip ? <>{(gap / pip).toFixed(1)} pips<span className="sub">{gapPct}</span></> : gapPct;
  }
  if (a.category === 'metals') return <>${gap < 0.1 ? gap.toFixed(3) : gap.toFixed(2)}<span className="sub">{gapPct}</span></>;
  return gapPct;
}

function PriceTable({ market, assets, loading }) {
  return (
    <div className="pub-table-wrap">
      <table className="pub-table">
        <caption className="sr-only">{market.title} live prices</caption>
        <thead>
          <tr>
            <th scope="col">Instrument</th>
            <th scope="col" className="num">Sell</th>
            <th scope="col" className="num">Buy</th>
            <th scope="col" className="num">Spread</th>
            <th scope="col" className="num hide-sm">24h</th>
            <th scope="col">Status</th>
            <th scope="col"><span className="sr-only">Trade</span></th>
          </tr>
        </thead>
        <tbody>
          {market.symbols.map(([sym, name, icon]) => {
            const a = assets?.[sym];
            const st = statusOf(a, loading);
            const quoted = st.key === 'live' || st.key === 'delayed';
            const ch = a?.change24h;
            return (
              <tr key={sym}>
                <td>
                  <div className="pub-inst">
                    <span className="pub-inst-icon" style={(a?.icon || icon).length > 2 ? { fontSize: '.56rem' } : undefined}>{a?.icon || icon}</span>
                    <div>
                      <div className="pub-inst-name">{a?.name || name}</div>
                      <span className="sub">{sym}</span>
                    </div>
                  </div>
                </td>
                <td className="num">{quoted ? fmtPrice(a.bid, a.category) : '—'}</td>
                <td className="num">{quoted ? fmtPrice(a.ask, a.category) : '—'}</td>
                <td className="num">{quoted ? spreadCell(a) : '—'}</td>
                <td className={`num hide-sm${quoted && ch != null ? (ch >= 0 ? ' pub-up' : ' pub-down') : ''}`}>
                  {quoted && ch != null ? `${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%` : '—'}
                </td>
                <td><span className={`pub-status ${st.key}`}>{st.label}</span></td>
                <td>
                  <Link href={`/trade?asset=${sym}`} className="pub-trade-link" aria-label={`Trade ${a?.name || name}`} title={`Trade ${a?.name || name}`}>
                    <Icon name="arrow" size={15} />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Markets(props) {
  const { assets, updatedAt, failed } = useLivePrices(30000);
  const cfg = useTradingConfig();
  const loading = !assets && !failed;

  return (
    <PublicLayout {...props} title="Markets" description="Live Buy and Sell prices, spreads and contract specifications for forex, gold, silver, crypto and US stocks on Bitway FX Markets.">
      <style>{`
        .mk-meta { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; margin-bottom: .85rem; font-size: .78rem; color: var(--text3); }
        .mk-meta .live-dot { width: 6px; height: 6px; }
        .mk-fresh { display: inline-flex; align-items: center; gap: .4rem; }
        .mk-points { margin-bottom: 1.75rem; }
        .mk-points .pub-card { padding: 1.2rem 1.25rem; display: flex; gap: .9rem; align-items: flex-start; }
        .mk-points .pub-icon { margin-bottom: 0; width: 40px; height: 40px; flex-shrink: 0; }
        .mk-points h3 { font-size: .95rem; margin-bottom: .25rem; }
        .mk-trade { margin-top: 1.5rem; display: flex; gap: .75rem; flex-wrap: wrap; align-items: center; }`}</style>

      <PageHero
        eyebrow="Markets"
        icon="chart"
        title={<>Forex, metals, crypto and <span className="accent">US stocks</span></>}
        lead="17 instruments, one USDT balance. The Buy and Sell prices below come from the same price feed as the trading terminal and refresh every 30 seconds."
      >
        <div className="pub-chips">
          {MARKETS.map(m => (
            <a key={m.id} href={`#${m.id}`} className="pub-chip">{m.title} <span style={{ color: 'var(--text3)' }}>{m.symbols.length}</span></a>
          ))}
        </div>
      </PageHero>

      {MARKETS.map((m, i) => (
        <section key={m.id} id={m.id} className={i % 2 === 1 ? 'pub-band' : undefined}>
          <div className="pub-section">
            <SectionHead tag={m.title} icon="chart" title={m.heading} desc={m.intro} />
            <div className="pub-grid c3 mk-points">
              {m.points.map(p => (
                <div key={p.title} className="pub-card flat">
                  <div className="pub-icon"><Icon name={p.icon} size={18} /></div>
                  <div>
                    <h3>{p.title}</h3>
                    <p>{p.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mk-meta">
              <span>Live prices</span>
              <span className="mk-fresh">
                {failed && !assets ? 'Prices are unavailable right now' : updatedAt ? <><span className="live-dot" /> Updated {new Date(updatedAt).toLocaleTimeString()}</> : 'Loading prices…'}
              </span>
            </div>
            <PriceTable market={m} assets={assets} loading={loading} />

            <h3 className="pub-subtitle">Contract specifications</h3>
            <dl className="pub-specs">
              {m.specs(cfg).map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>

            <div className="mk-trade">
              <Link href={`/trade?asset=${m.symbols[0][0]}`} className="btn btn-primary">Trade {m.title} <Icon name="arrow" size={16} /></Link>
              <Link href="/resources#basics" className="pub-link">How lots, pips and spreads work</Link>
            </div>
          </div>
        </section>
      ))}

      <section className="pub-band">
        <div className="pub-section" style={{ paddingTop: '3rem', paddingBottom: '3rem' }}>
          <div className="pub-callout">
            <Icon name="info" size={18} />
            <div>
              <strong>About these prices.</strong> Prices on this page refresh every 30 seconds and are for information. When you place an
              order it fills at the live price at that moment, which can differ slightly. <strong>Paused</strong> means the live price
              feed for that instrument isn&apos;t available right now, so trading on it is paused until it returns.
              <strong> Delayed</strong> means the price shown may be a little old; your order still fills at a fresh price or is refused.
            </div>
          </div>
        </div>
      </section>

      <section className="pub-cta">
        <div className="pub-cta-inner">
          <h2>Trade all four markets from one account</h2>
          <p>One USDT balance for forex, gold, silver, crypto and US stocks.</p>
          <div className="pub-ctas">
            <AccountCta walletConnected={props.walletConnected} onSignup={props.onSignup} />
            <Link href="/platform" className="btn btn-secondary">See the platform</Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
