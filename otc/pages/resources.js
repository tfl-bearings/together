import Link from 'next/link';
import PublicLayout, { AccountCta, PageHero, SectionHead } from '../components/PublicLayout';
import Icon from '../components/Icon';
import { useTradingConfig, Val, usd, pct, spreadGap } from '../components/publicData';
import { FOREX_SPECS, MARGIN_PER_MICRO_LOT } from '../lib/forexSpecs';
import { ALGOBOT_SUBSCRIPTION_DAYS } from '../lib/limits';

// Guides use this platform's real contract sizes, margin and settings. Worked
// examples use round, made-up prices and are labelled as examples.

const FX = FOREX_SPECS.EURUSD;
const GOLD = FOREX_SPECS.GOLD;
const pipValueMicro = 0.01 * FX.contractSize * FX.pipSize;   // $0.10
const money = n => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Stop-out example: $100 balance, 0.04 lot of gold.
const EX_BALANCE = 100;
const EX_LOTS = 0.04;
const EX_MARGIN = Math.round(EX_LOTS * 100) * MARGIN_PER_MICRO_LOT;   // $20
const EX_OZ = +(EX_LOTS * GOLD.contractSize).toFixed(4);              // 4 oz
const OZ_005 = +(0.05 * GOLD.contractSize).toFixed(4);                 // ounces in 0.05 lot

const ORDER_TYPES = [
  ['Market Buy', 'Opens straight away at the current Buy price (ask).', 'You want to buy now.'],
  ['Market Sell', 'Opens straight away at the current Sell price (bid).', 'You want to sell now.'],
  ['Buy Limit', 'Buys when the Buy price falls to your level or lower. Set it below the current Buy price.', 'Buying a dip.'],
  ['Sell Limit', 'Sells when the Sell price rises to your level or higher. Set it above the current Sell price.', 'Selling a rally.'],
  ['Buy Stop', 'Buys when the Buy price rises to your level. Set it above the current Buy price.', 'Buying a breakout.'],
  ['Sell Stop', 'Sells when the Sell price falls to your level. Set it below the current Sell price.', 'Selling a breakdown.'],
  ['Stop loss', 'Closes an open position when the price moves against you to your level.', 'Limiting a loss.'],
  ['Take profit', 'Closes an open position when the price reaches your target.', 'Locking in a gain.'],
];

const GLOSSARY = [
  ['Ask (Buy price)', 'The price you pay to open a buy position, and the price a sell position closes at.'],
  ['Bid (Sell price)', 'The price you get to open a sell position, and the price a buy position closes at.'],
  ['Spread', 'The gap between the Buy and Sell price. It is the main cost of a trade.'],
  ['Lot', `A unit of position size. 1 forex lot is ${FX.contractSize.toLocaleString('en-US')} units of the base currency; 1 gold or silver lot is ${GOLD.contractSize} troy ounces.`],
  ['Pip', 'The standard unit of a currency price move: 0.0001 for most pairs and 0.01 for USD/JPY.'],
  ['Long', 'A buy position. It gains when the price rises.'],
  ['Short', 'A sell position. It gains when the price falls.'],
  ['Floating P/L', 'The profit or loss of a position that is still open. It becomes real when the position closes.'],
  ['Balance', 'Your money after closed trades, deposits, withdrawals and fees, without open positions.'],
  ['Equity', 'Balance plus the floating profit or loss of open positions.'],
  ['Margin', 'Money set aside to keep a position open.'],
  ['Free margin', 'Equity minus margin.'],
  ['Margin level', 'Equity divided by margin, as a percentage.'],
  ['Stop-out', 'Automatic closing of your most-losing position when the margin level falls to the stop-out level.'],
  ['Stop loss', 'A level at which a losing position is closed automatically.'],
  ['Take profit', 'A level at which a winning position is closed automatically.'],
  ['Pending order', 'An order that opens a position only when the price reaches a level you set.'],
  ['Overnight fee', 'A small daily charge on positions that are open at 00:00 UTC.'],
  ['Counterparty', 'The party on the other side of your trade.'],
  ['USDT', 'Tether, a US-dollar stablecoin. It is the currency of every account here.'],
  ['BEP-20 / TRC-20', 'Token standards on BNB Smart Chain and TRON. Deposits are accepted on both; withdrawals are sent on BEP-20.'],
  ['KYC', 'Know Your Customer: the one-time identity check required before your first withdrawal.'],
];

const LEGAL = [
  { href: '/terms', title: 'Terms of Service', desc: 'The agreement between you and Bitget FX Markets.' },
  { href: '/risk-disclaimer', title: 'Risk Disclaimer', desc: 'The risks of trading and how trades are executed.' },
  { href: '/privacy', title: 'Privacy Policy', desc: 'What data we collect and how it is used.' },
  { href: '/refund-policy', title: 'Refund Policy', desc: 'How deposits, withdrawals and refunds are handled.' },
];

