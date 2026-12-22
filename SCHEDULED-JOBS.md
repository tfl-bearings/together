# Scheduled jobs and moving to a new Vercel account

## Why the jobs are split

Vercel's free Hobby plan only runs a cron job once a day. `otc/vercel.json` keeps the
three daily jobs. The six that run more often are called by a free outside scheduler
(cron-job.org) instead.

**Still on Vercel (`otc/vercel.json`), all times in UTC:**

| Job | Schedule |
|---|---|
| `/api/cron/overnight-fees` | daily 00:00 |
| `/api/cron/subscription-renewal` | daily 01:00 |
| `/api/cron/referral-commissions` | daily 03:00 |

**On cron-job.org:** create one job for each row. Replace `https://YOUR-SITE` with the live
address of the **otc** (user-facing) project, for example `https://bitwayfxmarkets.com` or
`https://together-lsxe.vercel.app`.

| URL | Every | Why it matters |
|---|---|---|
| `https://YOUR-SITE/api/cron/check-stop-loss` | 1 minute | SL/TP and stop-out when nobody has a chart open |
| `https://YOUR-SITE/api/binary-expire` | 1 minute | settles expired binary trades |
| `https://YOUR-SITE/api/cron/check-pending-orders` | 2 minutes | fills limit and stop orders |
| `https://YOUR-SITE/api/cron/fetch-candles` | 5 minutes | crypto chart candles |
| `https://YOUR-SITE/api/cron/fetch-metal-candles` | 5 minutes | gold and silver chart candles |
| `https://YOUR-SITE/api/cron/bot-trader` | 30 minutes | AlgoBot trading |

Settings for each cron-job.org job:
- Request method: **GET**
- Advanced → Headers: name `Authorization`, value `Bearer <your CRON_SECRET>`. This is the same
  value as `CRON_SECRET` in the Vercel project's environment variables.
- Request timeout: the maximum allowed (30 s)
- Turn on failure notifications so you get an email if a job keeps failing

Test it: run each job once from cron-job.org ("Test run"). A working job returns HTTP 200.
**401** means the `Authorization` header does not match `CRON_SECRET`.

## Moving to the new Vercel account

All of the site's data is in the MongoDB Atlas cluster `bitgetfx-cluster`, database
`bitget_fx_markets`. That includes users, balances, trades, deposits and their screenshots,
KYC documents and settings. Nothing is stored on Vercel itself, so nothing has to be copied.
The new projects only need the same environment variables so they connect to the same database.

1. **Do not add the "MongoDB Atlas" integration** that Vercel offers. It creates a new, empty
   database.
2. **otc project** (Root Directory `otc`): copy these environment variables from the old project
   with exactly the same values:
   `MONGODB_URI`, `DB_NAME`, `ENCRYPTION_KEY`, `CRON_SECRET`, and any of these the old project
   has: `BSCSCAN_API_KEY`, `METALS_API_KEY`, `METALS_RELAY_SECRET`, `METALS_RELAY_URL`,
   `NEXT_PUBLIC_BRANDFETCH_CLIENT_ID`, `NEXT_PUBLIC_LIVE_EXECUTION`, `SITE_URL`, `MAIL_FROM`,
   `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`.
   - `ENCRYPTION_KEY` **must match the old value exactly.** With a different key, every KYC
     document already submitted becomes unreadable. The otc and admin projects must also share
     the same key.
   - `METALS_RELAY_URL` probably points at the **old** project's address. Change it to the new
     otc project's address (same path, new domain), or gold and silver prices break once the
     old project is gone.
   - Use the same `CRON_SECRET` as the old project, or make a new long random one and use it in
     cron-job.org too.
3. **admin project** (a second Vercel project from the same repo, Root Directory `admin`): copy
   `MONGODB_URI`, `DB_NAME`, `ENCRYPTION_KEY`, `ADMIN_EMAILS`, `ADMIN_PASSWORD`,
   `SESSION_SECRET`, `SITE_URL`, and any `EXCHANGE_*` variables the old project has.
4. **Function region:** Binance refuses requests from US servers. The `metals-relay` function is
   pinned to Frankfurt (`fra1`) in `otc/vercel.json`. After the first deploy, open
   `https://YOUR-SITE/api/metals-relay?health`. It should show `"region":"fra1"` and
   `"binanceStatus":200`. If it does not, check the project's Settings → Functions → region.
5. **MongoDB Atlas → Network Access** must allow Vercel to connect. Vercel's addresses change,
   so this is normally `0.0.0.0/0`. If the old setup used a narrower list, the new projects
   cannot reach the database.
6. **Domains:** move `bitwayfxmarkets.com` (and the admin domain) from the old projects to the
   new ones under Settings → Domains.
7. **Turn the old projects off as soon as the new ones work.** Both connect to the same
   database. If the old otc project keeps running its crons, every job runs twice:
   AlgoBot trades twice, orders are checked twice, and so on. Delete the old projects, or at
   least remove their crons and domains.
