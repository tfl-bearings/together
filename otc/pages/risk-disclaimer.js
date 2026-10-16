import Head from 'next/head';
import Link from 'next/link';
import { COPY } from '../lib/siteCopy';

export default function RiskDisclaimer() {
  return (
    <>
      <Head>
        <title>Risk Disclaimer | Bitget FX Markets</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <style>{`
        *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }
        body { background:#060810; color:#fff; font-family:'Space Grotesk',sans-serif; }
        a { color:#00d4ff; }
        h1 { font-size:2rem; margin-bottom:1.5rem; }
        h2 { font-size:1.2rem; margin:2rem 0 .75rem; color:#00ffaa; }
        p, li { color:rgba(255,255,255,0.75); line-height:1.75; font-size:.95rem; margin-bottom:.75rem; }
        ul { padding-left:1.25rem; margin-bottom:1rem; }
        .wrap { max-width:760px; margin:0 auto; padding:5rem 2rem 4rem; }
      `}</style>
      <div className="wrap">
        <Link href="/">&larr; Back</Link>
        <h1>Risk Disclaimer</h1>
        <p><em>Last updated: [DATE]. This page is a plain-language summary for users. It is not a substitute for the full Terms of Service and does not constitute legal, financial, or tax advice. Bitget FX Markets recommends you consult a qualified professional before depositing funds.</em></p>

        <h2>1. This is a custodial platform</h2>
        <p>Unlike the Bitget FX Markets AI Bot product, this trading platform is custodial. When you deposit USDT, it is transferred to a wallet address controlled by Bitget FX Markets. You do not retain individual on-chain control of deposited funds. Your account balance shown on the dashboard is an internal ledger entry maintained by Bitget FX Markets, not a balance you can move directly on-chain.</p>

        <h2>2. {COPY.riskExecHeading}</h2>
        <p>{COPY.riskExecBody}</p>
        <ul>
          {COPY.riskExecBullets.map((b, i) => <li key={i}>{b}</li>)}
        </ul>
        {COPY.riskExecAlgobot && <p>{COPY.riskExecAlgobot}</p>}

        <h2>3. Withdrawals are not instant</h2>
        <p>Withdrawal requests are queued and reviewed by Bitget FX Markets before funds are released, typically within 24 hours. This manual step exists to detect fraud and account compromise. It also means Bitget FX Markets has discretion over the timing of withdrawal releases, and in cases of suspected fraud, violation of our Terms of Service, or unresolved KYC requirements, a withdrawal may be delayed or declined pending review.</p>

        <h2>4. You can lose your whole position</h2>
        <p>This platform does not offer leverage: a position uses only the amount you commit to it. You can still lose all of that amount, and prices can move quickly. Only trade with funds you can afford to lose.</p>

        <h2>5. No guarantee of fund availability</h2>
        <p>Bitget FX Markets maintains a buffer between total user balances and total open exposure, but this buffer is not a guarantee. In extreme market conditions or in the event of platform insolvency, Bitget FX Markets may be unable to honor withdrawal requests in full or in a timely manner. This platform is not insured by any government deposit insurance scheme.</p>

        <h2>6. Regulatory status</h2>
        <p>[Bitget FX Markets to insert accurate statement of its licensing status in each jurisdiction it operates in. If unlicensed, users should be told plainly that the platform is not licensed or regulated as a broker, exchange, or money transmitter, and what that means for their legal recourse.]</p>

        <p style={{ marginTop:'2rem', fontWeight:700 }}>By depositing funds, you acknowledge you have read and understood this disclaimer.</p>
      </div>
    </>
  );
}
