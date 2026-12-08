# Checkout failure: findings and minimal fix

## What was checked (read-only)
- The published site runs the latest code (commit 9621fef, published 2026-12-04); nothing is waiting to publish.
- Checkout notice is switched off, so the notice is not what blocks checkout.
- One payment key is saved (STRIPE_SECRET_KEY). Its value was not read or shown.
- Test or live mode cannot be read directly from the live site's settings. Indirect evidence: the only two checkout sessions ever recorded (2 and 3 Dec) start with `cs_test_`, meaning that key was a test-mode key then.
- Only one report (Career & Vocation) has a test price. The other 191 have only a live price.
- No server errors were logged in the last hour, so the exact message a customer saw is not in the logs.

## Most likely root cause
With a test-mode key, checkout uses each report's test price. 191 reports have none, so checkout stops before reaching the payment page and the customer sees:
"This report does not have a sandbox checkout price configured yet. Please contact Cosmic Blueprint support."
Career & Vocation is the only report that should open checkout.

## Safe minimal fix (pick one, needs your approval)
1. Real sales: in Project Settings → Secrets, replace STRIPE_SECRET_KEY with the live key from the same Stripe account that holds the existing live prices, then republish. No code or price changes.
2. Testing only: keep the test key and test with Career & Vocation, the one report that has a test price.

## Verification after the fix
- Open checkout for one ordinary report and confirm the payment page loads with a `cs_live_` session.
- If the message changes to "We couldn't verify this report's price" or "needs review", the live key belongs to a different Stripe account, or a live price no longer matches the stored amount.
