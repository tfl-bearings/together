const nextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Blocks this panel from being loaded inside an iframe on another site — clickjacking protection.
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          // Forces HTTPS for a year, including subdomains.
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          // Stops the browser from guessing content types in a way that can be exploited.
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Don't leak the URL (which may contain tokens in query strings) to third-party link targets.
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};
module.exports = nextConfig;
