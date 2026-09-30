// DEPRECATED. This endpoint used to create a user account for any
// walletAddress supplied in the body, with no signature and no session —
// which meant anyone could mint arbitrary accounts. Account creation now
// happens only through a verified flow: /api/signup (email + password) or
// /api/wallet-login (signed nonce). Nothing in the app calls this anymore,
// so it now refuses rather than staying as an open account-creation hole.
export default function handler(req, res) {
  return res.status(410).json({
    error: 'This endpoint has been removed. Use wallet sign-in or email sign-up.',
  });
}
