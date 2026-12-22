# Launch verification
- [x] Confirmed active checkout pause is disabled; corrected misleading initial notice and settings-failure wording without changing the saved notice.
- [ ] Verify current live checkout opens without payment, and inspect existing purchase delivery evidence.
- [ ] Complete a new live paid purchase and verify end-to-end delivery; waits on explicit owner approval and payment details entered by the owner.
- [x] Preview and public homepage, chart calculation, and report library checked in a browser.
- [x] Owner replaced the invalid Stripe key; Stripe accepted it and all 192 published paid reports matched active live prices.
- [x] One live checkout opened from the signed-in report page without submitting payment; existing purchased report was visible.
- [x] Removed unsupported Vercel tracking calls; retained existing Google and Lovable analytics.
- [x] Existing email test matches the current support contact; all 37 email/webhook tests pass and automatic build is OK.
- [x] Academy checked; Resend reports the sending domain verified; live Stripe webhook endpoints are registered and enabled.
- [x] Publishing requested for the saved fixes and replacement key after a fresh basic security check; deployment completion is not yet confirmed.
- [ ] Verify a completed purchase, signed webhook fulfillment, generated report, email receipt, and PDF download; waits on an owner-authorized paid purchase.
- [ ] Enable gift-set sales; waits on approved bundle catalog entries and matching Stripe prices (no published bundle entries exist).
- [ ] Reconcile three enabled Stripe webhook registrations and verify the saved signing secret against real delivery; waits on a controlled completed purchase or owner review.

# Verification limits
- No card details entered, no payment submitted, and no email sent during these checks.
- New-account Google/Apple sign-in, adult/partner report generation, bulk PDFs, and full paid report writing were not exercised.
- The basic security scan does not replace a deep code security audit.

# Personal dashboard
- [ ] Add profile selection, editing, and a persistent default without duplicating birth records.
- [ ] Add real Swiss Ephemeris daily snapshot and twelve documented reflective meters.
- [ ] Test scoring, signed-in dashboard, profile changes, uncertainty, and mobile layout.
