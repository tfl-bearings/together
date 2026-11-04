import Head from 'next/head';
import Link from 'next/link';
import Icon from './Icon';
import SiteHeader from './SiteHeader';
import SiteFooter from './SiteFooter';

// Shell for the public marketing pages (About, Markets, Platform, Resources,
// FAQ, Contact and the legal pages): shared header, footer and page blocks.
// _app passes the session, theme and sign-in handlers to public pages; they
// are forwarded here as-is.
export default function PublicLayout({ title, description, children, theme, onToggleTheme, walletConnected, onLogin, onSignup }) {
  const fullTitle = title ? `${title} | Bitway FX Markets` : 'Bitway FX Markets';
  return (
    <>
      <Head>
        <title>{fullTitle}</title>
        {description && <meta name="description" content={description} />}
        <meta property="og:title" content={fullTitle} />
        {description && <meta property="og:description" content={description} />}
      </Head>
      <style>{PUBLIC_CSS}</style>
      <div className="pub">
        <SiteHeader theme={theme} onToggleTheme={onToggleTheme} walletConnected={walletConnected} onLogin={onLogin} onSignup={onSignup} />
        <main id="main" className="pub-main">{children}</main>
        <SiteFooter />
      </div>
    </>
  );
}

// "Open Account" for signed-out visitors (opens the sign-up dialog), "Start
// Trading" for signed-in ones.
export function AccountCta({ walletConnected, onSignup, className = 'btn btn-primary', label = 'Open Account' }) {
  if (walletConnected) return <Link href="/trade" className={className}>Start Trading <Icon name="arrow" size={16} /></Link>;
  if (onSignup) return <button type="button" className={className} onClick={onSignup}>{label} <Icon name="arrow" size={16} /></button>;
  return <Link href="/trade" className={className}>{label} <Icon name="arrow" size={16} /></Link>;
}

export function PageHero({ eyebrow, icon = 'bolt', title, lead, children }) {
  return (
    <section className="pub-hero">
      <div className="pub-hero-inner">
        {eyebrow && <div className="pub-eyebrow"><Icon name={icon} size={13} /> {eyebrow}</div>}
        <h1 className="pub-h1">{title}</h1>
        {lead && <p className="pub-lead">{lead}</p>}
        {children}
      </div>
    </section>
  );
}

export function SectionHead({ tag, icon = 'bolt', title, desc, align }) {
  return (
    <div className={`pub-head${align === 'left' ? ' left' : ''}`}>
      {tag && <div className="pub-tag"><Icon name={icon} size={13} /> {tag}</div>}
      <h2 className="pub-title">{title}</h2>
      {desc && <p className="pub-desc">{desc}</p>}
    </div>
  );
}

