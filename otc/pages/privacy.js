import Head from 'next/head';
import Link from 'next/link';

export default function Privacy() {
  return (
    <>
      <Head>
        <title>Privacy Policy | Bitget FX Markets</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <style>{`
        *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }
        body { background:var(--bg); color:var(--text); font-family:var(--font-sans); }
        a { color:var(--info); }
        h1 { font-size:2rem; margin-bottom:1.5rem; }
        h2 { font-size:1.2rem; margin:2rem 0 .75rem; color:var(--accent); }
        p, li { color:var(--text2); line-height:1.75; font-size:.95rem; margin-bottom:.75rem; }
        ul { padding-left:1.25rem; margin-bottom:1rem; }
        .wrap { max-width:760px; margin:0 auto; padding:5rem 2rem 4rem; }
        .note { background:var(--warning-bg); border:1px solid color-mix(in srgb, var(--warning) 25%, transparent); border-radius:10px; padding:1rem; margin-bottom:2rem; font-size:.85rem; color:var(--warning); }
      `}</style>
      <div className="wrap">
        <Link href="/">&larr; Back</Link>
        <h1>Privacy Policy</h1>
        <div className="note">
          Draft skeleton — not reviewed by a lawyer. Have this reviewed by qualified legal counsel for every jurisdiction you operate in (and against GDPR/CCPA where applicable) before launch. Bracketed items need your input.
        </div>

        <h2>1. What we collect</h2>
        <p>Depending on how you use Bitget FX Markets, we may collect:</p>
        <ul>
          <li>Account details: email address and/or the wallet address you sign in with.</li>
          <li>Identity verification (KYC): the government ID document and phone number you submit, required once before your first withdrawal.</li>
          <li>Transaction data: deposit transaction hashes, withdrawal destination addresses, trades, and balance history.</li>
          <li>Technical data: IP address and basic request metadata, used for security and rate limiting.</li>
        </ul>

        <h2>2. How we use it</h2>
        <p>To operate your account and trades, verify deposits on-chain, process withdrawals, meet identity-verification and anti-fraud obligations, provide support, and secure the platform.</p>

        <h2>3. How it is stored</h2>
        <p>KYC documents are encrypted at rest and kept in a restricted store separate from your general account record. We take reasonable measures to protect your data, but no system is perfectly secure.</p>

        <h2>4. Third parties</h2>
        <p>We share limited data only as needed to run the service — for example blockchain explorers used to verify deposits, market-data providers for prices, and our hosting/database providers. [List your actual processors and any analytics here.]</p>

        <h2>5. Retention</h2>
        <p>We retain account, transaction, and KYC records for as long as your account is active and for any period required by law after closure. [Insert your specific retention periods.]</p>

        <h2>6. Your rights</h2>
        <p>Depending on your jurisdiction, you may have rights to access, correct, or delete your personal data, subject to legal record-keeping obligations. [Describe how a user exercises these rights and your response timeframe.]</p>

        <h2>7. Contact</h2>
        <p>For privacy questions or requests, contact [privacy@bitgetfxmarkets.com]. [Insert your data-controller name and address.]</p>

        <p style={{ marginTop:'2rem', fontSize:'.85rem' }}>See also our <Link href="/terms">Terms of Service</Link> and <Link href="/risk-disclaimer">Risk Disclaimer</Link>.</p>
      </div>
    </>
  );
}