const TOPICS = [
  ['basics', 'Trading Basics'], ['risk', 'Margin & Risk'], ['orders', 'Order Types'], ['costs', 'Costs'], ['glossary', 'Glossary'], ['legal', 'Legal'],
];

export default function Resources(props) {
  const cfg = useTradingConfig();
  const so = cfg?.stopOutLevelPercent;
  const soEquity = so != null ? (EX_MARGIN * so) / 100 : null;
  const soLoss = soEquity != null ? EX_BALANCE - soEquity : null;

  return (
    <PublicLayout {...props} title="Learning Center" description="Plain-language guides to lots, pips, spreads, margin, stop-out and order types, using the real rules of the Bitget FX Markets platform.">
      <style>{`
        .rs-lessons { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1.25rem; }
        .rs-lesson { padding: 1.75rem 1.6rem; border-radius: 18px; background: var(--surface2); border: 1px solid var(--border); }
        .rs-lesson h3 { font-size: 1.1rem; font-weight: 700; letter-spacing: -.02em; margin-bottom: .75rem; display: flex; align-items: center; gap: .6rem; }
        .rs-lesson h3 .pub-icon { width: 34px; height: 34px; margin: 0; border-radius: 10px; }
        .rs-formula { font-family: var(--font-mono); font-size: .84rem; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: .65rem .85rem; margin-top: .75rem; line-height: 1.8; }
        .rs-gloss { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1px; background: var(--border); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; }
        .rs-gloss > div { background: var(--surface2); padding: 1rem 1.15rem; }
        .rs-gloss dt { font-weight: 700; font-size: .9rem; margin-bottom: .25rem; }
        .rs-gloss dd { font-size: .85rem; color: var(--text2); line-height: 1.6; }
        .rs-legal a.pub-card { display: block; }
        .rs-legal h3 { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
        @media (max-width: 860px) { .rs-lessons, .rs-gloss { grid-template-columns: 1fr; } }
      `}</style>

      <PageHero
        eyebrow="Learning Center"
        icon="list"
        title={<>Learn how trading <span className="accent">works here</span></>}
        lead="Short, practical guides to lots, pips, spreads, margin and orders, using the exact rules and numbers of this platform."
      >
        <div className="pub-chips">
          {TOPICS.map(([id, label]) => <a key={id} href={`#${id}`} className="pub-chip">{label}</a>)}
        </div>
      </PageHero>

      <section id="basics" className="pub-section">
        <SectionHead tag="Trading Basics" icon="sliders" title="The building blocks of every trade" />
        <div className="rs-lessons">
          <article className="rs-lesson pub-prose">
            <h3><span className="pub-icon"><Icon name="sliders" size={17} /></span>Lots: how position size works</h3>
            <p>Gold, silver and forex positions are measured in lots. Crypto and US stocks use a USDT amount instead.</p>
            <ul>
              <li><strong>Forex:</strong> 1 lot = {FX.contractSize.toLocaleString('en-US')} units of the base currency, so 0.01 lot = {(FX.contractSize / 100).toLocaleString('en-US')} units.</li>
              <li><strong>Gold and silver:</strong> 1 lot = {GOLD.contractSize} troy ounces, so 0.01 lot = {GOLD.contractSize / 100} oz.</li>
              <li><strong>Margin:</strong> each 0.01 lot needs ${MARGIN_PER_MICRO_LOT} of margin.</li>
            </ul>
            <div className="pub-example">
              <span className="pub-example-label">Example</span>
              0.10 lot of EUR/USD is {(FX.contractSize / 10).toLocaleString('en-US')} euros and uses <b>${10 * MARGIN_PER_MICRO_LOT}</b> of margin.
              0.05 lot of gold is {OZ_005} ounces and uses <b>${5 * MARGIN_PER_MICRO_LOT}</b> of margin.
            </div>
          </article>

          <article className="rs-lesson pub-prose">
            <h3><span className="pub-icon"><Icon name="chart" size={17} /></span>Pips and price moves</h3>
            <p>A pip is the standard unit of a currency price move: 0.0001 for most pairs and 0.01 for USD/JPY.</p>
            <ul>
              <li>On EUR/USD, GBP/USD and AUD/USD one pip is worth <strong>${pipValueMicro.toFixed(2)}</strong> per 0.01 lot, ${(pipValueMicro * 10).toFixed(2)} per 0.10 lot and ${(pipValueMicro * 100).toFixed(2)} per lot.</li>
              <li>On USD/JPY, USD/CAD and USD/CHF the dollar value of a pip changes with the exchange rate.</li>
              <li>Gold and silver are simpler: 0.01 lot gains or loses <strong>${GOLD.contractSize / 100}</strong> for every $1 the price moves.</li>
            </ul>
            <div className="pub-example">
              <span className="pub-example-label">Example</span>
              You buy 0.10 lot of EUR/USD at 1.1000 and later close it when the Sell price is 1.1050, 50 pips higher.
              Profit: 50 pips × ${(pipValueMicro * 10).toFixed(2)} = <b>$50.00</b>.
            </div>
          </article>

          <article className="rs-lesson pub-prose">
            <h3><span className="pub-icon"><Icon name="bolt" size={17} /></span>Bid, ask and spread</h3>
            <p>Every instrument has two prices. You <strong>buy at the ask</strong> (the higher, Buy price) and <strong>sell at the bid</strong> (the lower, Sell price).</p>
            <p>A buy position closes at the Sell price and a sell position closes at the Buy price. The gap between the two is the spread, so a new position starts with a small loss equal to the spread.</p>
            <div className="rs-formula">
              Gold: <Val v={cfg?.goldSpreadUsd} f={usd} /> gap (fixed)<br />
              Silver, forex: <Val v={cfg && spreadGap(cfg.lotSpreadPercent)} f={pct} /> gap<br />
              Crypto, US stocks: <Val v={cfg && spreadGap(cfg.spreadPercent)} f={pct} /> gap
            </div>
          </article>

          <article className="rs-lesson pub-prose">
            <h3><span className="pub-icon"><Icon name="refresh" size={17} /></span>Going long and short</h3>
            <p><strong>Buy (long)</strong> if you expect the price to rise. <strong>Sell (short)</strong> if you expect it to fall. Both directions are available on every instrument and work the same way.</p>
            <div className="pub-example">
              <span className="pub-example-label">Example</span>
              You sell 0.05 lot of gold at $4,000.00 and close it when the Buy price is $3,980.00. Gold fell $20 and you hold {OZ_005} oz,
              so your profit is {OZ_005} × $20 = <b>${(OZ_005 * 20).toFixed(2)}</b>.
            </div>
          </article>
        </div>
      </section>

      <section id="risk" className="pub-band">
        <div className="pub-section">
          <SectionHead tag="Margin & Risk" icon="shield" title="Margin, equity and stop-out" desc="How your account is measured while positions are open, and what happens when losses grow." />
          <div className="rs-lessons">
            <article className="rs-lesson pub-prose">
              <h3><span className="pub-icon"><Icon name="list" size={17} /></span>The account formulas</h3>
              <p>Three numbers tell you how much room your account has:</p>
              <div className="rs-formula">
                Equity = Balance + floating P/L<br />
                Free margin = Equity − Margin<br />
                Margin level = Equity ÷ Margin × 100%
              </div>
              <p>Unrealised profit counts towards equity, but it can only be used for new trades or withdrawn once the position is closed.</p>
            </article>

            <article className="rs-lesson pub-prose">
              <h3><span className="pub-icon"><Icon name="alert" size={17} /></span>Stop-out</h3>
              <p>
                If your margin level falls to the stop-out level of <strong><Val v={so} f={v => `${v}%`} /></strong>, the platform closes your
                most-losing position, then repeats until the margin level is back above it. Accounts are checked every minute, so in a fast
                market the loss at closing can be larger than at the stop-out level.
              </p>
              <div className="pub-example">
                <span className="pub-example-label">Example</span>
                Balance {money(EX_BALANCE)}. You buy {EX_LOTS} lot of gold, which uses {money(EX_MARGIN)} of margin. If gold falls far enough to
                cost you <b><Val v={soLoss} f={money} /></b> ({soLoss != null ? `$${(soLoss / EX_OZ).toFixed(2)} on ${EX_OZ} oz` : '…'}),
                equity drops to <Val v={soEquity} f={money} />, a margin level of <Val v={so} f={v => `${v}%`} />, and the position is closed.
              </div>
            </article>

            <article className="rs-lesson pub-prose">
              <h3><span className="pub-icon"><Icon name="shield" size={17} /></span>Negative balance protection</h3>
              <p>
                While several positions are open, a loss on one can take your balance below zero, because your other positions still back
                the account. When your <strong>last</strong> open position closes, any negative balance is reset to zero.
              </p>
            </article>

            <article className="rs-lesson pub-prose">
              <h3><span className="pub-icon"><Icon name="check" size={17} /></span>Managing risk</h3>
              <ul>
                <li>Decide how much you are prepared to lose before you open a trade, and size the position to match.</li>
                <li>Use a stop loss. It is checked every minute and closes at the market price, so a fast move can cost more than planned.</li>
                <li>Keep free margin in reserve instead of using it all on one trade.</li>
                <li>Practise in the demo account before trading live.</li>
                <li>Only trade with money you can afford to lose.</li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section id="orders" className="pub-section">
        <SectionHead tag="Order Types" icon="hourglass" title="Market, limit and stop orders" desc="Pending orders are checked every two minutes and fill at the market price once triggered. They are available on live accounts." />
        <div className="pub-table-wrap">
          <table className="pub-table">
            <thead>
              <tr><th scope="col">Order</th><th scope="col">What it does</th><th scope="col" className="hide-sm">Typical use</th></tr>
            </thead>
            <tbody>
              {ORDER_TYPES.map(([name, what, use]) => (
                <tr key={name}>
                  <td style={{ fontWeight: 600 }}>{name}</td>
                  <td style={{ whiteSpace: 'normal', color: 'var(--text2)', minWidth: 240 }}>{what}</td>
                  <td className="hide-sm" style={{ whiteSpace: 'normal', color: 'var(--text2)' }}>{use}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="costs" className="pub-band">
        <div className="pub-section">
          <SectionHead tag="Costs" icon="wallet" title="What trading costs" desc="Every charge on the platform, with the current amounts." />
          <div className="pub-table-wrap">
            <table className="pub-table">
              <thead>
                <tr><th scope="col">Cost</th><th scope="col">Amount</th><th scope="col" className="hide-sm">When</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ fontWeight: 600 }}>Spread</td>
                  <td style={{ whiteSpace: 'normal' }}><Val v={cfg?.goldSpreadUsd} f={usd} /> on gold; <Val v={cfg && spreadGap(cfg.lotSpreadPercent)} f={pct} /> on silver and forex; <Val v={cfg && spreadGap(cfg.spreadPercent)} f={pct} /> on crypto and US stocks</td>
                  <td className="hide-sm" style={{ whiteSpace: 'normal', color: 'var(--text2)' }}>Built into the Buy and Sell prices</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>Overnight fee</td>
                  <td style={{ whiteSpace: 'normal' }}><Val v={cfg?.overnightFeePercent} f={pct} /> of the position&apos;s margin (gold, silver, forex) or size (crypto, stocks)</td>
                  <td className="hide-sm" style={{ whiteSpace: 'normal', color: 'var(--text2)' }}>Each night a position is open at 00:00 UTC</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>Withdrawal fee</td>
                  <td style={{ whiteSpace: 'normal' }}><Val v={cfg?.withdrawalFeeUsdt} f={usd} /> USDT per withdrawal</td>
                  <td className="hide-sm" style={{ whiteSpace: 'normal', color: 'var(--text2)' }}>Added to the amount you withdraw</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>Deposits</td>
                  <td style={{ whiteSpace: 'normal' }}>No fee from us</td>
                  <td className="hide-sm" style={{ whiteSpace: 'normal', color: 'var(--text2)' }}>Your wallet&apos;s network fee still applies</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>Commission</td>
                  <td>None</td>
                  <td className="hide-sm" style={{ color: 'var(--text2)' }}>—</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>AlgoBot (optional)</td>
                  <td style={{ whiteSpace: 'normal' }}><Val v={cfg?.algobotPriceUsdt} f={usd} /> USDT per {ALGOBOT_SUBSCRIPTION_DAYS} days</td>
                  <td className="hide-sm" style={{ whiteSpace: 'normal', color: 'var(--text2)' }}>Only if you subscribe</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="glossary" className="pub-section">
        <SectionHead tag="Glossary" icon="list" title="Trading terms in plain words" />
        <dl className="rs-gloss">
          {GLOSSARY.map(([term, def]) => (
            <div key={term}><dt>{term}</dt><dd>{def}</dd></div>
          ))}
        </dl>
      </section>

      <section id="legal" className="pub-band">
        <div className="pub-section">
          <SectionHead tag="Legal" icon="shield" title="Legal documents" desc="Please read these before you deposit." />
          <div className="pub-grid c4 rs-legal">
            {LEGAL.map(l => (
              <Link key={l.href} href={l.href} className="pub-card">
                <h3>{l.title} <Icon name="arrow" size={16} /></h3>
                <p>{l.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-cta">
        <div className="pub-cta-inner">
          <h2>Put it into practice</h2>
          <p>Try everything on this page in the demo account, with virtual funds and live prices.</p>
          <div className="pub-ctas">
            <AccountCta walletConnected={props.walletConnected} onSignup={props.onSignup} />
            <Link href="/faq" className="btn btn-secondary">Read the FAQ</Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
