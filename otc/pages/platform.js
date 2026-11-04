import Link from 'next/link';
import PublicLayout, { AccountCta, PageHero, SectionHead } from '../components/PublicLayout';
import Icon from '../components/Icon';
import { useTradingConfig, Val, usd } from '../components/publicData';
import { COPY } from '../lib/siteCopy';
import { MARGIN_PER_MICRO_LOT } from '../lib/forexSpecs';
import { DEMO_BALANCE_MIN, DEMO_BALANCE_MAX, BINARY_DURATIONS_SECONDS, ALGOBOT_SUBSCRIPTION_DAYS } from '../lib/limits';

// How the platform works, described from the code: the cron schedules in
// vercel.json (stop loss / take profit / stop-out every minute, pending orders
// every 2 minutes, binaries settled every minute) and the settlement rules in
// lib/settleTrade.js and lib/accountMargin.js.

const durationLabel = s => (s < 60 ? `${s} seconds` : s < 3600 ? `${s / 60} minute${s === 60 ? '' : 's'}` : `${s / 3600} hour${s === 3600 ? '' : 's'}`);
const shortestBinary = durationLabel(Math.min(...BINARY_DURATIONS_SECONDS));
const longestBinary = durationLabel(Math.max(...BINARY_DURATIONS_SECONDS));

const FEATURES = [
  { icon: 'chart', title: 'Live charts', desc: 'TradingView charts for forex, metals and stocks, and live candle charts with drawing tools for crypto.' },
  { icon: 'bolt', title: 'Buy at ask, sell at bid', desc: 'Both prices are on screen with the spread between them, so you see the cost before you trade.' },
  { icon: 'sliders', title: 'Lots or amount', desc: 'Gold, silver and forex are sized in lots from 0.01; crypto and stocks by USDT amount.' },
  { icon: 'shield', title: 'Stop loss & take profit', desc: 'Set them when you open a position, or add and change them while it is open.' },
  { icon: 'hourglass', title: 'Pending orders', desc: 'Buy Limit, Sell Limit, Buy Stop and Sell Stop on every instrument in your live account.' },
  { icon: 'list', title: 'Live account metrics', desc: 'Balance, equity, margin, free margin and margin level, updated as prices move.' },
  { icon: 'inbox', title: 'Trade history', desc: 'Every closed trade with its entry, exit, volume, result and the reason it closed.' },
  { icon: 'external', title: 'Desktop and mobile', desc: 'Runs in any modern browser, with a layout made for phones. Nothing to install.' },
];

const STEPS = [
  { title: 'Choose an instrument', desc: 'Pick from forex, metals, crypto or US stocks.' },
  { title: 'Set your size', desc: 'Enter lots from 0.01, or a USDT amount. Before you confirm you see the margin, the spread cost and your free margin after the trade.' },
  { title: 'Add protection', desc: 'Optionally set a stop loss and a take profit.' },
  { title: 'Buy or sell', desc: 'Buy at the ask or sell at the bid, then close the position whenever you choose.' },
];