const PUBLIC_CSS = `
  .pub { --blue: #4D8EFF; }
  .pub-main { padding-top: 64px; }
  .pub [id] { scroll-margin-top: 88px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

  /* ---------- Hero ---------- */
  .pub-hero { position: relative; overflow: hidden; padding: 5.5rem 2rem 4.5rem; text-align: center; border-bottom: 1px solid var(--border); }
  .pub-hero::before { content: ''; position: absolute; top: -260px; left: 50%; transform: translateX(-50%); width: 1000px; max-width: 180vw; height: 640px; pointer-events: none;
    background: radial-gradient(ellipse at 50% 35%, color-mix(in srgb, var(--accent) 14%, transparent) 0%, color-mix(in srgb, var(--blue) 6%, transparent) 42%, transparent 70%); filter: blur(70px); }
  .pub-hero::after { content: ''; position: absolute; inset: 0; opacity: .035; pointer-events: none;
    background-image: linear-gradient(var(--text) 1px, transparent 1px), linear-gradient(90deg, var(--text) 1px, transparent 1px); background-size: 56px 56px;
    mask-image: radial-gradient(ellipse 70% 60% at 50% 20%, black 20%, transparent 70%); -webkit-mask-image: radial-gradient(ellipse 70% 60% at 50% 20%, black 20%, transparent 70%); }
  .pub-hero-inner { position: relative; z-index: 1; max-width: 820px; margin: 0 auto; }
  .pub-eyebrow { display: inline-flex; align-items: center; gap: .45rem; padding: .4rem 1rem; border-radius: 999px; font-size: .72rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
    background: var(--accent-bg); border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent); color: var(--accent); margin-bottom: 1.5rem; }
  .pub-h1 { font-size: clamp(2.1rem, 5.2vw, 3.5rem); font-weight: 800; letter-spacing: -.045em; line-height: 1.08; margin-bottom: 1.25rem; text-wrap: balance; }
  .pub-h1 .accent { color: var(--accent); }
  .pub-lead { font-size: clamp(1rem, 2vw, 1.15rem); color: var(--text2); line-height: 1.7; max-width: 640px; margin: 0 auto; text-wrap: pretty; }
  .pub-ctas { display: flex; gap: .75rem; justify-content: center; flex-wrap: wrap; margin-top: 2rem; }
  .pub-ctas .btn { font-size: .95rem; padding: .8rem 1.6rem; min-height: 46px; }
  .pub-chips { display: flex; gap: .5rem; justify-content: center; flex-wrap: wrap; margin-top: 2rem; }
  .pub-chip { display: inline-flex; align-items: center; gap: .4rem; height: 36px; padding: 0 1rem; border-radius: 999px; border: 1px solid var(--border);
    background: var(--surface2); color: var(--text2); font-size: .84rem; font-weight: 500; transition: color .15s, border-color .15s; }
  .pub-chip:hover { color: var(--text); border-color: var(--border-strong); }

  /* ---------- Sections ---------- */
  .pub-section { max-width: 1200px; margin: 0 auto; padding: 4.5rem 2rem; }
  .pub-band { background: var(--surface); border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
  .pub-band + .pub-band { border-top: none; }
  .pub-head { text-align: center; max-width: 680px; margin: 0 auto 2.75rem; }
  .pub-head.left { text-align: left; margin-left: 0; }
  .pub-tag { display: inline-flex; align-items: center; gap: .4rem; font-size: .72rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); margin-bottom: .7rem; }
  .pub-title { font-size: clamp(1.55rem, 3.4vw, 2.2rem); font-weight: 700; letter-spacing: -.035em; line-height: 1.15; margin-bottom: .7rem; text-wrap: balance; }
  .pub-desc { font-size: 1rem; color: var(--text2); line-height: 1.65; text-wrap: pretty; }
  .pub-subtitle { font-size: 1.1rem; font-weight: 700; letter-spacing: -.02em; margin: 2.25rem 0 1rem; }

  /* ---------- Cards ---------- */
  .pub-grid { display: grid; gap: 1.25rem; }
  .pub-grid.c2 { grid-template-columns: repeat(2, 1fr); }
  .pub-grid.c3 { grid-template-columns: repeat(3, 1fr); }
  .pub-grid.c4 { grid-template-columns: repeat(4, 1fr); }
  .pub-card { padding: 1.6rem 1.5rem; border-radius: 18px; background: var(--surface2); border: 1px solid var(--border);
    transition: border-color .25s, transform .25s var(--ease), box-shadow .25s; }
  .pub-card:hover { border-color: color-mix(in srgb, var(--accent) 28%, var(--border)); transform: translateY(-2px);
    box-shadow: 0 16px 44px -18px color-mix(in srgb, var(--accent) 14%, transparent); }
  .pub-card.flat:hover { transform: none; box-shadow: none; border-color: var(--border); }
  .pub-icon { width: 44px; height: 44px; border-radius: 13px; display: grid; place-items: center; margin-bottom: 1.1rem; color: var(--accent);
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 15%, transparent), color-mix(in srgb, var(--blue) 10%, transparent));
    border: 1px solid color-mix(in srgb, var(--accent) 18%, transparent); font-weight: 800; font-size: .95rem; }
  .pub-card h3 { font-size: 1.02rem; font-weight: 700; letter-spacing: -.015em; margin-bottom: .45rem; }
  .pub-card p, .pub-card li { font-size: .875rem; color: var(--text2); line-height: 1.65; }
  .pub-card p + p { margin-top: .6rem; }
  .pub-card ul { padding-left: 1.1rem; margin-top: .5rem; }
  .pub-card li + li { margin-top: .3rem; }
  .pub-card .pub-link { margin-top: .9rem; font-size: .85rem; }

  /* ---------- Text ---------- */
  .pub-split { display: grid; grid-template-columns: 1.1fr .9fr; gap: 3rem; align-items: start; }
  .pub-prose p { color: var(--text2); line-height: 1.75; font-size: .975rem; }
  .pub-prose p + p { margin-top: 1rem; }
  .pub-prose h3 { font-size: 1.1rem; font-weight: 700; margin: 1.9rem 0 .6rem; letter-spacing: -.015em; }
  .pub-prose h3:first-child { margin-top: 0; }
  .pub-prose ul, .pub-prose ol { padding-left: 1.2rem; color: var(--text2); line-height: 1.75; font-size: .95rem; margin-top: .6rem; }
  .pub-prose li + li { margin-top: .35rem; }
  .pub-prose strong { color: var(--text); }
  .pub-prose a, .pub-acc-a a, .pub-callout a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
  .pub-prose .pub-example, .pub-prose .pub-callout { margin-top: 1rem; }
  .pub-link { color: var(--accent); font-weight: 600; display: inline-flex; align-items: center; gap: .3rem; }
  .pub-link:hover { text-decoration: underline; text-underline-offset: 3px; }
  .pub-note { font-size: .78rem; color: var(--text3); line-height: 1.6; }
  .pub-pending { color: var(--text3); }

  /* ---------- Facts / specs ---------- */
  .pub-specs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1px; background: var(--border); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; }
  .pub-specs > div { background: var(--surface2); padding: .95rem 1.15rem; }
  .pub-specs > div:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .pub-specs dt { font-size: .7rem; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--text3); margin-bottom: .3rem; }
  .pub-specs dd { font-size: .9rem; color: var(--text); line-height: 1.55; }

  /* ---------- Tables ---------- */
  /* position: relative keeps absolutely positioned children (the .sr-only
     column labels) inside the scroll box instead of widening the page. */
  .pub-table-wrap { position: relative; overflow-x: auto; border: 1px solid var(--border); border-radius: 16px; background: var(--surface2); }
  .pub-table { width: 100%; border-collapse: collapse; font-size: .875rem; }
  .pub-table th { text-align: left; font-size: .7rem; font-weight: 600; letter-spacing: .07em; text-transform: uppercase; color: var(--text3);
    padding: .8rem 1rem; border-bottom: 1px solid var(--border); background: var(--surface); white-space: nowrap; }
  .pub-table td { padding: .8rem 1rem; border-bottom: 1px solid var(--border); white-space: nowrap; vertical-align: middle; }
  .pub-table tbody tr:last-child td { border-bottom: none; }
  .pub-table .num { text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .pub-table tbody tr:hover td { background: color-mix(in srgb, var(--surface3) 45%, transparent); }
  .pub-table .sub { display: block; font-size: .72rem; color: var(--text3); margin-top: .1rem; font-family: var(--font-sans); }
  .pub-inst { display: flex; align-items: center; gap: .65rem; }
  .pub-inst-icon { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; background: var(--accent-bg); color: var(--accent);
    font-weight: 700; font-size: .7rem; letter-spacing: -.02em; }
  .pub-inst-name { font-weight: 600; }
  .pub-up { color: var(--accent); }
  .pub-down { color: var(--danger); }
  .pub-status { display: inline-flex; align-items: center; gap: .45rem; font-size: .78rem; font-weight: 600; }
  .pub-status::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 18%, transparent); }
  .pub-status.live { color: var(--accent); }
  .pub-status.paused, .pub-status.delayed { color: var(--warning); }
  .pub-status.na { color: var(--text3); }
  .pub-trade-link { display: inline-grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--border); color: var(--text2); transition: all .15s; }
  .pub-trade-link:hover { color: var(--on-accent); background: var(--accent); border-color: var(--accent); }

  /* ---------- Steps ---------- */
  .pub-steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; }
  .pub-steps.s3 { grid-template-columns: repeat(3, 1fr); }
  .pub-step { padding: 1.4rem 1.25rem; border-radius: 16px; background: var(--surface2); border: 1px solid var(--border); }
  .pub-step-num { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; font-weight: 800; font-size: .9rem; margin-bottom: .9rem;
    background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 50%, var(--blue))); color: var(--on-accent); }
  .pub-step h3 { font-size: .95rem; font-weight: 700; margin-bottom: .35rem; }
  .pub-step p { font-size: .84rem; color: var(--text2); line-height: 1.6; }

  /* ---------- Callouts ---------- */
  .pub-callout { display: flex; gap: .85rem; padding: 1.05rem 1.2rem; border-radius: 14px; background: var(--info-bg); border: 1px solid color-mix(in srgb, var(--info) 22%, transparent);
    font-size: .875rem; color: var(--text); line-height: 1.6; }
  .pub-callout > svg { flex-shrink: 0; color: var(--info); margin-top: 2px; }
  .pub-callout.warn { background: var(--warning-bg); border-color: color-mix(in srgb, var(--warning) 28%, transparent); }
  .pub-callout.warn > svg { color: var(--warning); }
  .pub-callout.ok { background: var(--accent-bg); border-color: color-mix(in srgb, var(--accent) 24%, transparent); }
  .pub-callout.ok > svg { color: var(--accent); }
  .pub-callout.bad { background: var(--danger-bg); border-color: color-mix(in srgb, var(--danger) 24%, transparent); }
  .pub-callout.bad > svg { color: var(--danger); }
  .pub-example { border-radius: 14px; border: 1px dashed var(--border-strong); background: var(--surface); padding: 1rem 1.15rem; font-size: .875rem; color: var(--text2); line-height: 1.65; }
  .pub-example b { color: var(--text); }
  .pub-example-label { display: block; font-size: .68rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); margin-bottom: .35rem; }

  /* ---------- Accordion ---------- */
  .pub-acc { display: flex; flex-direction: column; gap: .5rem; }
  .pub-acc-item { border-radius: 14px; background: var(--surface2); border: 1px solid var(--border); overflow: hidden; transition: border-color .2s; }
  .pub-acc-item.open { border-color: color-mix(in srgb, var(--accent) 30%, var(--border)); }
  .pub-acc-q { display: flex; align-items: center; justify-content: space-between; gap: 1rem; width: 100%; padding: 1.05rem 1.25rem; background: none; border: none;
    color: var(--text); font: 600 .95rem/1.4 var(--font-sans); cursor: pointer; text-align: left; }
  .pub-acc-q:hover { color: var(--accent); }
  .pub-acc-chev { flex-shrink: 0; color: var(--text3); transition: transform .25s var(--ease); }
  .pub-acc-item.open .pub-acc-chev { transform: rotate(180deg); color: var(--accent); }
  .pub-acc-a { padding: 0 1.25rem 1.15rem; font-size: .9rem; color: var(--text2); line-height: 1.7; }
  .pub-acc-a p + p, .pub-acc-a p + ul, .pub-acc-a ul + p { margin-top: .6rem; }
  .pub-acc-a ul { padding-left: 1.15rem; }
  .pub-acc-a li + li { margin-top: .25rem; }
  .pub-acc-a strong { color: var(--text); }

  /* ---------- Closing CTA ---------- */
  .pub-cta { position: relative; overflow: hidden; text-align: center; padding: 4.5rem 2rem; border-top: 1px solid var(--border); }
  .pub-cta::before { content: ''; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 50%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 70%); }
  .pub-cta-inner { position: relative; max-width: 640px; margin: 0 auto; }
  .pub-cta h2 { font-size: clamp(1.55rem, 3.8vw, 2.3rem); font-weight: 800; letter-spacing: -.04em; margin-bottom: .7rem; text-wrap: balance; }
  .pub-cta p { color: var(--text2); font-size: 1rem; line-height: 1.65; }

  /* ---------- Forms ---------- */
  .pub-form { display: grid; gap: 1rem; }
  .pub-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
  .pub-form label { display: block; }
  .pub-form textarea.input { min-height: 150px; resize: vertical; line-height: 1.55; }
  .pub-form select.input { appearance: none; -webkit-appearance: none; padding-right: 2.25rem; cursor: pointer;
    background-image: linear-gradient(45deg, transparent 50%, var(--text3) 50%), linear-gradient(135deg, var(--text3) 50%, transparent 50%);
    background-position: calc(100% - 18px) 50%, calc(100% - 13px) 50%; background-size: 5px 5px; background-repeat: no-repeat; }
  .pub-count { font-size: .72rem; color: var(--text3); text-align: right; margin-top: .3rem; }

  /* ---------- Legal documents (terms, privacy, risk, refunds) ---------- */
  .legal-doc { max-width: 760px; margin: 0 auto; padding: 3.5rem 2rem 4rem; }
  .legal-doc a { color: var(--info); }
  .legal-doc h1 { font-size: 2rem; letter-spacing: -.03em; margin-bottom: 1.5rem; }
  .legal-doc h2 { font-size: 1.2rem; margin: 2rem 0 .75rem; color: var(--accent); }
  .legal-doc p, .legal-doc li { color: var(--text2); line-height: 1.75; font-size: .95rem; margin-bottom: .75rem; }
  .legal-doc ul { padding-left: 1.25rem; margin-bottom: 1rem; }
  .legal-doc .note { background: var(--warning-bg); border: 1px solid color-mix(in srgb, var(--warning) 25%, transparent); border-radius: 10px;
    padding: 1rem; margin-bottom: 2rem; font-size: .85rem; color: var(--warning); }

  @media (max-width: 1024px) {
    .pub-grid.c4 { grid-template-columns: repeat(2, 1fr); }
    .pub-grid.c3 { grid-template-columns: repeat(2, 1fr); }
    .pub-steps { grid-template-columns: repeat(2, 1fr); }
    .pub-split { grid-template-columns: 1fr; gap: 2rem; }
  }
  @media (max-width: 768px) {
    .pub-hero { padding: 3.75rem 1rem 3rem; }
    .pub-section { padding: 3.25rem 1rem; }
    .pub-grid.c2, .pub-grid.c3, .pub-steps.s3 { grid-template-columns: 1fr; }
    .pub-specs { grid-template-columns: 1fr; }
    .pub-specs > div:last-child:nth-child(odd) { grid-column: auto; }
    .pub-cta { padding: 3.5rem 1rem; }
    .pub-table .hide-sm { display: none; }
    .pub-table th, .pub-table td { padding: .75rem .7rem; }
    .pub-form-row { grid-template-columns: 1fr; }
    .legal-doc { padding: 2.5rem 1rem 3rem; }
  }
  @media (max-width: 520px) {
    .pub-grid.c4, .pub-steps { grid-template-columns: 1fr; }
    .pub-ctas .btn { width: 100%; }
    .pub-inst-icon { display: none; }
    .pub-table th, .pub-table td { padding: .7rem .55rem; }
    .pub-table th:first-child, .pub-table td:first-child { padding-left: .85rem; }
  }
`;
