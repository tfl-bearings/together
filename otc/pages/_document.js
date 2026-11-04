import { Html, Head, Main, NextScript } from 'next/document';

// Runs before first paint so a saved light theme never flashes dark on load.
const applySavedTheme = "try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}";

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* ?v= makes browsers drop a cached old icon; bump it when the icons change. */}
        <link rel="icon" href="/favicon.ico?v=2" sizes="32x32" />
        <link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#00D4FF" />
        {/* Google Search Console ownership check (added for the old bitgetfxmarkets.com property). */}
        <meta name="google-site-verification" content="bpYr9qnVKVX1VpXnDDsxy7zYTuOpSdhkEK0cx12N-VA" />
        <meta name="description" content="Bitway FX Markets — Trade Crypto, Metals, Stocks & Forex with USDT. Live prices, instant execution, custodial wallet security." />
        <meta property="og:title" content="Bitway FX Markets" />
        <meta property="og:description" content="Trade Crypto, Metals, Stocks & Forex with USDT. Live prices, instant execution, custodial wallet security." />
        <meta property="og:image" content="/og-image.svg" />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Bitway FX Markets" />
        <meta name="twitter:description" content="Trade Crypto, Metals, Stocks & Forex with USDT." />
        <meta name="twitter:image" content="/og-image.svg" />
      </Head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: applySavedTheme }} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