// Illustrative numbers only, labelled as an example on the page.
const EXAMPLE = { balance: 1000, floating: 42.5, margin: 50 };
const exEquity = EXAMPLE.balance + EXAMPLE.floating;
const exFree = exEquity - EXAMPLE.margin;
const exLevel = (exEquity / EXAMPLE.margin) * 100;
const money = n => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Platform(props) {
  const cfg = useTradingConfig();
  const stopOut = <Val v={cfg?.stopOutLevelPercent} f={v => `${v}%`} />;

  return (
    <PublicLayout {...props} title="Platform" description="The Bitway FX Markets web trader: live charts, lot sizing, pending orders, stop loss and take profit, and a live view of your margin, in your browser.">
      <style>{`
        .pf-bar { display: grid; grid-template-columns: repeat(5, 1fr); gap: 1px; background: var(--border); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; }
        .pf-bar > div { background: var(--surface2); padding: 1rem 1.1rem; }
        .pf-bar-k { font-size: .7rem; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--text3); }
        .pf-bar-v { font-family: var(--font-mono); font-variant-numeric: tabular-nums; font-size: 1.05rem; font-weight: 700; margin-top: .3rem; }
        .pf-example-tag { display: inline-flex; margin-bottom: .75rem; font-size: .68rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); }
        .pf-defs { margin-top: 1.5rem; }
        .pf-exec .pub-card h3 { display: flex; align-items: center; gap: .5rem; }
        @media (max-width: 860px) { .pf-bar { grid-template-columns: repeat(2, 1fr); } .pf-bar > div:last-child { grid-column: 1 / -1; } }
      `}</style>

      <PageHero
        eyebrow="Platform"
        icon="chart"
        title={<>The Bitway FX <span className="accent">Web Trader</span></>}
        lead="Charts, one-click Buy and Sell, lot sizing, pending orders, stop loss and take profit, and a live view of your margin. All in your browser, with nothing to install."
      >
        <div className="pub-ctas">
          <AccountCta walletConnected={props.walletConnected} onSignup={props.onSignup} />
          <a href="#execution" className="btn btn-secondary">How orders are filled</a>
        </div>
      </PageHero>

      <section id="web-trader" className="pub-section">
        <SectionHead tag="Web Trader" icon="bolt" title="Everything you need on one screen" desc="One terminal for every market, with the tools active traders rely on." />
        <div className="pub-grid c4">
          {FEATURES.map(f => (
            <div key={f.title} className="pub-card">
              <div className="pub-icon"><Icon name={f.icon} size={20} /></div>
              <h3>{f.title}</h3>
              <p>{f.desc}</p>
            </div>
          ))}
        </div>

        <h3 className="pub-subtitle" style={{ textAlign: 'center', marginTop: '3.5rem' }}>Place a trade in four steps</h3>
        <div className="pub-steps">
          {STEPS.map((s, i) => (
            <div key={s.title} className="pub-step">
              <div className="pub-step-num">{i + 1}</div>
              <h3>{s.title}</h3>
              <p>{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="account" className="pub-band">
        <div className="pub-section">
          <SectionHead tag="Account & Margin" icon="list" title="Your account at a glance"
            desc="The account bar on the trade page shows five numbers. Here is what each one means." />

          <span className="pf-example-tag">Example account</span>
          <div className="pf-bar" aria-label="Example account bar">
            <div><div className="pf-bar-k">Balance</div><div className="pf-bar-v">{money(EXAMPLE.balance)}</div></div>
            <div><div className="pf-bar-k">Equity</div><div className="pf-bar-v">{money(exEquity)}</div></div>
            <div><div className="pf-bar-k">Margin</div><div className="pf-bar-v">{money(EXAMPLE.margin)}</div></div>
            <div><div className="pf-bar-k">Free margin</div><div className="pf-bar-v">{money(exFree)}</div></div>
            <div><div className="pf-bar-k">Margin level</div><div className="pf-bar-v">{Math.round(exLevel).toLocaleString('en-US')}%</div></div>
          </div>
          <p className="pub-note" style={{ marginTop: '.6rem' }}>
            An account with a {money(EXAMPLE.balance)} balance, one position using {money(EXAMPLE.margin)} of margin, and {money(EXAMPLE.floating)} of floating profit.
          </p>

          <dl className="pub-specs pf-defs">
            <div><dt>Balance</dt><dd>Your money after closed trades, deposits, withdrawals and fees. It doesn&apos;t include the profit or loss of open positions.</dd></div>
            <div><dt>Equity</dt><dd>Balance plus the floating profit or loss of your open positions.</dd></div>
            <div><dt>Margin</dt><dd>The amount set aside for open positions: ${MARGIN_PER_MICRO_LOT} per 0.01 lot for gold, silver and forex, and the full position size for crypto and stocks.</dd></div>
            <div><dt>Free margin</dt><dd>Equity minus margin. New trades and withdrawals can use it, except unrealised profit, which becomes available once the position is closed.</dd></div>
            <div><dt>Margin level</dt><dd>Equity divided by margin, as a percentage. The lower it gets, the closer the account is to a stop-out.</dd></div>
            <div><dt>Stop-out</dt><dd>If your margin level falls to {stopOut}, the platform closes your most-losing position, and repeats until the level is back above {stopOut}. It is checked every minute.</dd></div>
            <div><dt>Negative balance protection</dt><dd>When your last open position closes, any negative balance is reset to zero.</dd></div>
          </dl>
          <p style={{ marginTop: '1.25rem' }}>
            <Link href="/resources#risk" className="pub-link">Worked examples of margin and stop-out <Icon name="arrow" size={15} /></Link>
          </p>
        </div>
      </section>

      <section id="execution" className="pub-section pf-exec">
        <SectionHead tag="Execution" icon="clock" title="How orders are filled" desc="What happens to your order, and when. No fine print." />
        <div className="pub-grid c2">
          <div className="pub-card flat">
            <h3><Icon name="bolt" size={18} /> Market orders</h3>
            <p>Your order fills at the live price when it reaches our server: Buy at the ask, Sell at the bid. If no live price is available, the order is refused rather than filled at an old price.</p>
          </div>
          <div className="pub-card flat">
            <h3><Icon name="shield" size={18} /> Stop loss and take profit</h3>
            <p>Checked every minute against the closing price: the bid for buy positions, the ask for sell positions. When a level is reached, the position closes at the market price at that moment, which can be worse than your level when prices move fast.</p>
          </div>
          <div className="pub-card flat">
            <h3><Icon name="hourglass" size={18} /> Pending orders</h3>
            <p>Checked every two minutes. Buy orders trigger on the ask and sell orders on the bid. Once triggered, the order fills at the market price at that moment, which can differ from your trigger price.</p>
          </div>
          <div className="pub-card flat">
            <h3><Icon name="info" size={18} /> Who is on the other side</h3>
            <p>{COPY.homeExecTitle} The <Link href="/risk-disclaimer" className="pub-link" style={{ display: 'inline' }}>Risk Disclaimer</Link> explains what that means for you.</p>
          </div>
        </div>
      </section>

      <section id="demo" className="pub-band">
        <div className="pub-section">
          <div className="pub-split">
            <div className="pub-prose">
              <div className="pub-tag"><Icon name="refresh" size={13} /> Demo account</div>
              <h2 className="pub-title">Practise without risking money</h2>
              <p>
                Choose a virtual balance from ${DEMO_BALANCE_MIN.toLocaleString('en-US')} to ${DEMO_BALANCE_MAX.toLocaleString('en-US')} and
                trade at the same live prices as real accounts. Demo trades never touch your real balance, and you can reset the demo
                balance whenever you like.
              </p>
              <p>Market orders, stop loss, take profit and binary trades all work in demo. Pending orders are available on live accounts only.</p>
            </div>
            <div className="pub-card flat">
              <div className="pub-icon"><Icon name="check" size={20} /></div>
              <h3>Try it in three clicks</h3>
              <p>Create a free account, open the trade page and switch to demo. No deposit needed.</p>
              <div style={{ marginTop: '1.1rem' }}>
                <AccountCta walletConnected={props.walletConnected} onSignup={props.onSignup} label="Create a free account" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="pub-section">
        <SectionHead tag="More ways to trade" icon="sliders" title="Binary trades and AlgoBot" />
        <div className="pub-grid c2">
          <div className="pub-card flat">
            <div className="pub-icon"><Icon name="clock" size={20} /></div>
            <h3>Binary trades</h3>
            <p>
              Pick Up or Down and a duration from {shortestBinary} to {longestBinary}. If the price when the trade is settled is above (Up) or
              below (Down) your opening price, you get your stake back plus <Val v={cfg?.binaryPayoutPercent} f={v => `${v}%`} />. Otherwise
              you lose the stake. An unchanged price counts as a loss.
            </p>
            <p>Trades are settled within about a minute after they expire, at the price at that moment.</p>
          </div>
          <div className="pub-card flat">
            <div className="pub-icon"><Icon name="bot" size={20} /></div>
            <h3>AlgoBot</h3>
            <p>
              An automated, momentum-based trading algorithm, available by subscription for <Val v={cfg?.algobotPriceUsdt} f={usd} /> USDT
              per {ALGOBOT_SUBSCRIPTION_DAYS} days. AlgoBot&apos;s trades are routed to the Binance exchange, so they are exposed to live
              market conditions, including slippage.
            </p>
            <p>Like any strategy, it can lose money. Past results don&apos;t guarantee future ones.</p>
          </div>
        </div>
      </section>

      <section className="pub-band">
        <div className="pub-section">
          <SectionHead tag="Security" icon="shield" title="Protecting your account" />
          <div className="pub-grid c4">
            <div className="pub-card flat">
              <div className="pub-icon"><Icon name="logout" size={20} /></div>
              <h3>Two ways to sign in</h3>
              <p>Email and password, or an EVM wallet such as MetaMask: you sign a message to log in, which never costs gas.</p>
            </div>
            <div className="pub-card flat">
              <div className="pub-icon"><Icon name="check" size={20} /></div>
              <h3>Verified withdrawals</h3>
              <p>Verify your identity once, with a passport, driver&apos;s license or national ID card, before your first withdrawal.</p>
            </div>
            <div className="pub-card flat">
              <div className="pub-icon"><Icon name="list" size={20} /></div>
              <h3>Withdrawal allow-list</h3>
              <p>Lock withdrawals to addresses you have approved in Settings, so funds can only go where you chose.</p>
            </div>
            <div className="pub-card flat">
              <div className="pub-icon"><Icon name="clock" size={20} /></div>
              <h3>Reviewed payouts</h3>
              <p>Every withdrawal is checked by our team before the USDT is sent.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="pub-cta">
        <div className="pub-cta-inner">
          <h2>See it for yourself</h2>
          <p>Open an account, practise in demo, and trade live when you are ready.</p>
          <div className="pub-ctas">
            <AccountCta walletConnected={props.walletConnected} onSignup={props.onSignup} />
            <Link href="/markets" className="btn btn-secondary">View markets</Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
