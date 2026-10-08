import { Html, Head, Main, NextScript } from 'next/document';

// Runs before first paint so a saved light theme never flashes dark on load.
const applySavedTheme = "try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}";

export default function Document() {
  return (
    <Html lang="en">
      <Head />
      <body>
        <script dangerouslySetInnerHTML={{ __html: applySavedTheme }} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
