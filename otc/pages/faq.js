import Link from 'next/link';
import { useMemo, useState } from 'react';
import PublicLayout, { PageHero } from '../components/PublicLayout';
import Icon from '../components/Icon';
import { useTradingConfig, Val, usd, pct, spreadGap } from '../components/publicData';
import { COPY } from '../lib/siteCopy';
import { SUPPORT_EMAIL, SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_URL } from '../lib/siteInfo';
import { MARGIN_PER_MICRO_LOT } from '../lib/forexSpecs';
import { DEMO_BALANCE_MIN, DEMO_BALANCE_MAX, BINARY_DURATIONS_SECONDS, ALGOBOT_SUBSCRIPTION_DAYS } from '../lib/limits';

// Answers describe what the code does. Numbers an admin can change (spreads,
// fees, stop-out, limits) are read live from /api/trading-config.

const dur = s => (s < 60 ? `${s} seconds` : s < 3600 ? `${s / 60} minute${s === 60 ? '' : 's'}` : `${s / 3600} hour${s === 3600 ? '' : 's'}`);

const FAQ = [
  {
    id: 'account', title: 'Account & Registration', icon: 'shield',
    items: [
      { q: 'How do I open an account?', a: () => (
        <p>Click <strong>Open Account</strong> and sign up with your email and a password of at least 8 characters. You can also continue with an EVM wallet such as MetaMask: you sign a message to log in, which never costs gas.</p>
      ) },
      { q: 'I forgot my password. What do I do?', a: () => (
        <p>Click <strong>Log In</strong>, then <strong>Forgot password?</strong>, and enter the email you signed up with. We&apos;ll email you a link to choose a new password; it works once, for 30 minutes. Changing your password logs your account out on every device. If you signed up with a wallet, you don&apos;t have a password: just use Continue with EVM Wallet. If the email doesn&apos;t arrive, write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> from your registered address.</p>
      ) },
      { q: 'Do I need to verify my identity?', a: () => (
        <p>Not to get started. You can deposit and trade straight away. Identity verification (KYC) is needed once, before your first withdrawal.</p>
      ) },
      { q: 'What do I need for verification?', a: () => (
        <p>A photo of your passport, driver&apos;s license or national ID card, and your phone number. You submit them on the Verification page in your account.</p>
      ) },
      { q: 'Is there a demo account?', a: () => (
        <p>Yes. Open the trade page, switch to demo and choose a virtual balance from ${DEMO_BALANCE_MIN.toLocaleString('en-US')} to ${DEMO_BALANCE_MAX.toLocaleString('en-US')}. Demo trades use live prices and never touch your real balance. Pending orders are available on live accounts only.</p>
      ) },
    ],
  },
  {
    id: 'funds', title: 'Deposits & Withdrawals', icon: 'wallet',
    items: [
      { q: 'How do I deposit?', a: () => (
        <p>Send USDT on BEP-20 (BNB Smart Chain) or TRC-20 (TRON) to the deposit address shown on your Wallet page, then submit the transaction hash. BEP-20 deposits are checked on the blockchain automatically and credited once verified. TRC-20 deposits are reviewed by our team before they are credited.</p>
      ) },
      { q: 'Is there a minimum deposit?', a: c => (
        <p>No minimum deposit is set. The smallest trade is 0.01 lot on gold, silver and forex (${MARGIN_PER_MICRO_LOT} of margin), or <Val v={c?.minTradeUsdt} f={usd} /> on crypto and US stocks.</p>
      ) },
      { q: 'How do withdrawals work?', a: c => (
        <>
          <p>
            Withdrawals are paid in USDT on BEP-20, to an address starting with 0x. The minimum is <Val v={c?.minWithdrawalUsdt} f={usd} /> and
            the fee of <Val v={c?.withdrawalFeeUsdt} f={usd} /> is added on top: withdrawing $100 takes <Val v={c && 100 + c.withdrawalFeeUsdt} f={usd} /> from
            your balance and sends you $100.
          </p>
          <p>Every withdrawal is reviewed by our team before it is sent. If a withdrawal is rejected, the full amount, including the fee, goes back to your balance.</p>
        </>
      ) },
      { q: 'How much can I withdraw?', a: () => (
        <p>Your free funds. Money needed to cover losses on open positions stays in the account, and unrealised profit becomes available once the position is closed. The Wallet page shows how much you can withdraw right now.</p>
      ) },
      { q: 'Are there deposit or withdrawal fees?', a: c => (
        <p>We don&apos;t charge for deposits, although your wallet&apos;s network fee still applies. Each withdrawal costs <Val v={c?.withdrawalFeeUsdt} f={usd} /> USDT.</p>
      ) },
    ],
  },
  {
    id: 'platform', title: 'Platform', icon: 'chart',
    items: [
      { q: 'Do I need to download anything?', a: () => (
        <p>No. The platform runs in your web browser on desktop and mobile. See the <Link href="/platform">Platform</Link> page for a tour.</p>
      ) },
      { q: 'Which charts do you use?', a: () => (
        <p>TradingView charts for forex, metals and US stocks, and live candle charts with drawing tools for crypto.</p>
      ) },
      { q: 'Can I trade automatically?', a: c => (
        <p>Yes, with AlgoBot: a momentum-based trading algorithm available by subscription for <Val v={c?.algobotPriceUsdt} f={usd} /> USDT per {ALGOBOT_SUBSCRIPTION_DAYS} days. Its trades are routed to the Binance exchange and, like any strategy, it can lose money.</p>
      ) },
      { q: 'What are binary trades?', a: c => (
        <p>
          Fixed-payout trades. Pick Up or Down and a duration from {dur(Math.min(...BINARY_DURATIONS_SECONDS))} to {dur(Math.max(...BINARY_DURATIONS_SECONDS))}.
          If the price when the trade is settled is above (Up) or below (Down) your opening price, you receive your stake plus <Val v={c?.binaryPayoutPercent} f={v => `${v}%`} />;
          otherwise you lose the stake. An unchanged price counts as a loss. Trades are settled within about a minute after they expire.
        </p>
      ) },
    ],
  },
  {
    id: 'trading', title: 'Trading Conditions', icon: 'sliders',
    items: [
      { q: 'What can I trade?', a: () => (
        <p>17 instruments: 6 forex pairs (EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CAD, USD/CHF), gold and silver, 5 cryptocurrencies (BTC, ETH, SOL, BNB, XRP) and 4 US stocks (Apple, Tesla, Amazon, NVIDIA). Live prices are on the <Link href="/markets">Markets</Link> page.</p>
      ) },
      { q: 'What are the spreads?', a: c => (
        <p>The gap between the Buy and Sell price is a fixed <Val v={c?.goldSpreadUsd} f={usd} /> on gold, <Val v={c && spreadGap(c.lotSpreadPercent)} f={pct} /> of the price on silver and forex, and <Val v={c && spreadGap(c.spreadPercent)} f={pct} /> on crypto and US stocks. Both prices are shown before every trade.</p>
      ) },
      { q: 'Do you charge commission?', a: c => (
        <p>No. Your costs are the spread, an overnight fee of <Val v={c?.overnightFeePercent} f={pct} /> for each night a position is open at 00:00 UTC, and the withdrawal fee. The <Link href="/resources#costs">costs table</Link> has the details.</p>
      ) },
      { q: 'Do you offer leverage?', a: () => (
        <>
          <p>Gold, silver and forex trade in lots with a fixed margin of ${MARGIN_PER_MICRO_LOT} per 0.01 lot. That margin controls a much larger position (0.01 lot of gold is one ounce), so gains and losses are large compared with the margin.</p>
          <p>Crypto and US stocks are not leveraged: the position size is the amount you commit.</p>
        </>
      ) },
      { q: 'What is the stop-out level?', a: c => (
        <p><Val v={c?.stopOutLevelPercent} f={v => `${v}%`} />. If your margin level (equity ÷ margin) falls to that level, the platform closes your most-losing position and repeats until the level is back above it. <Link href="/resources#risk">See a worked example</Link>.</p>
      ) },
      { q: 'Is there a limit on trades per day?', a: c => (
        !c ? <p><Val v={null} /></p>
          : c.maxTradesPerDay > 0 ? <p>You can open up to {c.maxTradesPerDay} new trades per day. The count resets at 00:00 UTC.</p>
            : <p>There is no daily limit on new trades.</p>
      ) },
      { q: 'When can I trade?', a: () => (
        <ul>
          <li><strong>Crypto:</strong> 24 hours a day, 7 days a week.</li>
          <li><strong>Forex:</strong> 24 hours a day from Sunday evening to Friday evening (UTC).</li>
          <li><strong>Gold and silver:</strong> while the spot market is open, from Sunday evening to Friday evening (UTC) with a short daily break.</li>
          <li><strong>US stocks:</strong> prices move during US market hours, 9:30 to 16:00 New York time, Monday to Friday.</li>
        </ul>
      ) },
      { q: 'What happens if a price feed stops?', a: () => (
        <p>Trading on that instrument pauses until live prices return: new orders are refused rather than filled at an old price, and positions on it can be closed again once the price is back. Stop loss, take profit and stop-out checks for accounts holding that instrument also wait until prices return.</p>
      ) },
    ],
  },
  {
    id: 'security', title: 'Security & Support', icon: 'chat',
    items: [
      { q: 'Is my money safe?', a: () => (
        <>
          <p>Your USDT is held by Bitway FX Markets, and your balance is a record in our system. {COPY.homeExecTitle}</p>
          <p>Withdrawals are reviewed by our team, and you can restrict withdrawals to addresses on your allow-list in Settings. Please read the <Link href="/terms">Terms of Service</Link> and the <Link href="/risk-disclaimer">Risk Disclaimer</Link> before you deposit.</p>
        </>
      ) },
      { q: 'How can I protect my account?', a: () => (
        <ul>
          <li>Use a strong password that you don&apos;t use anywhere else.</li>
          <li>Add your own withdrawal addresses to the allow-list in Settings.</li>
          <li>Log out when you use a shared device.</li>
        </ul>
      ) },
      { q: 'How do I contact support?', a: () => (
        <p>If you have an account, log in and open <strong>Support</strong>: your conversation and our replies stay there. You can also send us a message from the <Link href="/contact">Contact</Link> page, email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>, or message us on <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">WhatsApp at {SUPPORT_PHONE_DISPLAY}</a> (you can call the same number).</p>
      ) },
    ],
  },
];

