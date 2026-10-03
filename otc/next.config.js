const nextConfig = {
  serverExternalPackages: [],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Clickjacking protection — don't allow this site to be framed elsewhere.
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          // Force HTTPS for a year, including subdomains.
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          // Stop content-type sniffing.
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Don't leak full URLs (which can carry tokens) to third-party targets.
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};
module.exports = nextConfig;
