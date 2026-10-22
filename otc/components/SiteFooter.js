import Link from 'next/link';
import Icon from './Icon';
import { COPY } from '../lib/siteCopy';
import { SUPPORT_EMAIL, SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_URL, SUPPORT_WHATSAPP_URL } from '../lib/siteInfo';
import { MARKET_LINKS } from './SiteHeader';

const COLUMNS = [
  { title: 'Company', links: [
    { href: '/about', label: 'About Us' },
    { href: '/platform', label: 'Platform' },
    { href: '/faq', label: 'FAQ' },
    { href: '/contact', label: 'Contact Us' },
  ] },
  { title: 'Markets', links: MARKET_LINKS.map(({ href, label }) => ({ href, label })) },
  { title: 'Resources', links: [
    { href: '/resources', label: 'Learning Center' },
    { href: '/resources#glossary', label: 'Glossary' },
    { href: '/trade', label: 'Trading Terminal' },
    { href: '/support', label: 'Support' },
  ] },
  { title: 'Legal', links: [
    { href: '/terms', label: 'Terms of Service' },
    { href: '/privacy', label: 'Privacy Policy' },
    { href: '/risk-disclaimer', label: 'Risk Disclaimer' },
    { href: '/refund-policy', label: 'Refund Policy' },
  ] },
];

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <style>{FOOTER_CSS}</style>
      <div className="site-footer-inner">
        <div className="site-footer-top">
          <div className="site-footer-brand">
            <Link href="/" className="nav-logo" aria-label="Bitget FX Markets home">
              <span className="logo-mark"><Icon name="logo" size={16} strokeWidth={2.4} /></span>
              <span>Bitget FX <span className="brand-accent">Markets</span></span>
            </Link>
            <p>Trade forex, gold, silver, crypto and US stocks from one USDT balance, in your browser.</p>
            <div className="site-footer-contact">
              <a href={`mailto:${SUPPORT_EMAIL}`}><Icon name="mail" size={15} /> {SUPPORT_EMAIL}</a>
              <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={15} /> WhatsApp {SUPPORT_PHONE_DISPLAY}</a>
              <a href={SUPPORT_PHONE_URL}><Icon name="phone" size={15} /> Call {SUPPORT_PHONE_DISPLAY}</a>
            </div>
          </div>
          {COLUMNS.map(col => (
            <div key={col.title} className="site-footer-col">
              <h2>{col.title}</h2>
              {col.links.map(l => <Link key={l.href} href={l.href}>{l.label}</Link>)}
            </div>
          ))}
        </div>

        <div className="site-footer-risk">
          <p>
            <strong>Risk warning:</strong> Trading forex, metals, cryptocurrencies and stocks carries a high level of risk and may not be
            suitable for everyone. Gold, silver and forex positions are traded on margin, so a position can lose more than the margin set
            aside for it. Past performance is not a guide to future results. Only trade with money you can afford to lose.
          </p>
          <p>{COPY.homeExecTitle} Read the <Link href="/risk-disclaimer">Risk Disclaimer</Link> before you trade.</p>
        </div>

        <div className="site-footer-bottom">
          <span>&copy; {new Date().getFullYear()} Bitget FX Markets. All rights reserved.</span>
          <span className="site-footer-legal">
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/risk-disclaimer">Risk</Link>
            <Link href="/refund-policy">Refunds</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}

const FOOTER_CSS = `
  .site-footer { border-top: 1px solid var(--border); background: var(--surface); }
  .site-footer-inner { max-width: 1200px; margin: 0 auto; padding: 3.5rem 2rem 2rem; }
  .site-footer-top { display: grid; grid-template-columns: 1.5fr repeat(4, 1fr); gap: 2.5rem; margin-bottom: 2.5rem; }
  .site-footer-brand p { font-size: .85rem; color: var(--text3); line-height: 1.65; margin-top: .85rem; max-width: 300px; }
  .site-footer-contact { display: grid; justify-items: start; gap: .55rem; margin-top: .9rem; }
  .site-footer-contact a { display: inline-flex; align-items: center; gap: .45rem; font-size: .85rem; color: var(--text2); transition: color .15s; word-break: break-all; }
  .site-footer-contact a svg { flex-shrink: 0; }
  .site-footer-contact a:hover { color: var(--accent); }
  .site-footer-col h2 { font-size: .75rem; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--text2); margin-bottom: .85rem; }
  .site-footer-col a { display: block; font-size: .875rem; color: var(--text3); padding: .3rem 0; transition: color .15s; }
  .site-footer-col a:hover { color: var(--accent); }
  .site-footer-risk { padding: 1.5rem 0; border-top: 1px solid var(--border); display: grid; gap: .6rem; }
  .site-footer-risk p { font-size: .75rem; color: var(--text3); line-height: 1.7; max-width: 880px; }
  .site-footer-risk strong { color: var(--text2); }
  .site-footer-risk a { color: var(--text2); text-decoration: underline; text-underline-offset: 2px; }
  .site-footer-bottom { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .75rem;
    padding-top: 1.25rem; border-top: 1px solid var(--border); font-size: .78rem; color: var(--text3); }
  .site-footer-legal { display: flex; gap: 1.25rem; flex-wrap: wrap; }
  .site-footer-legal a { color: var(--text3); transition: color .15s; }
  .site-footer-legal a:hover { color: var(--text); }
  @media (max-width: 960px) {
    .site-footer-top { grid-template-columns: repeat(2, 1fr); gap: 2rem 1.5rem; }
    .site-footer-brand { grid-column: 1 / -1; }
  }
  @media (max-width: 560px) {
    .site-footer-inner { padding: 2.75rem 1rem 1.75rem; }
  }
`;
