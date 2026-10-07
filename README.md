# Free month for past AlgoBot subscribers + real emails in the admin panel

Three things, all in one set of files. Copy them in (or apply the patch) — do **not** replace whole folders.

## 1. Emails everywhere in the admin panel (your complaint)
Deposits, Withdrawals, KYC Review and Users now show the customer's **email** first, with the short
`acct_…` id underneath in small grey text. Those records only store the account id, so the email is looked
up from `users` in one extra query per page (not one per row).

## 2. "Subscribed before?" promotion on the AlgoBot page (customer side)
A box under the price, headed **LIMITED TIME**, with a **Claim my free month** button. The form asks for:
the **Solana wallet they paid from**, the **transaction hash**, a **screenshot**, and an optional note.
It states plainly, before they send: if approved, AlgoBot is free for 30 days, and **when the free month ends
the normal price is charged automatically from their SnipeXTrade balance** (it just stops if the balance is
too low, and they can cancel first).

Safeguards: nothing is granted by submitting — it only records a claim. Solana address and transaction hash
are format-checked (BSC hashes accepted too). Only PNG/JPG/WebP up to ~5 MB. **The screenshot is encrypted at
rest with the same key as KYC images.** One open claim per account, a granted claim is final, and the same
transaction cannot be reused on another account.

## 3. "Free Month Claims" review page (admin side)
New menu item 🎟️. Tabs for pending / approved / rejected. Each row shows the email, Solana wallet, a link to
the transaction on Solscan, and their note. **View proof** decrypts the screenshot (and logs who looked).
Then **Grant free month** or **Reject** (reason required).

Granting: adds exactly 30 days; if they already have paid time left it is **added on the end**, never shortened.
It records a **$0** payment so your revenue and referral commission stay truthful, never touches their balance,
and is logged. A double-click cannot grant twice.

### How the auto-charge happens
Your existing daily renewal job already charges the subscription price from the balance when a subscription
reaches its expiry date, and deactivates instead if the balance is short. A granted free month simply expires
30 days later, so that same job charges the first real month. **No change was needed, and none was made, to the
renewal job or to `subscribe.js`.**

## Files
**New:** `otc/pages/api/bot-claim.js`, `admin/pages/api/bot-claims.js`, `admin/pages/bot-claims.js`, `tests/`.
**Changed (8):** `otc/pages/algobot.js`; `admin/pages/api/overview.js`, `admin/pages/api/kyc.js`,
`admin/pages/users.js`, `admin/pages/deposits.js`, `admin/pages/withdrawals.js`, `admin/pages/kyc.js`,
`admin/pages/_app.js`. If your developer has edited any of these, use
`patches/changed-existing-files.patch` (`patch -p1 < patches/changed-existing-files.patch`) instead of copying.

No new npm packages, no new environment variables, no cron changes. One new collection: `bot_claims`.
`ENCRYPTION_KEY` must already be the same on the otc and admin projects (it is what reads the screenshots).

## Tests
    node tests/run.mjs      # 14 tests, Node 18+, nothing to install
They cover the whole flow: validation and rejection of bad input, encryption at rest, duplicate and reuse
blocking, the list never leaking the image, granting exactly 30 days, extending rather than shortening,
double-click safety, $0 accounting, reject rules, and admin-session checks.
17 deliberate breakages of those rules were each confirmed to make the tests fail.

## NOT covered / please read
1. **Not opened in a browser or built here** (no network in the build environment). Run `npm run build` and try
   one real claim end to end before announcing the promotion.
2. **A screenshot proves nothing on its own.** Always open the transaction on Solscan and check it against your
   own records before granting. The panel deliberately will not decide this for you.
3. **The promotion has no automatic end date.** When you want it to stop, remove the block from
   `otc/pages/algobot.js` (or tell me and I'll add an on/off switch in Settings).
4. Rejected customers are **not** told automatically; contact them yourself if you want to.
5. The claim form is only shown to signed-in customers, so a past user must create an account first.
