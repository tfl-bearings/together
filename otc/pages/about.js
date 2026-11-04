import Link from 'next/link';
import PublicLayout, { AccountCta, PageHero, SectionHead } from '../components/PublicLayout';
import Icon from '../components/Icon';
import { COPY } from '../lib/siteCopy';
import { MARGIN_PER_MICRO_LOT } from '../lib/forexSpecs';

// Everything on this page describes what the platform actually does today.
// No founding dates, team sizes, licences, office addresses, user counts or
// testimonials: none of those are on record, so none are claimed.

const WHY = [
  { icon: 'wallet', title: 'One USDT balance', desc: 'Forex, gold, silver, crypto and US stocks all trade from the same USDT balance. No conversions and no separate account for each market.' },
  { icon: 'sliders', title: 'Lots for gold and forex', desc: `Set your volume in lots from 0.01, with $${MARGIN_PER_MICRO_LOT} of margin per 0.01 lot. You buy at the ask and sell at the bid, the way forex traders expect.` },
  { icon: 'chart', title: 'Costs shown before you trade', desc: 'Every instrument shows its Buy price, Sell price and the spread between them. There is no commission on top.' },
  { icon: 'shield', title: 'Stop loss and take profit', desc: 'Add a stop loss or take profit when you open a position, or at any time while it is open.' },
  { icon: 'list', title: 'Your account in numbers', desc: 'Balance, equity, margin, free margin and margin level update live while you trade, so you always know where you stand.' },
  { icon: 'refresh', title: 'Practise first', desc: 'Open a demo account with virtual funds and learn the platform before you deposit.' },
];

const PRINCIPLES = [
  { icon: 'bolt', title: 'Live prices or no trade', desc: 'If the price feed for an instrument stops updating, trading on it pauses until live prices return. Orders are not filled at an old price just to keep the market open.' },
  { icon: 'info', title: 'Clear about our role', desc: `${COPY.homeExecTitle} Our Risk Disclaimer explains what this means for you, in plain language.` },
  { icon: 'clock', title: 'Every withdrawal is checked', desc: 'Our team reviews each withdrawal before it is sent. Identity verification is needed once, before your first withdrawal, and you can lock withdrawals to addresses you trust.' },
];

const PLATFORM = [
  { icon: 'external', title: 'Nothing to install', desc: 'The platform runs in your web browser on desktop and mobile.' },
  { icon: 'chart', title: 'Live charts', desc: 'TradingView charts for forex, metals and stocks, and live candle charts with drawing tools for crypto.' },
  { icon: 'hourglass', title: 'Pending orders', desc: 'Buy Limit, Sell Limit, Buy Stop and Sell Stop orders on every instrument in your live account.' },
  { icon: 'inbox', title: 'Full history', desc: 'Every closed trade is kept with its entry, exit, volume, result and the reason it closed.' },
];

export default function About(props) {
  return (
    <PublicLayout {...props} title="About Us" description="Bitway FX Markets is a browser-based trading platform for forex, gold, silver, crypto and US stocks, all from one USDT balance.">
      <PageHero
        eyebrow="About Us"
        icon="info"
        title={<>Trading built around <span className="accent">one USDT balance</span></>}
        lead="Bitway FX Markets is an online trading platform. You open an account, deposit USDT and trade forex, precious metals, cryptocurrencies and US stocks in your browser."
      />

      <section className="pub-section">
        <div className="pub-split">
          <div className="pub-prose">
            <div className="pub-tag"><Icon name="info" size={13} /> Who we are</div>
            <h2 className="pub-title">A forex-style platform for every market</h2>
            <p>
              We built Bitway FX Markets for traders who want the familiar forex workflow: lots, separate Buy and Sell prices, stop loss
              and take profit, and a clear view of margin and free margin. We apply it to every market we offer, so gold, EUR/USD, Bitcoin
              and Apple all sit side by side in one terminal.
            </p>
            <p>
              Your account holds a single USDT balance. You deposit USDT over BEP-20 or TRC-20, trade from that balance, and withdraw USDT
              back to your own wallet.
            </p>
            <p>
              We would rather tell you how things work than make promises. The <Link href="/platform">Platform</Link> page shows how orders
              are filled, the <Link href="/markets">Markets</Link> page lists live prices and contract details, and
              the <Link href="/risk-disclaimer">Risk Disclaimer</Link> explains the risks.
            </p>
          </div>
          <div className="pub-grid" style={{ gap: '1rem' }}>
            <div className="pub-card flat">
              <div className="pub-icon">17</div>
              <h3>Instruments</h3>
              <p>6 forex pairs, gold, silver, 5 cryptocurrencies and 4 US stocks.</p>
            </div>
            <div className="pub-card flat">
              <div className="pub-icon"><Icon name="wallet" size={20} /></div>
              <h3>Account currency</h3>
              <p>USDT. Deposits, trading results, fees and withdrawals are all in USDT.</p>
            </div>
            <div className="pub-card flat">
              <div className="pub-icon"><Icon name="sliders" size={20} /></div>
              <h3>Smallest position</h3>
              <p>0.01 lot on gold, silver and forex (${MARGIN_PER_MICRO_LOT} margin).</p>
            </div>
          </div>
        </div>
      </section>

      <section className="pub-band">
        <div className="pub-section">
          <SectionHead tag="Why choose us" icon="check" title="What you get when you trade with us" desc="The features traders use every day, available on every account." />
          <div className="pub-grid c3">
            {WHY.map(w => (
              <div key={w.title} className="pub-card">
                <div className="pub-icon"><Icon name={w.icon} size={20} /></div>
                <h3>{w.title}</h3>
                <p>{w.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-section">
        <SectionHead tag="Our principles" icon="shield" title="How we run the platform" desc="Three rules that shape how your trades and your money are handled." />
        <div className="pub-grid c3">
          {PRINCIPLES.map(p => (
            <div key={p.title} className="pub-card">
              <div className="pub-icon"><Icon name={p.icon} size={20} /></div>
              <h3>{p.title}</h3>
              <p>{p.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="pub-band">
        <div className="pub-section">
          <SectionHead tag="Our platform" icon="chart" title="Simple to use, built for active trading" desc="One web terminal for every market." />
          <div className="pub-grid c4">
            {PLATFORM.map(p => (
              <div key={p.title} className="pub-card">
                <div className="pub-icon"><Icon name={p.icon} size={20} /></div>
                <h3>{p.title}</h3>
                <p>{p.desc}</p>
              </div>
            ))}
          </div>
          <div style={{ textAlign: 'center', marginTop: '2rem' }}>
            <Link href="/platform" className="pub-link">Explore the platform <Icon name="arrow" size={15} /></Link>
          </div>
        </div>
      </section>

      <section className="pub-cta">
        <div className="pub-cta-inner">
          <h2>Ready to get started?</h2>
          <p>Create your account in a minute, try the demo, and trade when you are ready.</p>
          <div className="pub-ctas">
            <AccountCta walletConnected={props.walletConnected} onSignup={props.onSignup} />
            <Link href="/contact" className="btn btn-secondary">Contact Support</Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