export default function Faq(props) {
  const cfg = useTradingConfig();
  const [open, setOpen] = useState('account-0');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const sections = useMemo(() => FAQ.map(s => ({
    ...s,
    items: s.items.map((it, i) => ({ ...it, key: `${s.id}-${i}` }))
      .filter(it => !q || it.q.toLowerCase().includes(q) || s.title.toLowerCase().includes(q)),
  })).filter(s => s.items.length > 0), [q]);

  return (
    <PublicLayout {...props} title="FAQ" description="Answers about accounts, deposits, withdrawals, fees, spreads, margin, stop-out and the trading platform at Bitway FX Markets.">
      <style>{`
        .fq-layout { display: grid; grid-template-columns: 230px 1fr; gap: 2.5rem; align-items: start; }
        .fq-nav { position: sticky; top: 88px; display: flex; flex-direction: column; gap: .2rem; }
        .fq-nav a { display: flex; align-items: center; gap: .6rem; padding: .6rem .75rem; border-radius: 10px; font-size: .875rem; font-weight: 500; color: var(--text2); transition: background-color .15s, color .15s; }
        .fq-nav a:hover { background: var(--surface3); color: var(--text); }
        .fq-search { position: relative; margin-bottom: 1.75rem; }
        .fq-search .input { padding-left: 2.5rem; min-height: 46px; }
        .fq-search svg { position: absolute; left: .85rem; top: 50%; transform: translateY(-50%); color: var(--text3); }
        .fq-cat { margin-bottom: 2.25rem; }
        .fq-cat h2 { display: flex; align-items: center; gap: .6rem; font-size: 1.15rem; font-weight: 700; letter-spacing: -.02em; margin-bottom: .9rem; }
        .fq-cat h2 .pub-icon { width: 34px; height: 34px; margin: 0; border-radius: 10px; }
        .fq-empty { padding: 2rem; text-align: center; color: var(--text2); border: 1px dashed var(--border-strong); border-radius: 14px; }
        @media (max-width: 900px) { .fq-layout { grid-template-columns: 1fr; gap: 0; } .fq-nav { display: none; } }
      `}</style>

      <PageHero eyebrow="FAQ" icon="chat" title="Frequently Asked Questions"
        lead="Answers about accounts, deposits and withdrawals, trading conditions and the platform. Can't find what you need? Contact us." />

      <section className="pub-section">
        <div className="fq-layout">
          <nav className="fq-nav" aria-label="FAQ categories">
            {FAQ.map(s => (
              <a key={s.id} href={`#${s.id}`}><Icon name={s.icon} size={16} /> {s.title}</a>
            ))}
          </nav>

          <div>
            <div className="fq-search">
              <Icon name="search" size={17} />
              <label htmlFor="faq-search" className="sr-only">Search the FAQ</label>
              <input id="faq-search" className="input" type="search" placeholder="Search questions, e.g. withdrawal, spread, demo" value={query} onChange={e => setQuery(e.target.value)} />
            </div>

            {sections.length === 0 && (
              <div className="fq-empty">No questions match &ldquo;{query}&rdquo;. Try another word, or <Link href="/contact" className="pub-link">contact us</Link>.</div>
            )}

            {sections.map(s => (
              <div key={s.id} id={s.id} className="fq-cat">
                <h2><span className="pub-icon"><Icon name={s.icon} size={17} /></span>{s.title}</h2>
                <div className="pub-acc">
                  {s.items.map(it => {
                    const isOpen = open === it.key || !!q;
                    return (
                      <div key={it.key} className={`pub-acc-item${isOpen ? ' open' : ''}`}>
                        <button type="button" className="pub-acc-q" aria-expanded={isOpen} aria-controls={`${it.key}-a`} id={`${it.key}-q`}
                          onClick={() => setOpen(open === it.key ? null : it.key)}>
                          {it.q}
                          <Icon name="chevron" size={18} className="pub-acc-chev" />
                        </button>
                        {isOpen && <div className="pub-acc-a" id={`${it.key}-a`} role="region" aria-labelledby={`${it.key}-q`}>{it.a(cfg)}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pub-cta">
        <div className="pub-cta-inner">
          <h2>Still have questions?</h2>
          <p>Our support team is happy to help with anything not covered here.</p>
          <div className="pub-ctas">
            <Link href="/contact" className="btn btn-primary">Contact Support <Icon name="arrow" size={16} /></Link>
            <Link href="/resources" className="btn btn-secondary">Learning Center</Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
