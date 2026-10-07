# Support becomes a real two-way conversation

Today a customer sends a message into a void: they never see a reply, and you have no way to write one.
This turns Support into a proper thread. **Replies appear in the customer's own Support page on your site —
nothing is emailed.**

## What the customer sees
- **New message** creates a ticket and shows: *"Your ticket #A4F2 has been created. We usually reply within
  24 hours, and the reply will appear here in Support."*
- A **list of their conversations** with the last message, the status, and a **NEW REPLY** badge when you have answered.
- Opening one shows the **whole conversation** as chat bubbles, and they can write follow-up messages.
- While a conversation is open the page quietly re-checks every 20 seconds, so your reply appears without a refresh.
- Signed-out visitors can still send a message (they just aren't promised an in-app reply, since there's no account to show it on).

## What you see (admin → Support)
- Tabs for **Open / In progress / Resolved / Closed** with counts, and an **unread** count.
- A ticket list with the customer's email, the subject, the reference and a **new** badge.
- Opening a ticket shows the conversation, a **reply box**, status buttons, and a **private note** box
  that the customer never sees (there's a test for that).
- Replying sets the ticket to "in progress" and clears its unread flag; a customer reply sets it back to open and flags it for you.

## Safeguards
- A customer can only read and write in **their own** tickets (checked on the server, not just hidden in the page).
- The private admin note is never sent to the customer.
- Max 10 open tickets per account, max 100 messages per thread, message length capped, rate limited.
- Old tickets created before this update still show their original message on both sides, and you can reply to them.

## Files
**Changed (5):** `otc/pages/support.js`, `otc/pages/api/support.js`, `otc/pages/_app.js` (one line: passes the
signed-in email to pages so the form is pre-filled), `admin/pages/support.js`, `admin/pages/api/support.js`.
If your developer has edited any of these, apply `patches/changed-existing-files.patch`
(`patch -p1 < patches/changed-existing-files.patch`) instead of copying.

No new npm packages, no new environment variables, no cron changes, no new collections — it keeps using
`support_tickets` and adds fields to it.

## Tests
    node tests/run.mjs      # 15 tests, Node 18+, nothing to install
Covers ticket creation and validation, the 24-hour message, per-customer isolation (one customer cannot read or
post into another's conversation), the private note never leaking, admin replies reaching the customer thread,
customer replies flagging it for you, status rules, thread and flood caps, admin login required, and old tickets
still working. 15 deliberate breakages were tried and all 15 made the tests fail.

## NOT covered / please read
1. **Not opened in a browser here.** Send yourself a test message, reply from the admin panel, and check it
   appears on the customer side before relying on it.
2. **The customer only sees your reply when they open the site.** No email, no push — that is what you asked for.
   If you later set up Resend, a "you have a reply" email is a small addition.
3. Your phone notification already covers new support messages; it will now also fire on customer replies,
   since those mark the ticket unread.
4. No file or image attachments in messages yet.
5. Nothing deletes old tickets. Tell me if you want a retention rule.
